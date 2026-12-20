import { setIcon } from 'obsidian';
import { cleanDeck } from './text';

const collator = new Intl.Collator(undefined, { numeric: true });

function compareDecks(left: string, right: string) {
  const a = left.split('::');
  const b = right.split('::');
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = collator.compare(a[i]!, b[i]!);
    if (order) return order;
  }
  return a.length - b.length;
}

interface DeckPickerOptions {
  value: string;
  names: () => readonly string[];
  onSelect: (name: string) => void;
  refresh: () => Promise<void>;
  disabled: boolean;
}

export class DeckPicker {
  private readonly root: HTMLElement;
  private readonly trigger: HTMLButtonElement;
  private readonly path: HTMLElement;
  private readonly popup: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly results: HTMLElement;
  private readonly refreshButton: HTMLButtonElement;
  private value: string;
  private names: string[] = [];
  private listeners?: AbortController;
  private resizing?: ResizeObserver;
  private refreshing = false;

  constructor(
    parent: HTMLElement,
    private readonly panel: HTMLElement,
    private readonly options: DeckPickerOptions,
  ) {
    this.value = options.value;
    this.root = parent.createDiv({ cls: 'cc-deck-picker' });
    const id = `cc-decks-${crypto.randomUUID()}`;
    this.trigger = this.root.createEl('button', {
      type: 'button',
      cls: 'cc-deck-trigger',
      attr: { 'aria-label': 'Deck', 'aria-expanded': 'false', 'aria-controls': id },
    });
    this.trigger.dataset.ccField = 'Deck';
    this.trigger.disabled = options.disabled;
    this.path = this.trigger.createSpan({ cls: 'cc-deck-path', attr: { id: `${id}-path` } });
    this.trigger.setAttribute('aria-describedby', this.path.id);
    setIcon(
      this.trigger.createSpan({ cls: 'cc-deck-chevron', attr: { 'aria-hidden': 'true' } }),
      'chevron-down',
    );
    this.showValue();
    this.popup = this.root.createDiv({
      cls: 'cc-deck-popup',
      attr: { id, role: 'group', 'aria-label': 'Choose an Anki deck' },
    });
    this.popup.hidden = true;
    const toolbar = this.popup.createDiv({ cls: 'cc-deck-toolbar' });
    const searchBox = toolbar.createEl('label', { cls: 'cc-deck-search' });
    searchBox.createSpan({ cls: 'cc-sr-only', text: 'Search decks' });
    setIcon(searchBox.createSpan({ attr: { 'aria-hidden': 'true' } }), 'search');
    this.search = searchBox.createEl('input', {
      type: 'search',
      placeholder: 'Search decks…',
      attr: { autocomplete: 'off', spellcheck: 'false' },
    });
    this.refreshButton = toolbar.createEl('button', {
      type: 'button',
      cls: 'cc-deck-refresh',
      attr: { 'aria-label': 'Refresh decks' },
    });
    setIcon(this.refreshButton.createSpan({ attr: { 'aria-hidden': 'true' } }), 'refresh-cw');
    this.refreshButton.createSpan({ text: 'Refresh' });
    this.results = this.popup.createDiv({
      cls: 'cc-deck-results',
      attr: { role: 'group', 'aria-label': 'Anki decks' },
    });
    this.trigger.addEventListener('click', () => {
      if (this.popup.hidden) this.open();
      else this.close();
    });
    this.search.addEventListener('input', () => {
      this.renderChoices();
      this.results.scrollTop = 0;
    });
    this.refreshButton.addEventListener('click', () => void this.refresh());
    this.root.addEventListener('keydown', (event) => this.onKeyDown(event));
  }

