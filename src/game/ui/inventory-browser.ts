import { RARITIES, RARITY_ORDER, type Item as Gear } from '../meta/loot';
import { itemVisual, itemVisualPosition } from './inventory-visual';
import type { Item, MenuContent } from './menu';
import './inventory-browser.css';

type Action = Extract<Item, { kind: 'button' }>;
type Entry = { item: Gear; equipped: boolean; place?: string };
type Detail = { text: string; actions: Action[] };
export interface InventoryBrowserOptions {
  entries(): Entry[];
  summary(): { title: string; text: string; actions: Action[] };
  detail(entry: Entry): Detail;
  sound(id: string): void;
  cancel?(): boolean;
  locations?: boolean;
}

export const INVENTORY_PAGE_SIZE = 24;
const categories = [
  ['all', 'All items'], ['equipped', 'Equipped'], ['weapon', 'Weapons'], ['attunement', 'Attunements'],
  ['body', 'Body'], ['head', 'Head'], ['hands', 'Hands'], ['feet', 'Feet'], ['relic', 'Relics'],
] as const;
const locations = [['carried', 'Carried'], ['banked', 'Banked']] as const;
const sorts = [['recent', 'Recent first'], ['name', 'Name A–Z'], ['rarity', 'Highest rarity'], ['level', 'Highest level']] as const;
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export class InventoryBrowser implements MenuContent {
  private root!: HTMLDivElement;
  private title!: HTMLElement;
  private description!: HTMLElement;
  private shortcuts!: HTMLDivElement;
  private search!: HTMLInputElement;
  private categories!: HTMLSelectElement;
  private sorts!: HTMLSelectElement;
  private filterHint!: HTMLElement;
  private adjusting?: HTMLSelectElement;
  private grid!: HTMLDivElement;
  private pages!: HTMLDivElement;
  private status!: HTMLElement;
  private details!: HTMLElement;
  private listing: Entry[] = [];
  private total = 0;
  private page = 0;
  private uid?: string;
  private query = '';
  private category = 'all';
  private order = 'recent';

  constructor(readonly options: InventoryBrowserOptions) {}

  mount(host: HTMLElement) {
    const doc = host.ownerDocument;
    this.root = doc.createElement('div');
    this.root.className = 'inventory-browser';
    this.adjusting = undefined;
    const header = doc.createElement('header');
    this.title = doc.createElement('h2');
    this.description = doc.createElement('p');
    this.shortcuts = doc.createElement('div');
    this.shortcuts.className = 'inventory-shortcuts';
    header.append(this.title, this.description, this.shortcuts);

    const filters = doc.createElement('div');
    filters.className = 'inventory-filters';
    this.search = doc.createElement('input');
    this.search.type = 'search'; this.search.value = this.query; this.search.placeholder = 'Find an item';
    this.search.autocomplete = 'off'; this.search.spellcheck = false; this.search.dataset.nav = 'search';
    this.search.enterKeyHint = 'search';
    this.search.oninput = () => { this.query = this.search.value; this.updateListing(true); };
    this.categories = this.selector('category', this.options.locations ? [...categories, ...locations] : categories, this.category, value => { this.category = value; });
    this.sorts = this.selector('sort', sorts, this.order, value => { this.order = value; });
    for (const [title, input] of [['Search', this.search], ['Category', this.categories], ['Sort', this.sorts]] as const) {
      const label = doc.createElement('label');
      label.append(title, input); filters.append(label);
    }

    this.filterHint = doc.createElement('p');
    this.filterHint.className = 'inventory-filter-hint';
    this.filterHint.hidden = true;
    this.filterHint.textContent = 'Use the directional controls to change the filter. Select or Back to finish.';
    filters.append(this.filterHint);

    this.pages = doc.createElement('div');
    this.pages.className = 'inventory-pages';
    this.status = doc.createElement('p');
    this.status.className = 'inventory-status'; this.status.setAttribute('aria-live', 'polite');
    const layout = doc.createElement('div');
    layout.className = 'inventory-layout';
    this.grid = doc.createElement('div');
    this.grid.className = 'inventory-grid'; this.grid.setAttribute('role', 'group'); this.grid.setAttribute('aria-label', 'Inventory items');
    this.details = doc.createElement('section');
    this.details.className = 'inventory-details'; this.details.setAttribute('aria-label', 'Selected item');
    layout.append(this.grid, this.details);
    this.root.append(header, filters, this.pages, this.status, layout);
    host.append(this.root);
    this.refresh();
  }

  refresh() {
    const active = this.active(), nav = active?.dataset.nav, uid = this.uid;
    const summary = this.options.summary();
    this.title.textContent = summary.title; this.description.textContent = summary.text;
    this.shortcuts.replaceChildren(...summary.actions.map(action => this.action(action, 'shortcut')));
    this.updateListing(false);
    if (nav && active && !active.isConnected) {
      const next = nav.startsWith('action-') && uid !== this.uid ? undefined : this.findNav(nav);
      this.focus(next instanceof HTMLButtonElement && next.disabled ? this.initialFocus() : next ?? this.initialFocus());
    }
  }

  private selector(id: string, options: readonly (readonly [string, string])[], value: string, change: (value: string) => void) {
    const select = this.root.ownerDocument.createElement('select');
    select.dataset.nav = id;
    for (const [key, caption] of options) {
      const option = select.ownerDocument.createElement('option'); option.value = key; option.textContent = caption; select.append(option);
    }
    select.value = value;
    select.onchange = () => { change(select.value); this.updateListing(true); };
    select.onblur = () => { if (this.adjusting === select) this.adjustFilter(); };
    return select;
  }

  private updateListing(reset: boolean) {
    const entries = this.options.entries(), query = this.query.trim().toLocaleLowerCase();
    this.total = entries.length;
    const previous = this.listing.findIndex(entry => entry.item.uid === this.uid);
    this.listing = entries.filter(({ item, equipped, place }) => {
      const category = item.weapon ? 'weapon' : item.slot;
      return (this.category === 'all' || (this.category === 'equipped' ? equipped : this.category === category || this.category === place?.toLowerCase()))
        && (!query || `${item.name} ${category} ${RARITIES[item.rarity].name} ${place ?? ''}`.toLocaleLowerCase().includes(query));
    });
    if (this.order === 'recent') this.listing.reverse();
    else this.listing.sort((a, b) => {
      const primary = this.order === 'rarity' ? RARITY_ORDER.indexOf(b.item.rarity) - RARITY_ORDER.indexOf(a.item.rarity)
        : this.order === 'level' ? b.item.ilvl - a.item.ilvl || b.item.level - a.item.level : 0;
      return primary || byName.compare(a.item.name, b.item.name) || byName.compare(a.item.uid, b.item.uid);
    });
    const current = this.listing.findIndex(entry => entry.item.uid === this.uid);
    const index = current >= 0 ? current : reset ? 0 : Math.min(Math.max(0, previous), this.listing.length - 1);
    this.page = Math.max(0, Math.floor(index / INVENTORY_PAGE_SIZE));
    this.uid = this.listing[index]?.item.uid;
    this.renderPage();
  }

  private get lastPage() { return Math.max(0, Math.ceil(this.listing.length / INVENTORY_PAGE_SIZE) - 1); }

  private renderPage() {
    const first = this.page * INVENTORY_PAGE_SIZE;
    const visible = this.listing.slice(first, first + INVENTORY_PAGE_SIZE);
    const busy = this.root.ownerDocument.createDocumentFragment();
    for (const entry of visible) {
      const { item, equipped, place } = entry;
      const tile = this.button('', `item-${item.uid}`);
      tile.className = 'inventory-tile'; tile.dataset.uid = item.uid;
      tile.style.setProperty('--item-rarity', RARITIES[item.rarity].color);
      const icon = tile.ownerDocument.createElement('span');
      icon.className = 'inventory-icon'; icon.setAttribute('aria-hidden', 'true');
      icon.style.backgroundImage = itemVisual(item); icon.style.backgroundPosition = itemVisualPosition(item);
      const title = tile.ownerDocument.createElement('strong'); title.textContent = item.name;
      const slot = item.weapon?.heldSlot;
      const tag = tile.ownerDocument.createElement('small');
      tag.textContent = [RARITIES[item.rarity].name, slot !== undefined ? 'Held ' + (slot + 1) : equipped && 'Equipped', place].filter(Boolean).join(' · ');
      tile.append(icon, title, tag);
      tile.onclick = () => {
        this.select(item.uid, true);
        if (matchMedia('(max-width: 600px)').matches) this.details.scrollIntoView({ block: 'nearest' });
      };
      tile.onfocus = () => this.select(item.uid, true);
      busy.append(tile);
    }
    this.grid.replaceChildren(busy);
    const position = this.root.ownerDocument.createElement('span');
    position.textContent = `Page ${this.page + 1} of ${this.lastPage + 1}`;
    const paging = [
      ['First', 0, this.page === 0], ['Previous', this.page - 1, this.page === 0],
      ['Next', this.page + 1, this.page === this.lastPage], ['Last', this.lastPage, this.page === this.lastPage],
    ] as const;
    const pageButtons = paging.map(([label, target, disabled]) => {
      const button = this.button(label, `page-${label}`); button.disabled = disabled;
      button.setAttribute('aria-label', `${label} page`);
      button.onclick = () => this.changePage(target, button.dataset.nav);
      return button;
    });
    this.pages.hidden = this.lastPage === 0;
    this.pages.replaceChildren(pageButtons[0], pageButtons[1], position, pageButtons[2], pageButtons[3]);
    this.status.textContent = visible.length ? `${(first + 1).toLocaleString()}–${(first + visible.length).toLocaleString()} of ${this.listing.length.toLocaleString()} items${this.listing.length === this.total ? '' : ` · ${this.total.toLocaleString()} total`}`
      : this.total ? 'No items match these filters.' : 'There are no items here yet.';
    this.paintSelection();
  }

  private changePage(page: number, nav?: string) {
    if (page < 0 || page > this.lastPage || page === this.page) return;
    this.page = page;
    this.uid = this.listing[this.page * INVENTORY_PAGE_SIZE]?.item.uid;
    this.renderPage();
    const control = nav && this.findNav(nav);
    this.focus(control instanceof HTMLButtonElement && !control.disabled ? control : this.initialFocus());
  }

  private select(uid: string, audible: boolean) {
    if (uid === this.uid) return;
    this.uid = uid;
    if (audible) this.options.sound('ui.hover');
    this.paintSelection();
  }

  private paintSelection() {
    for (const tile of this.tiles()) {
      const selected = tile.dataset.uid === this.uid;
      tile.tabIndex = selected ? 0 : -1; tile.setAttribute('aria-pressed', `${selected}`);
      if (!selected) tile.removeAttribute('aria-describedby');
    }
    const entry = this.listing.slice(this.page * INVENTORY_PAGE_SIZE, (this.page + 1) * INVENTORY_PAGE_SIZE).find(candidate => candidate.item.uid === this.uid);
    this.details.hidden = !entry;
    if (!entry) { this.details.replaceChildren(); return; }
    const { text, actions } = this.options.detail(entry);
    const heading = this.root.ownerDocument.createElement('h3'); heading.textContent = entry.item.name;
    const description = heading.ownerDocument.createElement('p'); description.textContent = text;
    description.id = 'inventory-item-description';
    this.selectedTile()?.setAttribute('aria-describedby', description.id);
    const controls = heading.ownerDocument.createElement('div'); controls.className = 'inventory-actions';
    controls.append(...actions.map(action => this.action(action, 'action')));
    this.details.replaceChildren(heading, description, controls);
  }

  private button(label: string, nav: string) {
    const button = this.root.ownerDocument.createElement('button');
    button.type = 'button'; button.textContent = label; button.dataset.nav = nav;
    return button;
  }

  private action(action: Action, group: string) {
    const button = this.button(action.label, `${group}-${action.id ?? action.label}`);
    button.dataset.label = action.label;
    if (action.id) button.dataset.id = action.id;
    if (action.hint) button.title = action.hint;
    const explanation = action.detail || (action.disabled && action.hint);
    if (explanation) {
      const detail = button.ownerDocument.createElement('small'); detail.textContent = explanation; button.append(detail);
    }
    button.disabled = !!action.disabled;
    button.classList.toggle('disabled', button.disabled);
    button.onclick = () => { if (!button.disabled) { this.options.sound('ui.confirm'); action.action(); } };
    return button;
  }

  private tiles() { return Array.from(this.grid.querySelectorAll<HTMLButtonElement>('.inventory-tile')); }
  private selectedTile() { return this.tiles().find(tile => tile.dataset.uid === this.uid); }
  private findNav(nav: string) { return Array.from(this.root.querySelectorAll<HTMLElement>('[data-nav]')).find(el => el.dataset.nav === nav); }
  private active() {
    const focused = this.root.ownerDocument.activeElement;
    return focused instanceof HTMLElement && this.root.contains(focused) ? focused : undefined;
  }
  private focus(target?: HTMLElement) {
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  private enabled(group: HTMLElement) {
    return group.hidden ? [] : Array.from(group.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  }
  private initialFocus() { return this.selectedTile() ?? this.categories; }

  setControllerActive(active: boolean) {
    this.root.toggleAttribute('data-controller', active);
    if (!active) this.adjustFilter();
    else if (!this.active()) this.focus(this.initialFocus());
  }

  private adjustFilter(control?: HTMLSelectElement) {
    this.adjusting?.removeAttribute('data-adjusting');
    this.adjusting = control;
    control?.setAttribute('data-adjusting', '');
    this.filterHint.hidden = !control;
  }

  pageBy(direction: number) {
    this.adjustFilter();
    this.changePage(this.page + direction);
  }

  move(x: number, y: number) {
    const active = this.active() ?? this.initialFocus();
    if (active === this.adjusting && active instanceof HTMLSelectElement) {
      const count = active.options.length;
      active.selectedIndex = (active.selectedIndex + (x || y) + count) % count;
      active.dispatchEvent(new Event('change'));
      return;
    }

    const tiles = this.tiles(), index = tiles.indexOf(active as HTMLButtonElement);
    const filters = [this.search, this.categories, this.sorts];
    const pages = this.enabled(this.pages), shortcuts = this.enabled(this.shortcuts), actions = this.enabled(this.details);
    if (index >= 0) {
      const columns = Math.max(1, getComputedStyle(this.grid).gridTemplateColumns.trim().split(/\s+/).length);
      const rowStart = index - index % columns;
      const rowEnd = Math.min(rowStart + columns, tiles.length) - 1;
      if (x) {
        const target = index + x;
        if (target >= rowStart && target <= rowEnd) this.focus(tiles[target]);
        else if (x > 0) this.focus(actions[0]);
      } else if (y > 0) {
        const nextStart = rowStart + columns;
        if (nextStart < tiles.length) this.focus(tiles[Math.min(index + columns, tiles.length - 1)]);
        else this.focus(actions[0]);
      } else if (y < 0) this.focus(rowStart ? tiles[index - columns] : pages[0] ?? this.categories);
      return;
    }

    const actionIndex = actions.indexOf(active as HTMLButtonElement);
    if (actionIndex >= 0) {
      if (x < 0 || y < 0 && actionIndex === 0) this.focus(this.selectedTile());
      else if (y) this.focus(actions[actionIndex + y]);
      return;
    }

    const groups: readonly HTMLElement[][] = [shortcuts, filters, pages, tiles];
    const group = groups.findIndex(items => items.includes(active));
    if (group < 0) { this.focus(this.initialFocus()); return; }
    if (x) {
      const items = groups[group];
      this.focus(items[items.indexOf(active) + x]);
    } else if (y) {
      for (let i = group + y; i >= 0 && i < groups.length; i += y) {
        if (groups[i].length) {
          this.focus(i === 3 ? this.selectedTile() : i === 1 ? this.categories : groups[i][0]);
          return;
        }
      }
    }
  }

  confirm() {
    const active = this.active() ?? this.initialFocus();
    if (active instanceof HTMLSelectElement) {
      this.focus(active);
      this.adjustFilter(this.adjusting === active ? undefined : active);
    } else if (active instanceof HTMLInputElement) this.focus(active);
    else if (active.dataset.uid !== undefined) {
      this.select(active.dataset.uid, false);
      this.focus(this.enabled(this.details)[0] ?? active);
    } else if (active instanceof HTMLButtonElement) active.click();
  }

  back() {
    if (this.options.cancel?.()) return true;
    if (this.adjusting) { this.adjustFilter(); return true; }
    const active = this.active();
    if (active === this.search || active && this.details.contains(active)) {
      this.focus(this.initialFocus());
      return true;
    }
    return false;
  }

  key(event: KeyboardEvent) {
    if (event.target === this.search && event.code === 'Enter') {
      this.focus(this.initialFocus());
      return true;
    }
    const target: Record<string, number> = { PageUp: this.page - 1, PageDown: this.page + 1, Home: 0, End: this.lastPage };
    if (!Object.hasOwn(target, event.code)) return false;
    this.changePage(target[event.code]);
    return true;
  }
}
