// Visual theme for menus (UI overhaul, inspired by early-2000s fantasy action games' illuminated-manuscript menus;
// original work, no third-party assets): aged parchment set in dark tooled leather, embossed metal corner
// ornaments, candle-glow + ember selection, ink-bleed open and page-turn tab transitions.
// Every ornament and texture is generated procedurally here (SVG strings / CSS); fonts are OFL (assets/fonts/OFL.txt).
export const FONTS = { title: '"Cinzel", "Trajan Pro", Georgia, serif', body: '"EB Garamond", Garamond, Georgia, serif', fell: '"IM Fell English", "EB Garamond", Georgia, serif', black: '"UnifrakturMaguntia", "IM Fell English", serif' };
export const INK = '#2b1a0c', GOLD = '#d9b26a', EMBER = '#ff8a2a';

const enc = (svg: string) => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
/** deterministic pseudo-random for ornament variation */
const rnd = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

/** embossed filigree corner: a spiral scroll pair with leaves, gold-bronze gradient, highlight + shadow strokes */
export function cornerSVG(size = 96, seed = 7): string {
  const r = rnd(seed); const s = size;
  const spiral = (cx: number, cy: number, r0: number, turns: number, dir: number) => { let d = ''; const n = 40; for (let i = 0; i <= n; i++) { const t = i / n; const a = dir * t * turns * Math.PI * 2; const rr = r0 * (1 - t * 0.85); const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); } return d; };
  const leaf = (x: number, y: number, a: number, l: number) => { const c = Math.cos(a), sn = Math.sin(a); const tx = x + c * l, ty = y + sn * l; const nx = -sn * l * 0.3, ny = c * l * 0.3; return `M${x} ${y} Q${(x + tx) / 2 + nx} ${(y + ty) / 2 + ny} ${tx} ${ty} Q${(x + tx) / 2 - nx} ${(y + ty) / 2 - ny} ${x} ${y}Z`; };
  const stem = `M4 ${s - 4} L4 ${s * 0.42} Q4 4 ${s * 0.42} 4 L${s - 4} 4`;
  const sp1 = spiral(s * 0.36, s * 0.36, s * 0.22, 1.6, 1), sp2 = spiral(s * 0.62, s * 0.16, s * 0.1, 1.3, -1), sp3 = spiral(s * 0.16, s * 0.62, s * 0.1, 1.3, 1);
  const leaves = [leaf(s * 0.55, s * 0.3, -0.3 - r() * 0.3, s * 0.18), leaf(s * 0.3, s * 0.55, 1.9 + r() * 0.3, s * 0.18), leaf(s * 0.2, s * 0.2, 3.9, s * 0.12)].join(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6dc9a"/><stop offset="0.35" stop-color="#b8863c"/><stop offset="0.6" stop-color="#7a5220"/><stop offset="1" stop-color="#e2bd6e"/></linearGradient></defs>
<g fill="none" stroke-linecap="round" stroke-linejoin="round">
<path d="${stem} ${sp1} ${sp2} ${sp3}" stroke="#1a0e05" stroke-width="7" transform="translate(1.5 2)" opacity="0.7"/>
<path d="${stem} ${sp1} ${sp2} ${sp3}" stroke="url(#g)" stroke-width="5"/>
<path d="${stem} ${sp1}" stroke="#fff3c8" stroke-width="1.2" opacity="0.7" transform="translate(-0.8 -0.8)"/></g>
<path d="${leaves}" fill="url(#g)" stroke="#2a1806" stroke-width="1"/>
<circle cx="${s * 0.36}" cy="${s * 0.36}" r="${s * 0.05}" fill="#8a1c12" stroke="url(#g)" stroke-width="2"/><circle cx="${s * 0.35}" cy="${s * 0.35}" r="${s * 0.015}" fill="#ffd9c0"/></svg>`;
}
/** aged parchment: fractal noise stain + fibres + darkened burned edges */
export function parchmentSVG(w = 512, h = 512, seed = 3): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><filter id="p" x="0" y="0"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves="4" seed="${seed}"/><feColorMatrix values="0 0 0 0 0.86  0 0 0 0 0.76  0 0 0 0 0.56  0 0 0 -0.9 1.25"/></filter>
<filter id="f"><feTurbulence type="fractalNoise" baseFrequency="0.9 0.04" numOctaves="2" seed="${seed + 4}"/><feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.32  0 0 0 0 0.18  0 0 0 0.5 -0.18"/></filter>
<rect width="100%" height="100%" fill="#e3d1a6"/><rect width="100%" height="100%" filter="url(#p)"/><rect width="100%" height="100%" filter="url(#f)" opacity="0.5"/></svg>`;
}
/** dark tooled leather: pebbled grain, warm brown */
export function leatherSVG(seed = 11): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><filter id="l"><feTurbulence type="turbulence" baseFrequency="0.18" numOctaves="3" seed="${seed}"/><feColorMatrix values="0 0 0 0 0.16  0 0 0 0 0.09  0 0 0 0 0.05  0 0 0 0.9 0"/></filter>
<rect width="100%" height="100%" fill="#2a170c"/><rect width="100%" height="100%" filter="url(#l)"/></svg>`;
}
/** blind-tooled border line used along leather edges */
const STITCH = `repeating-linear-gradient(90deg, rgba(217,178,106,0.55) 0 7px, transparent 7px 12px)`;

let injected = false;
export function ensureTheme(doc: Document = document) {
  if (injected || !doc.head) return; injected = true;
  const css = `