  close(restoreFocus = false) {
    this.listeners?.abort();
    this.listeners = undefined;
    this.resizing?.disconnect();
    this.resizing = undefined;
    this.popup.hidden = true;
    this.trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) this.trigger.focus({ preventScroll: true });
  }

  private open() {
    const doc = this.root.ownerDocument;
    const win = doc.defaultView;
    if (!win || this.trigger.disabled || this.panel.inert) return;
    this.popup.hidden = false;
    this.trigger.setAttribute('aria-expanded', 'true');
    this.search.value = '';
    this.names = [...new Set(this.options.names())].sort(compareDecks);
    this.renderChoices();
    this.results.scrollTop = 0;
    this.place();
    this.search.focus({ preventScroll: true });
    this.reveal(this.results.querySelector('[aria-current="true"]'));
    this.listeners = new win.AbortController();
    const { signal } = this.listeners;
    const dismissOutside = (event: Event) => {
      if (!event.composedPath().includes(this.root)) this.close();
    };
    doc.addEventListener('pointerdown', dismissOutside, { capture: true, signal });
    doc.addEventListener('focusin', dismissOutside, { signal });
    this.panel.addEventListener('scroll', () => this.place(), { passive: true, signal });
    win.addEventListener('resize', () => this.place(), { signal });
    if (win.ResizeObserver) {
      this.resizing = new win.ResizeObserver(() => this.place());
      this.resizing.observe(this.panel);
      this.resizing.observe(this.trigger);
    }
  }

  private place() {
    if (this.popup.hidden) return;
    const anchor = this.trigger.getBoundingClientRect();
    const panel = this.panel.getBoundingClientRect();
    const above = Math.floor(anchor.top - panel.top - 10);
    const below = Math.floor(panel.bottom - anchor.bottom - 10);
    const openBelow = above < 260 && below > above;
    this.popup.classList.toggle('is-below', openBelow);
    this.popup.style.maxHeight = `${Math.max(0, openBelow ? below : above)}px`;
  }

  private showValue() {
    this.path.textContent = this.value ? this.value.split('::').join(' › ') : 'Choose an Anki deck';
  }

  private select(deck: string) {
    this.value = deck;
    this.showValue();
    this.close(true);
    this.options.onSelect(deck);
  }

  private renderChoices() {
    const query = this.search.value.trim();
    const tokens = query
      .toLowerCase()
      .split(/[\s:›]+/)
      .filter(Boolean);
    const names = this.names;
    const available = new Set(names);
    const matches = names.filter((name) =>
      tokens.every((token) => name.toLowerCase().includes(token)),
    );
    this.results.replaceChildren();
    for (const name of matches) {
      const parts = name.split('::');
      const ancestors = parts.slice(0, -1);
      const showPath = tokens.length > 0 || !available.has(ancestors.join('::'));
      this.choice(
        name,
        parts.at(-1)!,
        showPath ? ancestors.join(' › ') : '',
        showPath ? 0 : Math.min(ancestors.length, 3),
      );
    }
    const custom = cleanDeck(query);
    if (
      custom &&
      query.split('::').every((part) => part.trim()) &&
      !names.some((name) => name.toLowerCase() === custom.toLowerCase())
    )
      this.choice(custom, 'Use as a new deck', custom.split('::').join(' › '), 0);
    if (!this.results.childElementCount) {
      this.results.createDiv({
        cls: 'cc-deck-empty',
        text: query ? 'No matching decks.' : 'Refresh to load decks from Anki.',
      });
    }
  }

  private choice(deck: string, title: string, path: string, depth: number) {
    const current = deck === this.value;
    const choice = this.results.createEl('button', {
      type: 'button',
      cls: 'cc-deck-option',
      attr: { 'aria-current': String(current) },
    });
    choice.classList.toggle('is-child', depth > 0);
    choice.style.setProperty('--cc-deck-depth', String(depth));
    const label = choice.createSpan({ cls: 'cc-deck-option-label' });
    label.createSpan({ text: title });
    if (path) label.createEl('small', { text: path });
    if (current)
      setIcon(
        choice.createSpan({ cls: 'cc-deck-check', attr: { 'aria-hidden': 'true' } }),
        'check',
      );
    choice.addEventListener('click', () => this.select(deck));
  }

  private reveal(row: HTMLElement | null) {
    if (!row) return;
    const list = this.results.getBoundingClientRect();
    const bounds = row.getBoundingClientRect();
    if (bounds.top < list.top) this.results.scrollTop += bounds.top - list.top;
    else if (bounds.bottom > list.bottom) this.results.scrollTop += bounds.bottom - list.bottom;
  }

  private async refresh() {
    if (this.refreshing) return;
    this.refreshing = true;
    this.refreshButton.setAttribute('aria-busy', 'true');
    this.refreshButton.setAttribute('aria-disabled', 'true');
    try {
      await this.options.refresh();
      if (this.popup.hidden || !this.root.isConnected) return;
      const scroll = this.results.scrollTop;
      const focusedOption = this.results.contains(this.root.ownerDocument.activeElement);
      this.names = [...new Set(this.options.names())].sort(compareDecks);
      this.renderChoices();
      this.results.scrollTop = scroll;
      if (focusedOption) this.search.focus({ preventScroll: true });
    } finally {
      this.refreshing = false;
      this.refreshButton.removeAttribute('aria-busy');
      this.refreshButton.removeAttribute('aria-disabled');
    }
  }

  private onKeyDown(event: KeyboardEvent) {
    if (this.popup.hidden || event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close(true);
      return;
    }
    const choices = Array.from(this.results.querySelectorAll<HTMLButtonElement>('button'));
    const inSearch = event.target === this.search;
    const index = choices.indexOf(event.target as HTMLButtonElement);
    if (!inSearch && index < 0) return;
    if (event.key === 'Enter' && inSearch) {
      event.preventDefault();
      event.stopPropagation();
      const current =
        !this.search.value.trim() &&
        choices.find((row) => row.getAttribute('aria-current') === 'true');
      (current || choices[0])?.click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      const next =
        event.key === 'ArrowDown' ? index + 1 : inSearch ? choices.length - 1 : index - 1;
      const row = next < 0 ? undefined : choices[Math.min(choices.length - 1, next)];
      (row ?? this.search).focus({ preventScroll: true });
      this.reveal(row ?? null);
    }
  }
}
