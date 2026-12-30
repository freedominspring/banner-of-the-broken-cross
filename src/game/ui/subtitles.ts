// Subtitles are mandatory (v0.6 §26.7): no off toggle; size and background are adjustable.
export type SubtitleSize = 'small' | 'medium' | 'large' | 'xl';
export interface SubtitleSettings { size: SubtitleSize; background: number /* 0..1 opacity */; speakerNames: boolean }
export const defaultSubtitleSettings = (): SubtitleSettings => ({ size: 'medium', background: 0.6, speakerNames: true });
export const SUBTITLE_PX: Record<SubtitleSize, number> = { small: 18, medium: 24, large: 30, xl: 38 };
export function subtitleStyle(s: SubtitleSettings, vh: number): Partial<CSSStyleDeclaration> {
  const px = Math.round(SUBTITLE_PX[s.size] * Math.max(0.75, Math.min(1.6, vh / 900)));
  return { fontSize: px + 'px', background: `rgba(0,0,0,${s.background})`, padding: `${Math.round(px * 0.3)}px ${Math.round(px * 0.6)}px`, borderRadius: '4px', lineHeight: '1.35', maxWidth: '72vw', textAlign: 'center', color: '#f1ead8', textShadow: '0 2px 3px #000' };
}

/** Page at word boundaries without deleting/rewriting any source dialogue.
 * The speaker prefix consumes space on the first line of every page. */
export function dialoguePages(text: string, width: number, lines: number, measure: (text: string) => number, prefix = '') {
  const pages: string[] = []; let page = '', line = prefix, count = 1;
  for (const token of text.match(/\S+\s*|\s+/g) ?? []) {
    if (count > lines && page) { pages.push(page); page = ''; line = prefix; count = 1; }
    const word = token.replace(/\s+/g, ' ');
    if (line && measure(line + word.trimEnd()) > width) {
      if (count >= lines && page) { pages.push(page); page = ''; count = 1; line = prefix; }
      else { count++; line = ''; }
    }
    page += token; line += word;
    const breaks = (token.match(/\n/g) ?? []).length;
    if (breaks) { count += breaks; line = ''; }
  }
  if (page || !pages.length) pages.push(page);
  return pages;
}

export function campaignSubtitleStyle(s: SubtitleSettings, vh: number): Partial<CSSStyleDeclaration> {
  return { ...subtitleStyle(s, vh), width: 'calc(100vw - 32px)', maxWidth: '1000px', boxSizing: 'border-box', textAlign: 'left', bottom: 'max(12px, 2vh)' };
}
/** a shared DOM subtitle line used by the cinematic and in-game barks */
export class SubtitleLine {
  el: HTMLDivElement; private sp: HTMLSpanElement; private tx: HTMLSpanElement; private foot: HTMLDivElement;
  campaign = false;
  private pages = ['']; private page = 0; private signature = ''; private context = '';
  private measureCanvas?: HTMLCanvasElement;
  constructor(parent: HTMLElement, public settings: SubtitleSettings, bottom = '9vh') {
    this.el = document.createElement('div'); this.el.className = 'subtitle';
    Object.assign(this.el.style, { position: 'absolute', left: '50%', bottom, transform: 'translateX(-50%)', pointerEvents: 'none', fontFamily: 'Georgia, "Times New Roman", serif', opacity: '0', transition: 'opacity 120ms' });
    this.sp = document.createElement('span'); this.sp.style.color = '#e8b45a'; this.sp.style.fontWeight = 'bold';
    this.tx = document.createElement('span'); this.foot = document.createElement('div');
    Object.assign(this.foot.style, { display: 'none', marginTop: '5px', color: '#d4bc87', fontSize: '12px', textAlign: 'right' });
    this.el.append(this.sp, this.tx, this.foot); parent.appendChild(this.el);
  }
  advancePage() { if (!this.campaign || this.page + 1 >= this.pages.length) return false; this.page++; return true; }
  /** Keep long unabridged passages readable while their recording plays. A
   * manually advanced page is never forced backwards by this approximation. */
  followSpeech(progress: number) {
    if (!this.campaign || !Number.isFinite(progress)) return;
    const total = this.pages.reduce((n, page) => n + page.length, 0), spoken = total * Math.max(0, Math.min(1, progress));
    let offset = 0, page = 0;
    while (page + 1 < this.pages.length && offset + this.pages[page].length <= spoken) offset += this.pages[page++].length;
    this.page = Math.max(this.page, page);
    this.tx.textContent = this.pages[this.page];
    this.el.dataset.page = String(this.page + 1); this.el.dataset.pageText = this.pages[this.page];
  }
  hint(confirm: string, status: string, map: string) {
    this.foot.style.display = this.campaign ? 'block' : 'none';
    this.foot.textContent = this.page + 1 < this.pages.length ? `${confirm} · Next page (${this.page + 1}/${this.pages.length}) · ${map} map` : `${status}${this.pages.length > 1 ? ` (${this.page + 1}/${this.pages.length})` : ''} · ${map} map · I / Pause inventory`;
  }
  show(speaker: string, text: string, alpha = 1, context = text, allowPaging = true) {
    const style = this.campaign ? campaignSubtitleStyle(this.settings, window.innerHeight) : subtitleStyle(this.settings, window.innerHeight);
    Object.assign(this.el.style, style);
    const prefix = this.settings.speakerNames && speaker ? speaker + ': ' : '';
    const signature = `${context}:${text}:${prefix}:${style.fontSize}:${window.innerWidth}:${allowPaging}`;
    if (signature !== this.signature) {
      const read = this.context === context ? this.pages.slice(0, this.page).join('').length : 0;
      this.measureCanvas ??= document.createElement('canvas'); const g = this.measureCanvas.getContext('2d')!;
      g.font = `${style.fontSize} Georgia, "Times New Roman", serif`;
      const normalPrefix = g.measureText(prefix).width; g.font = `bold ${style.fontSize} Georgia, "Times New Roman", serif`;
      const prefixExtra = g.measureText(prefix).width - normalPrefix; g.font = `${style.fontSize} Georgia, "Times New Roman", serif`;
      const px = parseInt(style.fontSize!), width = Math.min(1000, window.innerWidth - 32) - Math.round(px * .6) * 2;
      this.pages = this.campaign && allowPaging ? dialoguePages(text, width, 3, s => g.measureText(s).width + (prefix && s.startsWith(prefix) ? prefixExtra : 0), prefix) : [text];
      this.page = 0; let offset = 0;
      while (this.page + 1 < this.pages.length && offset + this.pages[this.page].length <= read) offset += this.pages[this.page++].length;
      this.context = context; this.signature = signature;
    }
    this.sp.textContent = prefix; this.tx.style.whiteSpace = this.campaign ? 'pre-wrap' : 'normal'; this.tx.textContent = this.pages[this.page];
    this.el.style.opacity = String(alpha); this.el.dataset.text = text;
    this.el.dataset.page = String(this.page + 1); this.el.dataset.pages = String(this.pages.length); this.el.dataset.pageText = this.pages[this.page];
  }
  hide() { this.el.style.opacity = '0'; this.el.dataset.text = ''; }
  remove() { this.el.remove(); }
}
