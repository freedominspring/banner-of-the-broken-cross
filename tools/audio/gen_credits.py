#!/usr/bin/env python3
"""Generate assets/audio/CREDITS-AUDIO.md from audio-manifest.json."""
import json, os
from collections import defaultdict
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'audio')
m = json.load(open(os.path.join(OUT, 'audio-manifest.json')))
use = defaultdict(set); files = defaultdict(set)
for eid, e in m['events'].items():
    for f in e['files']:
        for c in f['credits']:
            use[c['sourceId']].add(eid); files[c['sourceId']].add(c['sourceFile'])
src = m['sources']
by = [k for k in src if src[k]['license'] != 'CC0-1.0']; cc0 = [k for k in src if src[k]['license'] == 'CC0-1.0']
L = ['# Audio credits', '',
     'All sound effects and music in `assets/audio/` are third-party works under **CC0 1.0** (public domain dedication) or **CC BY 3.0 / 4.0**.',
     'They are *not* covered by the game\'s content license (LICENSE-CONTENT, CC BY-NC 4.0); each file keeps its original license, listed here and per file in `audio-manifest.json`.',
     'No NC, ND, SA, GPL or unknown-license audio is used, and nothing is ripped from commercial games or films.', '',
     '**Changes made to every file (as required by CC BY):** trimmed, silence-removed, resampled to 48 kHz, downmixed to mono (SFX), loudness-normalized (EBU R128), soft-limited, '
     'and in many cases pitch-shifted, segmented from longer recordings, compressed, filtered and/or layered with other sounds listed below. Re-encoded to Ogg Vorbis and MP3.', '',
     '## Attribution required (CC BY)', '']
for k in sorted(by, key=lambda k: src[k]['title']):
    s = src[k]
    L += [f"- **\"{s['title']}\"** by **{s['author']}**, {s['url']}, licensed under [{s['license'].replace('-', ' ')}]({s['licenseUrl']}). Modified (see above).",
          f"  Used in: {', '.join(sorted(use[k]))}"]
L += ['', '## CC0 (attribution not required, given with thanks)', '']
for k in sorted(cc0, key=lambda k: (src[k]['author'].lower(), src[k]['title'])):
    s = src[k]
    L += [f"- \"{s['title']}\" by {s['author']}, {s['url']} ([CC0 1.0]({s['licenseUrl']})). Used in: {', '.join(sorted(use[k]))}"]
L += ['', '## Notes', '',
      '- Freesound sources were taken from the public HQ preview of each CC0 sound (the same recording, 128 kbps MP3). The license of each was verified on its sound page at download time (2026-10-03).',
      '- OpenGameArt and Kenney licenses were verified on each asset page and, where present, in the bundled License/README file. One OpenGameArt pack whose page said CC0 but whose bundled file said CC BY 3.0 (Tabasco "gunshot-sounds") was **not** used.',
      '- Full per-file provenance (source file, author, license URL, loudness) is in `audio-manifest.json`. Rebuild with `tools/audio/build_audio.py`.', '']
open(os.path.join(OUT, 'CREDITS-AUDIO.md'), 'w').write('\n'.join(L))
print(len(by), 'CC-BY sources,', len(cc0), 'CC0 sources')
