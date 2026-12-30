// Procedural drifting embers + a few pale page-motes on a canvas (title screen, results). Pauses when hidden.
export function emberField(cv: HTMLCanvasElement, density = 60): { stop(): void } {
  const g = cv.getContext('2d'); if (!g) return { stop() {} };
  type E = { x: number; y: number; vx: number; vy: number; life: number; max: number; s: number; paper: boolean };
  const ps: E[] = []; let raf = 0, last = performance.now(), stopped = false;
  const spawn = (w: number, h: number, any = false): E => { const paper = Math.random() < 0.12; const max = 4 + Math.random() * 5; return { x: Math.random() * w, y: any ? Math.random() * h : h + 10, vx: (Math.random() - 0.5) * 18, vy: paper ? -8 - Math.random() * 10 : -20 - Math.random() * 40, life: any ? Math.random() * max : max, max, s: paper ? 3 + Math.random() * 3 : 1 + Math.random() * 2.2, paper }; };
  const tick = (now: number) => {
    if (stopped) return;
    if(document.hidden || now-last<1000/30){raf=requestAnimationFrame(tick);return;}
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const w = cv.clientWidth, h = cv.clientHeight;
    if(cv.width!==w)cv.width=w;if(cv.height!==h)cv.height=h;
    if (!w) { raf = requestAnimationFrame(tick); return; }
    while (ps.length < density) ps.push(spawn(w, h, ps.length < density / 2));
    g.clearRect(0, 0, w, h); g.globalCompositeOperation = 'lighter';
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]; p.life -= dt; p.x += (p.vx + Math.sin(now / 700 + i) * 10) * dt; p.y += p.vy * dt; if (p.life <= 0 || p.y < -20) { ps[i] = spawn(w, h); continue; }
      const a = Math.min(1, p.life / p.max * 2) * Math.min(1, (p.max - p.life) * 2);
      if (p.paper) { g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgba(226,210,170,${0.35 * a})`; g.save(); g.translate(p.x, p.y); g.rotate(now / 900 + i); g.fillRect(-p.s, -p.s * 0.6, p.s * 2, p.s * 1.2); g.restore(); g.globalCompositeOperation = 'lighter'; }
      else { const r = p.s * 3; const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); gr.addColorStop(0, `rgba(255,200,120,${a})`); gr.addColorStop(0.35, `rgba(255,110,30,${0.6 * a})`); gr.addColorStop(1, 'rgba(255,60,0,0)'); g.fillStyle = gr; g.fillRect(p.x - r, p.y - r, r * 2, r * 2); }
    }
    g.globalCompositeOperation = 'source-over'; raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick); return { stop() { stopped = true; cancelAnimationFrame(raf); } };
}
