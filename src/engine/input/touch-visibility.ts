type ConnectedPad = { index: number; id: string; connected: boolean };

/** Connection state, not the most recently used input, owns auto-minimization.
 * Manual choices survive polling, menus and resume for the same controller.
 * A complete disconnect restores touch; a new session uses the saved option. */
export class TouchControllerVisibility {
  private pads = new Set<string>();
  private manual: boolean | null = null;
  get connected() { return this.pads.size > 0; }
  update(pads: readonly (ConnectedPad | null)[]) {
    const next = new Set(pads.filter((p): p is ConnectedPad => !!p?.connected).map(p => `${p.index}:${p.id}`));
    if (![...next].some(key => this.pads.has(key))) this.manual = null;
    this.pads = next;
  }
  shown(showWithController: boolean) { return !this.connected || (this.manual ?? showWithController); }
  toggle(showWithController: boolean) { if (this.connected) this.manual = !this.shown(showWithController); }
  resetChoice() { this.manual = null; }
}
