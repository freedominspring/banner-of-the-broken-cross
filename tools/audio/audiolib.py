"""Audio processing helpers for the Barbelo Horde SFX pipeline (ffmpeg + numpy)."""
import json, os, re, subprocess, tempfile
import numpy as np
import soundfile as sf

SR = 48000

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError(' '.join(cmd) + '\n' + r.stderr[-2000:])
    return r

def decode(path, mono=True, start=None, dur=None, pitch=1.0, filt=None):
    """Decode any file to float32 numpy array at SR. pitch>1 = higher/shorter (tape-style)."""
    cmd = ['ffmpeg', '-v', 'error', '-y']
    if start is not None: cmd += ['-ss', str(start)]
    if dur is not None: cmd += ['-t', str(dur)]
    cmd += ['-i', path]
    af = []
    if pitch != 1.0:
        af += [f'aresample={SR}', f'asetrate={int(SR*pitch)}', f'aresample={SR}']
    else:
        af += [f'aresample={SR}']
    if filt: af.append(filt)
    cmd += ['-af', ','.join(af), '-ac', '1' if mono else '2', '-ar', str(SR), '-f', 'f32le', '-']
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0: raise RuntimeError(r.stderr.decode()[-1500:])
    a = np.frombuffer(r.stdout, dtype=np.float32).copy()
    if not mono: a = a.reshape(-1, 2)
    return a

def env_db(a, win):
    m = a if a.ndim == 1 else a.mean(axis=1)
    n = len(m) // win
    if n == 0: return np.array([-120.0])
    blk = m[:n*win].reshape(n, win)
    rms = np.sqrt((blk**2).mean(axis=1) + 1e-12)
    return 20*np.log10(rms + 1e-9)

def trim(a, thresh_rel=-45, floor=-60, pre=0.004, post=0.03):
    """Trim leading/trailing silence relative to peak envelope."""
    win = int(SR*0.005)
    e = env_db(a, win)
    th = max(e.max() + thresh_rel, floor)
    idx = np.where(e > th)[0]
    if len(idx) == 0: return a
    s = max(0, idx[0]*win - int(SR*pre)); t = min(len(a), (idx[-1]+1)*win + int(SR*post))
    return a[s:t]