@font-face { font-family: "Cinzel"; src: url("./fonts/Cinzel-VF.woff2") format("woff2"); font-weight: 400 900; font-display: swap; }
@font-face { font-family: "EB Garamond"; src: url("./fonts/EBGaramond-VF.woff2") format("woff2"); font-weight: 400 800; font-display: swap; }
@font-face { font-family: "EB Garamond"; src: url("./fonts/EBGaramond-Italic-VF.woff2") format("woff2"); font-style: italic; font-weight: 400 800; font-display: swap; }
@font-face { font-family: "IM Fell English"; src: url("./fonts/IMFeENrm28P.woff2") format("woff2"); font-display: swap; }
@font-face { font-family: "IM Fell English"; src: url("./fonts/IMFeENit28P.woff2") format("woff2"); font-style: italic; font-display: swap; }
@font-face { font-family: "UnifrakturMaguntia"; src: url("./fonts/UnifrakturMaguntia-Book.ttf") format("truetype"); font-display: swap; }
.bh-overlay { position: absolute; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; background: radial-gradient(ellipse at center, rgba(10,6,3,0.55), rgba(0,0,0,0.92)); font-family: ${FONTS.body}; animation: bh-fade .35s ease-out; }
.bh-panel { position: relative; padding: 18px; background: #2a170c ${enc(leatherSVG())}; border-radius: 6px; box-shadow: 0 0 0 1px #0b0602, 0 0 0 4px #4a2e14, 0 0 0 5px #0b0602, 0 18px 60px rgba(0,0,0,0.85), inset 0 0 40px rgba(0,0,0,0.8); display: flex; flex-direction: column; max-height: 88vh; animation: bh-ink .55s cubic-bezier(.2,.7,.2,1); }
.bh-panel::before { content: ""; position: absolute; inset: 7px; border-top: 1px solid transparent; border-image: ${STITCH} 1; border-width: 1px; border-style: solid; pointer-events: none; opacity: .8; }
.bh-parch { position: relative; background: #e3d1a6 ${enc(parchmentSVG())}; background-size: cover; color: ${INK}; border-radius: 3px; box-shadow: inset 0 0 28px rgba(80,40,10,0.65), inset 0 0 4px rgba(60,30,8,0.9), 0 2px 0 #120a04; display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.bh-corner { position: absolute; width: 74px; height: 74px; background-size: 100% 100%; pointer-events: none; z-index: 2; filter: drop-shadow(0 2px 2px rgba(0,0,0,.7)); }
.bh-corner.tl { left: -10px; top: -10px; } .bh-corner.tr { right: -10px; top: -10px; transform: scaleX(-1); } .bh-corner.bl { left: -10px; bottom: -10px; transform: scaleY(-1); } .bh-corner.br { right: -10px; bottom: -10px; transform: scale(-1,-1); }
.bh-title { font-family: ${FONTS.title}; font-weight: 700; letter-spacing: .14em; text-transform: uppercase; text-align: center; font-size: 28px; padding: 16px 40px 6px; color: #3a210c; text-shadow: 0 1px 0 rgba(255,240,200,.6); }
.bh-title .bh-init { font-family: ${FONTS.black}; text-transform: none; font-size: 1.35em; color: #7a1a0e; letter-spacing: 0; }
.bh-rule { height: 10px; margin: 2px 40px 6px; background: radial-gradient(circle at 50% 50%, #7a1a0e 0 3px, transparent 4px), linear-gradient(#5a3a18, #5a3a18) center/100% 1px no-repeat; }
.bh-tabs { display: flex; gap: 6px; justify-content: center; padding: 2px 20px 6px; flex-wrap: wrap; }
.bh-tab { background: transparent; border: 0; font-family: ${FONTS.title}; font-size: 14px; letter-spacing: .1em; padding: 6px 14px 8px; cursor: pointer; color: #513313; border-bottom: 2px solid transparent; }
.bh-tab:focus-visible { outline: 2px solid #552b0b; outline-offset: -3px; }
.bh-tab.on { color: #3a1606; border-bottom-color: #8a2a10; text-shadow: 0 0 10px rgba(255,150,40,.55); }
.bh-body { overflow-y: auto; padding: 6px 22px 14px; min-height: 0; perspective: 900px; }
.bh-body.turn > * { animation: bh-page .42s cubic-bezier(.3,.7,.3,1) both; transform-origin: left center; }
.bh-row { position: relative; display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 8px 14px; font-size: 19px; cursor: pointer; border-radius: 3px; color: ${INK}; transition: background .18s, color .18s; }
.bh-row .v { color: #4a2e14; white-space: nowrap; font-variant-numeric: oldstyle-nums; }
.bh-row.text { cursor: default; flex-direction: column; align-items: flex-start; } .bh-row.text .l { font-family: ${FONTS.fell}; color: #7a1a0e; font-size: 20px; } .bh-row.text .v { white-space: normal; font-size: 16px; line-height: 1.45; color: #3a2414; }
button.bh-row { -webkit-appearance: none; appearance: none; border: 0; background: transparent; font: inherit; font-size: 19px; color: ${INK}; width: 100%; text-align: inherit; }
.bh-row.disabled { opacity: .45; }
.bh-row.with-detail .l { min-width: 0; overflow-wrap: anywhere; }
.bh-row .bh-detail { margin-top: 3px; color: #442d19; font-size: max(14px, .8em); line-height: 1.35; white-space: normal; }
.bh-row.with-detail.disabled { opacity: 1; }
.bh-row.with-detail.disabled .l > span { opacity: .55; }
.bh-row.sel { color: #fff1d0; background: linear-gradient(105deg, #582810, #713611 58%, #411c0b); box-shadow: inset 0 0 0 1px #efbc74; }
.bh-row.sel:focus-visible { outline: 2px solid #351606; outline-offset: 1px; }
.bh-row.sel.disabled, .bh-row.sel.with-detail.disabled .l > span { opacity: 1; }
.bh-row.sel.disabled .l::before { content: 'Unavailable · '; }
.bh-row.sel .v, .bh-row.sel .l { color: #ffe6b0; }
.bh-row.sel .bh-detail { color: #fff1d0; }
.bh-row.sel::before, .bh-row.sel::after { content: ""; position: absolute; width: 3px; height: 3px; border-radius: 50%; background: ${EMBER}; box-shadow: 0 0 6px 2px rgba(255,120,30,.8); bottom: 6px; pointer-events: none; }
.bh-row.sel::before { left: 10%; animation: bh-ember 1.7s ease-out infinite; } .bh-row.sel::after { left: 70%; animation: bh-ember 2.3s ease-out .6s infinite; }
.bh-icon { width: 56px; height: 56px; flex: 0 0 56px; border-radius: 50%; background-color: #1a0e06; background-repeat: no-repeat; box-shadow: 0 0 0 2px #2a1806, 0 0 0 4px #b8863c, 0 0 0 5px #2a1806; margin-right: 12px; }
.bh-foot { display: flex; gap: 18px; justify-content: center; padding: 10px 12px 2px; color: #d9c9a0; font-size: 15px; font-family: ${FONTS.body}; }
.bh-native-controls .bh-tabs { justify-content: flex-start; }
.bh-native-controls .bh-tab { background: transparent; border: 0; border-bottom: 2px solid transparent; min-height: 44px; }
.bh-native-controls .bh-tab.on { border-bottom-color: #8a2a10; }
.bh-native-controls .bh-panel .bh-row { gap: 8px; }
.bh-native-controls .bh-panel .bh-row .v { white-space: normal; }
.bh-setting-value { display: flex; gap: 5px; align-items: center; text-align: center; }
.bh-setting-control { background: #3a2414; color: #fff3d8; border: 1px solid #89642f; border-radius: 5px; font: inherit; font-size: .9em; min-width: 44px; min-height: 44px; padding: 4px 10px; cursor: pointer; }
.bh-setting-action { width: 100%; text-align: start; }
.bh-setting-control:disabled { cursor: default; }
.bh-native-controls button:focus-visible { outline: 3px solid #181009; outline-offset: 2px; box-shadow: 0 0 0 2px #fff3d8; }
.bh-native-controls .bh-foot { align-items: center; flex-wrap: wrap; gap: 8px; }
@media (max-width: 580px) {
  .bh-native-controls .bh-panel .bh-body { padding-inline: 6px; }
  .bh-native-controls .bh-panel .bh-row { padding-inline: 8px; font-size: 16px; }
}
.bh-chip { display: inline-flex; align-items: center; justify-content: center; min-width: 22px; height: 22px; padding: 0 6px; margin-right: 6px; border-radius: 4px; background: linear-gradient(#f2dfb0, #b8925a); color: #2a1406; font: 700 12px ${FONTS.body}; box-shadow: 0 1px 0 #3a2008, inset 0 1px 0 #fff6d8; }
.bh-chip.round { border-radius: 50%; min-width: 22px; padding: 0; }
@keyframes bh-fade { from { opacity: 0 } to { opacity: 1 } }
@keyframes bh-ink { 0% { clip-path: circle(0% at 50% 45%); filter: blur(8px) contrast(1.6) brightness(.4); } 60% { filter: blur(1px) contrast(1.15) brightness(.9); } 100% { clip-path: circle(120% at 50% 45%); filter: none; } }
@keyframes bh-page { 0% { transform: rotateY(-75deg); opacity: 0; filter: brightness(.6); } 100% { transform: rotateY(0); opacity: 1; filter: none; } }
@keyframes bh-candle { 0%,100% { box-shadow: 0 0 16px rgba(255,140,40,.5), inset 0 0 0 1px rgba(255,220,150,.6); } 37% { box-shadow: 0 0 24px rgba(255,160,60,.75), inset 0 0 0 1px rgba(255,230,170,.75); } 61% { box-shadow: 0 0 13px rgba(255,120,30,.45), inset 0 0 0 1px rgba(255,210,140,.5); } }
@keyframes bh-ember { 0% { transform: translate(0,0); opacity: 0 } 15% { opacity: 1 } 100% { transform: translate(12px,-34px); opacity: 0 } }
@media (prefers-reduced-motion: reduce) { .bh-panel, .bh-body.turn > *, .bh-row.sel, .bh-row.sel::before, .bh-row.sel::after { animation: none !important; } }
`;
  const st = doc.createElement('style'); st.id = 'bh-theme'; st.textContent = css; doc.head.appendChild(st);
}
/** four embossed corners on an element */
export function addCorners(el: HTMLElement, seed = 7) {
  const bg = enc(cornerSVG(96, seed)); for (const c of ['tl', 'tr', 'bl', 'br']) { const d = document.createElement('div'); d.className = `bh-corner ${c}`; d.style.backgroundImage = bg; el.appendChild(d); }
}
/** title text with a blackletter initial */
export function illuminated(text: string): string { const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!)); return `<span class="bh-init">${esc(text[0] ?? '')}</span>${esc(text.slice(1))}`; }

export type GlyphDevice = 'kbm' | 'xbox' | 'playstation' | 'nintendo' | 'generic';
const PAD_UI: Record<Exclude<GlyphDevice, 'kbm'>, Record<'confirm' | 'back' | 'tabs' | 'pages', string>> = {
  xbox: { confirm: 'A', back: 'B', tabs: 'LB RB', pages: 'LT RT' }, playstation: { confirm: '✕', back: '○', tabs: 'L1 R1', pages: 'L2 R2' }, nintendo: { confirm: 'B', back: 'A', tabs: 'L R', pages: 'ZL ZR' }, generic: { confirm: '1', back: '2', tabs: 'L1 R1', pages: 'L2 R2' },
};
export function padTypeOf(id: string): Exclude<GlyphDevice, 'kbm'> { const s = id.toLowerCase(); return /054c|playstation|dualsense|dualshock|sony/.test(s) ? 'playstation' : /057e|nintendo|switch|pro controller/.test(s) ? 'nintendo' : /xbox|xinput|045e|microsoft/.test(s) ? 'xbox' : 'generic'; }
/** prompt bar HTML for menus, matching the active device (§22.5) */
export function promptBar(dev: GlyphDevice, tabs: boolean, extra: [string, string][] = [], pageAction?: 'Pages' | 'Scroll'): string {
  const chip = (g: string, round = false) => `<span class="bh-chip${round ? ' round' : ''}">${g}</span>`;
  const items: string[] = [];
  if (dev === 'kbm') {
    items.push(`${chip('Enter')}Select`, `${chip('Bksp')}Back`);
    if (tabs) items.push(`${chip('Q')}${chip('E')}Tabs`);
    if (pageAction) items.push(`${chip('PgUp')}${chip('PgDn')}${pageAction}`);
  } else {
    const u = PAD_UI[dev], pair = (labels: string) => labels.split(' ').map(label => chip(label)).join('');
    items.push(`${chip(u.confirm, true)}Select`, `${chip(u.back, true)}Back`);
    if (tabs) items.push(`${pair(u.tabs)}Tabs`);
    if (pageAction) items.push(`${pair(u.pages)}${pageAction}`);
  }
  for (const [g, l] of extra) items.push(`${chip(g)}${l}`);
  return items.map(s => `<span>${s}</span>`).join('');
}