def fades(a, fin=0.002, fout=0.012):
    a = a.copy(); n = len(a)
    i = min(int(SR*fin), n//4); o = min(int(SR*fout), n//3)
    shp = (lambda x: x) if a.ndim == 1 else (lambda x: x[:, None])
    if i > 0: a[:i] *= shp(np.linspace(0, 1, i))
    if o > 0: a[-o:] *= shp(np.linspace(1, 0, o))
    return a

def split_silence(a, gap=0.12, minlen=0.06, rel=-30, floor=-55):
    win = int(SR*0.01); e = env_db(a, win)
    th = max(e.max() + rel, floor)
    on = e > th; segs = []; i = 0; n = len(on)
    while i < n:
        if on[i]:
            j = i
            while j < n and (on[j] or (j+1 < n and np.any(on[j:j+int(gap/0.01)]))): j += 1
            segs.append((i*win, j*win)); i = j
        else: i += 1
    return [a[max(0, s-int(SR*0.005)):min(len(a), t+int(SR*0.04))] for s, t in segs if (t-s)/SR >= minlen]

def onsets(a, minsep=0.25, rel=-18, tail=0.9, top=None):
    """Transient-based extraction (gunshots). Returns list of clips sorted by time (top-N loudest)."""
    win = int(SR*0.002); e = env_db(a, win)
    th = e.max() + rel
    hits = []; last = -1e9
    look = int(0.03/0.002)
    for k in range(look, len(e)):
        if e[k] > th and e[k] - e[max(0, k-look):k].min() > 12 and (k - last)*0.002 >= minsep:
            hits.append(k); last = k
    clips = []
    for n, k in enumerate(hits):
        s = max(0, k*win - int(SR*0.004))
        nxt = hits[n+1]*win - int(SR*0.01) if n+1 < len(hits) else len(a)
        t = min(len(a), s + int(SR*tail), nxt)
        seg = a[s:t]
        clips.append((float(np.abs(seg).max()), s, seg))
    if top: clips = sorted(clips, key=lambda c: -c[0])[:top]
    return [c[2] for c in sorted(clips, key=lambda c: c[1])]

def mix(layers):
    """layers: list of (array, offset_s, gain_db). Returns summed array (mono or stereo per first)."""
    L = max(int(off*SR) + len(x) for x, off, g in layers)
    st = layers[0][0].ndim == 2
    out = np.zeros((L, 2) if st else L, dtype=np.float32)
    for x, off, g in layers:
        if st and x.ndim == 1: x = np.stack([x, x], 1)
        if not st and x.ndim == 2: x = x.mean(1)
        o = int(off*SR); out[o:o+len(x)] += x * (10**(g/20))
    return out

def seamless_loop(a, xf=1.5):
    """Make a loop: body + crossfade(tail -> head)."""
    n = int(SR*xf)
    if len(a) < 4*n: n = len(a)//4
    head, body, tail = a[:n], a[n:len(a)-n], a[len(a)-n:]
    shp = (lambda x: x) if a.ndim == 1 else (lambda x: x[:, None])
    fin = np.sqrt(np.linspace(0, 1, n)); fout = np.sqrt(np.linspace(1, 0, n))
    xfade = tail*shp(fout) + head*shp(fin)
    return np.concatenate([body, xfade])

def loudness(a):
    """Return (integrated LUFS, max momentary LUFS) via ffmpeg ebur128."""
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: p = f.name
    x = a
    if len(x) < int(SR*0.5):  # pad so momentary window can be measured
        pad = np.zeros((int(SR*0.5)-len(x),) + x.shape[1:], dtype=np.float32); x = np.concatenate([x, pad])
    sf.write(p, x, SR, subtype='FLOAT')
    r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-v', 'verbose', '-i', p, '-af', 'ebur128=framelog=verbose', '-f', 'null', '-'], capture_output=True, text=True)
    os.unlink(p)
    M = [float(m) for m in re.findall(r'M:\s*(-?[\d.]+)', r.stderr) if float(m) > -120]
    I = re.findall(r'I:\s*(-?[\d.]+) LUFS', r.stderr)
    return (float(I[-1]) if I else -70.0), (max(M) if M else -70.0)

def normalize(a, target, mode='auto'):
    I, Mx = loudness(a)
    dur = len(a)/SR
    meas = I if (mode == 'integrated' or (mode == 'auto' and dur >= 1.5)) else Mx
    g = target - meas
    g = max(min(g, 30), -30)
    pk_db = 20*np.log10(np.abs(a).max() + 1e-9)
    g = min(g, 2.0 - pk_db)  # never push more than 3 dB into the -1 dBTP soft limiter (keeps transients clean)
    out = a * (10**(g/20))
    pk = np.abs(out).max()
    lim = 10**(-1.0/20)
    if pk > lim:  # soft-knee peak control: simple look-ahead-free limiter via tanh above knee
        k = 10**(-4/20)
        sgn = np.sign(out); m = np.abs(out)
        over = m > k
        m[over] = k + (lim-k)*np.tanh((m[over]-k)/(lim-k))
        out = sgn*m
    return out.astype(np.float32), float(meas), float(g)

def encode(a, base, music=False):
    os.makedirs(os.path.dirname(base), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f: p = f.name
    sf.write(p, a, SR, subtype='FLOAT')
    q = '5' if music else '4'
    run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-c:a', 'libvorbis', '-q:a', q, base + '.ogg'])
    run(['ffmpeg', '-v', 'error', '-y', '-i', p, '-c:a', 'libmp3lame', '-b:a', '192k' if music else '128k', base + '.mp3'])
    os.unlink(p)
