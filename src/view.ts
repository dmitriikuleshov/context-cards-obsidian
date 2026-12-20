import { ItemView, Notice, setIcon, type WorkspaceLeaf } from 'obsidian';
import type ContextCardsPlugin from './main';
import { cardFields, type Draft } from './types';
import { answerValid, contextHtml, htmlText, issues, typedAnswer } from './text';
import { visibleDraft } from './fields';
import { CARD_CSS, examplesHtml } from './templates';
import { enhanceSelects } from './select-menu';
import { DeckPicker } from './deck-picker';
import { TagEditorState } from './tag-editor';
import { renderPanelHeader } from './panel-header';
import { renderErrorFeedback, scrollPanelToTop } from './error-feedback';
import { ExamplesEditorState, renderExamplesEditor } from './examples-editor';

export const VIEW_TYPE = 'context-cards-review';
export class ReviewView extends ItemView {
  private currentId = '';
  private tab: 'edit' | 'preview' = 'edit';
  private direction: 'recognition' | 'recall' = 'recognition';
  private back = false;
  private previewFrame?: HTMLIFrameElement;
  private previewObserver?: ResizeObserver;
  private previewAnimation?: Animation;
  private footer?: HTMLElement;
  private destination?: HTMLElement;
  private warning?: HTMLElement;
  private sections = new Map<string, boolean>();
  private dropdownCleanup?: () => void;
  private deckPicker?: DeckPicker;
  private errorState?: { id: string; error: string; phase: Draft['phase'] };
  private exampleStates = new WeakMap<Draft, ExamplesEditorState>();
  private tagStates = new WeakMap<Draft, TagEditorState>();
  private sidebarOverlay?: HTMLElement;
  constructor(
    leaf: WorkspaceLeaf,
    private plugin: ContextCardsPlugin,
  ) {
    super(leaf);
  }
  getViewType() {
    return VIEW_TYPE;
  }
  getDisplayText() {
    return 'Context Cards';
  }
  getIcon() {
    return 'book-open-check';
  }
  async onOpen() {
    this.render();
  }
  async onClose() {
    this.closeSidebarDialog();
    this.deckPicker?.close();
    this.dropdownCleanup?.();
    this.previewObserver?.disconnect();
    this.cancelPreviewFlip();
  }
  show(draft: Draft) {
    if (draft.id !== this.currentId) this.closeSidebarDialog();
    this.currentId = draft.id;
    this.tab = 'edit';
    this.back = false;
    this.render();
  }
  active(): Draft | undefined {
    return this.plugin.drafts.find((v) => v.id === this.currentId) ?? this.plugin.drafts.at(-1);
  }
  private closeSidebarDialog() {
    if (!this.sidebarOverlay) return;
    this.sidebarOverlay.remove();
    this.sidebarOverlay = undefined;
    this.contentEl.inert = false;
  }
  private openSidebarDialog(title: string, description: string, returnFocus: string) {
    const root = this.contentEl;
    const parent = root.parentElement;
    const win = root.ownerDocument.defaultView;
    if (this.sidebarOverlay || !parent || !win) return;
    this.deckPicker?.close();
    // Keep the overlay outside the scrolling editor and its redraws.
    const overlay = parent.createDiv({ cls: 'cc-sidebar-overlay' });
    overlay.toggleClass('cc-sidebar-anchor', win.getComputedStyle(parent).position === 'static');
    this.sidebarOverlay = overlay;
    const dialog = overlay.createDiv({
      cls: 'cc-sidebar-dialog cc-tooltip-scope',
      attr: { role: 'dialog', lang: 'en' },
    });
    const heading = dialog.createEl('h2', { text: title });
    const message = dialog.createEl('p', { text: description });
    const label = `cc-dialog-${crypto.randomUUID()}`;
    heading.id = label;
    message.id = `${label}-description`;
    dialog.setAttribute('aria-labelledby', heading.id);
    dialog.setAttribute('aria-describedby', message.id);
    const focusTrigger = () =>
      root.querySelector<HTMLButtonElement>(returnFocus)?.focus({ preventScroll: true });
    const cancel = () => {
      if (this.sidebarOverlay !== overlay) return;
      this.closeSidebarDialog();
      focusTrigger();
    };
    dialog.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        cancel();
      }
    });
    overlay.addEventListener('mousedown', (event) => {
      // Keep focus on the current button when the user clicks the shade.
      if (event.target === overlay) event.preventDefault();
    });
    overlay.addEventListener(
      'wheel',
      (event) => {
        if (event.target === overlay) event.preventDefault();
      },
      { passive: false },
    );
    root.inert = true;
    return { overlay, dialog, cancel, focusTrigger };
  }
  private confirmClear() {
    const drafts = [...this.plugin.drafts];
    const count = drafts.length;
    const question =
      count === 1 ? 'Clear this vocabulary draft?' : `Clear all ${count} vocabulary drafts?`;
    const busy = drafts.some((draft) => draft.phase === 'generating');
    const removed =
      count === 1
        ? 'The draft and its edits will be removed.'
        : 'The drafts and their edits will be removed.';
    const modal = this.openSidebarDialog(
      question,
      (busy ? 'Generation will stop. ' : '') + removed + ' Cards in Anki will stay.',
      '.cc-clear-drafts',
    );
    if (!modal) return;
    const { dialog, overlay, cancel, focusTrigger } = modal;
    const actions = dialog.createDiv({ cls: 'cc-sidebar-actions' });
    this.button(actions, 'Cancel', cancel).focus({ preventScroll: true });
    this.button(
      actions,
      count === 1 ? 'Clear draft' : `Clear ${count} drafts`,
      () => {
        if (this.sidebarOverlay !== overlay) return;
        this.closeSidebarDialog();
        if (
          count !== this.plugin.drafts.length ||
          drafts.some((d, i) => this.plugin.drafts[i] !== d)
        ) {
          focusTrigger();
          return;
        }
        void this.plugin.clearDrafts();
        this.contentEl.querySelector<HTMLButtonElement>('.cc-clear-result button')?.focus();
      },
      'cc-clear-accept',
    );
  }
  private chooseAnswer(draft: Draft) {
    const initial = { context: draft.context, answer: draft.answer, start: draft.answerStart };
    const modal = this.openSidebarDialog(
      'Choose the answer',
      'Highlight the word or phrase the card should ask for.',
      '.cc-answer-trigger',
    );
    if (!modal) return;
    const { dialog, overlay, cancel, focusTrigger } = modal;
    dialog.addClass('cc-answer-dialog');
    const input = dialog.createEl('textarea', {
      cls: 'cc-answer-text',
      attr: { 'aria-label': 'Context from your book', rows: '5' },
    });
    input.value = initial.context;
    const displayedContext = input.value;
    input.spellcheck = false;
    const row = dialog.createDiv({ cls: 'cc-answer-selection' });
    row.createSpan({ text: 'Answer' });
    const chosen = row.createEl('strong', { attr: { 'aria-live': 'polite' } });
    const actions = dialog.createDiv({ cls: 'cc-sidebar-actions' });
    this.button(actions, 'Cancel', cancel);
    const selection = () => {
      const selected = input.value.slice(input.selectionStart, input.selectionEnd);
      return {
        answer: selected.trim(),
        start: input.selectionStart + selected.length - selected.trimStart().length,
      };
    };
    const save = this.button(
      actions,
      'Set answer',
      () => {
        if (this.sidebarOverlay !== overlay) return;
        const selected = selection();
        if (!/[\p{L}\p{N}]/u.test(selected.answer)) return;
        if (
          this.active() !== draft ||
          draft.phase === 'saved' ||
          draft.phase === 'sending' ||
          draft.context !== initial.context ||
          draft.answer !== initial.answer ||
          draft.answerStart !== initial.start
        ) {
          cancel();
          new Notice('This draft changed. Open the answer picker again.');
          return;
        }
        const context = input.value === displayedContext ? initial.context : input.value;
        const sourceOffset = (offset: number) => {
          // Keep the original line endings when the user only selects an answer.
          for (const pair of context.matchAll(/\r\n/g)) {
            if (pair.index >= offset) break;
            offset++;
          }
          return offset;
        };
        const start = sourceOffset(selected.start);
        const answer = context.slice(start, sourceOffset(selected.start + selected.answer.length));
        this.closeSidebarDialog();
        if (context !== draft.context || answer !== draft.answer || start !== draft.answerStart) {
          draft.context = context;
          draft.answer = answer;
          draft.answerStart = start;
          this.changed(draft);
          this.render();
        }
        if (this.contentEl.querySelector('.cc-answer-trigger')) focusTrigger();
        else this.contentEl.querySelector<HTMLButtonElement>('.cc-tabs .is-active')?.focus();
      },
      'cc-answer-accept',
    );
    const showSelection = () => {
      const { answer } = selection();
      const valid = /[\p{L}\p{N}]/u.test(answer);
      const text = valid ? typedAnswer(answer) : 'No text selected';
      if (chosen.textContent !== text) chosen.textContent = text;
      save.disabled = !valid;
    };
    for (const event of ['select', 'keyup', 'pointerup', 'input'])
      input.addEventListener(event, showSelection);
    input.focus({ preventScroll: true });
    if (answerValid(draft)) {
      // Textareas normalize CRLF to LF before reporting selection offsets.
      const offset = (end: number) => initial.context.slice(0, end).replace(/\r\n?/g, '\n').length;
      input.setSelectionRange(offset(initial.start), offset(initial.start + initial.answer.length));
    }
    showSelection();
  }
  private button(
    parent: HTMLElement,
    text: string,
    action: () => void,
    cls = '',
  ): HTMLButtonElement {
    const button = parent.createEl('button', { text, cls });
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }
  private changed(draft: Draft) {
    draft.revision++;
    draft.error = '';
    draft.duplicates = undefined;
    draft.allowDuplicate = false;
    this.plugin.persist();
    this.refreshFooter(draft);
  }
  private field(
    parent: HTMLElement,
    label: string,
    value: string,
    action: (v: string) => void,
    options: { multiline?: boolean; rows?: number; hint?: string } = {},
  ): HTMLInputElement | HTMLTextAreaElement {
    const wrapper = parent.createDiv({ cls: 'cc-field' });
    const id = `cc-${crypto.randomUUID()}`;
    wrapper.createEl('label', { text: label, attr: { for: id } });
    const input = options.multiline
      ? wrapper.createEl('textarea', { attr: { rows: String(options.rows ?? 3) } })
      : wrapper.createEl('input', { type: 'text' });
    input.id = id;
    input.dataset.ccField = label;
    input.value = value;
    input.spellcheck = true;
    input.addEventListener('input', () => action(input.value));
    if (options.hint) {
      input.title = options.hint;
      input.setAttribute('aria-description', options.hint);
    }
    return input;
  }
  private section(parent: HTMLElement, key: string, label: string): HTMLDetailsElement {
    const details = parent.createEl('details', { cls: 'cc-section' });
    details.dataset.ccSection = key;
    details.open = this.sections.get(key) ?? false;
    const summary = details.createEl('summary', { text: label });
    if (key === 'explanation') {
      summary.addEventListener('click', () => {
        if (details.open) return;
        const win = details.ownerDocument.defaultView;
        win?.requestAnimationFrame(() => {
          if (!details.isConnected || !details.open) return;
          details.scrollIntoView({
            block: 'start',
            inline: 'nearest',
            behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'instant'
              : 'smooth',
          });
        });
      });
    }
    return details;
  }
  render() {
    this.deckPicker?.close();
    this.deckPicker = undefined;
    this.dropdownCleanup?.();
    this.previewObserver?.disconnect();
    this.cancelPreviewFlip();
    this.previewFrame = undefined;
    const root = this.contentEl;
    for (const details of Array.from(
      root.querySelectorAll<HTMLDetailsElement>('details[data-cc-section]'),
    ))
      this.sections.set(details.dataset.ccSection!, details.open);
    const focused = root.ownerDocument.activeElement as
      HTMLInputElement | HTMLTextAreaElement | null;
    const focusKey = focused && root.contains(focused) ? focused.dataset.ccField : undefined;
    const cursor =
      focused && typeof focused.selectionStart === 'number'
        ? ([focused.selectionStart, focused.selectionEnd ?? focused.selectionStart] as const)
        : undefined;
    const scrollTop = root.scrollTop;
    this.destination = undefined;
    root.empty();
    root.addClass('cc-panel');
    root.lang = 'en';
    renderPanelHeader(root, () => this.plugin.openSettings());
    const draft = this.active();
    if (!draft) {
      this.errorState = undefined;
      const count = this.plugin.clearedDraftCount;
      if (count) {
        const result = root.createDiv({ cls: 'cc-clear-result' });
        result.createSpan({
          attr: { role: 'status' },
          text: count === 1 ? '1 draft cleared' : `${count} drafts cleared`,
        });
        this.button(result, 'Undo', () => {
          if (!result.isConnected) return;
          void this.plugin.undoClearDrafts();
          root.querySelector<HTMLButtonElement>('.cc-clear-drafts')?.focus();
        });
      }
      const empty = root.createDiv({ cls: 'cc-empty' });
      empty.createDiv({ cls: 'cc-empty-icon', text: 'Aa' });
      empty.createEl('h2', { text: 'Keep the words worth keeping.' });
      empty.createEl('p', {
        text: 'Select a word or expression in your book, then click Explain word / phrase or use the editor context menu.',
      });

      this.button(empty, 'Check connections', () => this.plugin.checkConnections());

      return;
    }
    this.currentId = draft.id;
    const switcher = root.createDiv({ cls: 'cc-draft-switcher' });
    const select = switcher.createEl('select', { attr: { 'aria-label': 'Choose a draft' } });
    select.dataset.ccField = 'draft-switcher';
    for (const item of [...this.plugin.drafts].reverse()) {
      const word = `${item.phase === 'saved' ? '✓ ' : ''}${item.expression || item.answer}`;
      const option = select.createEl('option', {
        text: `${word} (${item.capture.book})`,
        value: item.id,
      });
      option.dataset.ccWord = word;
      option.dataset.ccSource = item.capture.book;
    }
    select.value = draft.id;
    select.addEventListener('change', () => {
      this.currentId = select.value;
      this.render();
    });
    const clear = this.button(
      switcher,
      'Clear drafts…',
      () => this.confirmClear(),
      'cc-clear-drafts',
    );
    clear.disabled = this.plugin.drafts.some((d) => d.phase === 'sending');
    clear.title = clear.disabled
      ? 'Wait for the Anki export to finish before clearing drafts.'
      : 'Remove all drafts from this panel and cancel pending generations. Anki notes are kept.';
    const tabs = root.createDiv({
      cls: 'cc-tabs',
      attr: { role: 'group', 'aria-label': 'Draft view' },
    });
    this.button(
      tabs,
      'Edit draft',
      () => {
        this.tab = 'edit';
        this.render();
        this.contentEl
          .querySelector<HTMLButtonElement>('.cc-tabs .is-active')
          ?.focus({ preventScroll: true });
      },
      this.tab === 'edit' ? 'is-active' : '',
    );
    this.button(
      tabs,
      'Preview cards',
      () => {
        this.tab = 'preview';
        this.back = false;
        this.render();
        this.contentEl
          .querySelector<HTMLButtonElement>('.cc-tabs .is-active')
          ?.focus({ preventScroll: true });
      },
      this.tab === 'preview' ? 'is-active' : '',
    );
    for (const [index, button] of Array.from(tabs.querySelectorAll('button')).entries()) {
      button.setAttribute('aria-pressed', String(index === (this.tab === 'edit' ? 0 : 1)));
      const label = button.textContent ?? '';
      button.textContent = '';
      setIcon(
        button.createSpan({ attr: { 'aria-hidden': 'true' } }),
        index === 0 ? 'pencil' : 'eye',
      );
      button.createSpan({ text: label });
    }
    this.warning = root.createDiv({
      cls: 'cc-warning',
      attr: { role: 'status', 'aria-live': 'polite' },
    });
    if (draft.phase === 'generating') {
      const busy = root.createDiv({ cls: 'cc-busy' });
      busy.createSpan({ cls: 'cc-spinner' });
      busy.createDiv({ text: 'Preparing your draft…' });
      this.button(busy, 'Cancel', () => this.plugin.cancel(draft));
      busy.title = 'The first request can take longer while the model loads.';
    }
    if (draft.pendingContent) {
      const suggestion = root.createDiv({ cls: 'cc-suggestion' });
      suggestion.createEl('strong', { text: 'A new version is ready.' });
      suggestion.createEl('p', {
        text: 'Your current edits are intact. Replace the teaching fields with the new version, or keep your draft.',
      });
      this.button(
        suggestion,
        'Apply new version',
        () => {
          if (
            draft.pendingSource &&
            (draft.pendingSource.context !== draft.context ||
              draft.pendingSource.answer !== draft.answer)
          ) {
            delete draft.pendingContent;
            delete draft.pendingSource;
            this.changed(draft);
            draft.error =
              'The source changed after this version was generated. Generate again for the updated passage.';
            this.render();
            return;
          }
          Object.assign(draft, draft.pendingContent);
          delete draft.pendingContent;
          delete draft.pendingSource;
          this.changed(draft);
          this.render();
        },
        'mod-cta',
      );
      this.button(suggestion, 'Keep my draft', () => {
        delete draft.pendingContent;
        delete draft.pendingSource;
        this.changed(draft);
        this.render();
      });
    }
    if (draft.phase === 'saved') {
      const saved = root.createDiv({ cls: 'cc-success' });
      saved.createEl('strong', { text: 'Two cards added to Anki.' });
      saved.createDiv({ text: draft.deck });
      const open = this.button(
        saved,
        'Open in Anki',
        async () => {
          open.disabled = true;
          open.textContent = 'Opening…';
          try {
            await this.plugin.openAnki([draft.noteId!]);
          } finally {
            open.disabled = false;
            open.textContent = 'Open in Anki';
          }
        },
        'mod-cta',
      );
      open.title = "Show this note in Anki's Browse window";
      this.button(saved, 'Continue reading', () => {
        void this.plugin.openSource(draft);
      });
    }
    const body = root.createDiv({ cls: 'cc-panel-body' });
    if (this.tab === 'preview') this.renderPreview(body, draft);
    else this.renderEditor(body, draft);
    this.footer = root.createDiv({ cls: 'cc-footer' });
    this.refreshFooter(draft);
    this.dropdownCleanup = enhanceSelects(root);
    if (focusKey) {
      const replacement = Array.from(
        root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-cc-field]'),
      ).find((e) => e.dataset.ccField === focusKey);
      if (replacement && !replacement.disabled) {
        replacement.focus({ preventScroll: true });
        if (cursor && typeof replacement.setSelectionRange === 'function')
          replacement.setSelectionRange(...cursor);
      }
    }
    root.scrollTop = draft.phase === 'saved' ? 0 : scrollTop;
    const previous = this.errorState;
    if (
      draft.error &&
      (previous?.id !== draft.id ||
        previous.error !== draft.error ||
        (['sending', 'generating'].includes(previous.phase) && previous.phase !== draft.phase))
    )
      scrollPanelToTop(root);
    this.errorState = { id: draft.id, error: draft.error, phase: draft.phase };
  }
  private renderEditor(body: HTMLElement, draft: Draft) {
    const disabled = draft.phase === 'saved' || draft.phase === 'sending';
    const update = (action: () => void) => {
      action();
      this.changed(draft);
    };
    const word = this.field(body, 'Word or expression', draft.expression, (v) =>
      update(() => {
        draft.expression = v;
      }),
    );
    word.parentElement?.addClass('cc-word');
    word.parentElement?.querySelector('label')?.addClass('cc-sr-only');
    const metadata = body.createDiv({ cls: 'cc-metadata-fields' });
    this.field(
      metadata,
      'Grammar',
      draft.partOfSpeech,
      (v) =>
        update(() => {
          draft.partOfSpeech = v;
        }),
      { hint: 'For example: plural noun, adjective, phrasal verb.' },
    );
    const ipa = this.field(
      metadata,
      draft.ipaVariant === 'british' ? 'British IPA' : 'American IPA',
      draft.americanIpa,
      (v) =>
        update(() => {
          draft.americanIpa = v;
        }),
      { hint: 'Pronunciation of the displayed dictionary entry.' },
    );
    ipa.spellcheck = false;
    this.field(
      body,
      'Meaning in this context',
      draft.meaning,
      (v) =>
        update(() => {
          draft.meaning = v;
        }),
      { multiline: true, rows: 2, hint: 'Used as the hidden definition on the recall card.' },
    );
    this.field(
      body,
      'General meaning',
      draft.generalMeaning ?? '',
      (v) =>
        update(() => {
          draft.generalMeaning = v;
        }),
      { multiline: true, rows: 2 },
    );
    const formation = this.field(
      body,
      'Word formation',
      draft.wordFormation ?? '',
      (v) =>
        update(() => {
          draft.wordFormation = v;
        }),
      { multiline: true, rows: 2 },
    );
    if (draft.wordFormation === '') formation.placeholder = 'No separate base word identified.';
    if (draft.wordFormation === undefined) {
      const fill = this.button(
        body,
        'Find base word',
        () => void this.plugin.generateWordFormation(draft),
        'cc-fill-general',
      );
      fill.disabled = draft.phase === 'generating' || !draft.expression.trim();
    }
    const f = cardFields(this.plugin.settings);
    if (f.context || (!disabled && !answerValid(draft))) this.renderContext(body, draft, disabled);
    const explanationSection = this.section(body, 'explanation', 'Explanation & usage notes');
    explanationSection.addClass('cc-teaching-section');
    this.field(
      explanationSection,
      'Explanation',
      draft.explanation,
      (v) =>
        update(() => {
          draft.explanation = v;
        }),
      { multiline: true, rows: 2 },
    );
    this.field(
      explanationSection,
      'Usage notes',
      draft.notes.join('\n'),
      (v) =>
        update(() => {
          draft.notes = v.split('\n').filter((s) => s.trim());
        }),
      { multiline: true, rows: 2 },
    );
    const examples = this.section(body, 'examples', 'Examples');
    examples.addClass('cc-examples');
    examples.addClass('cc-teaching-section');
    let exampleState = this.exampleStates.get(draft);
    if (!exampleState) this.exampleStates.set(draft, (exampleState = new ExamplesEditorState()));
    renderExamplesEditor(examples, draft, exampleState, () => this.changed(draft), disabled);
    const destination = body.createDiv({ cls: 'cc-destination' });
    this.destination = destination;
    const deckRow = destination.createDiv({ cls: 'cc-deck-row' });
    const icon = deckRow.createSpan({ cls: 'cc-deck-icon' });
    setIcon(icon, 'layers');
    icon.setAttribute('aria-hidden', 'true');
    this.deckPicker = new DeckPicker(deckRow, this.contentEl, {
      value: draft.deck,
      names: () => this.plugin.deckNames,
      onSelect: (value) => {
        if (value !== draft.deck)
          update(() => {
            draft.deck = value;
          });
      },
      refresh: () => this.plugin.refreshDecks(),
      disabled,
    });
    const technical = this.section(destination, 'anki', 'Tags');
    technical.addClass('cc-technical');
    technical.addClass('cc-destination-tools');
    let tags = this.tagStates.get(draft);
    if (!tags || tags.value !== draft.tags) {
      tags = new TagEditorState(draft.tags);
      this.tagStates.set(draft, tags);
    }
    tags.render(
      technical,
      (value) => {
        if (value !== draft.tags)
          update(() => {
            draft.tags = value;
          });
      },
      disabled,
    );
    const enabled: Record<string, boolean> = {
      Grammar: f.grammar,
      'American IPA': f.ipa !== 'off',
      'British IPA': f.ipa !== 'off',
      'Meaning in this context': !!f.meaningSentences,
      'General meaning': !!f.generalMeaningSentences,
      'Word formation': f.wordFormation,
      Explanation: !!f.explanationSentences,
    };
    for (const label of Array.from(body.querySelectorAll('label'))) {
      if (enabled[label.textContent ?? ''] === false) label.parentElement!.hidden = true;
    }
    metadata.hidden = !f.grammar && f.ipa === 'off';
    examples.hidden = !f.examples;
    if (!f.explanationSentences)
      explanationSection.querySelector('summary')!.textContent = 'Usage notes';
    for (const button of Array.from(body.querySelectorAll('button')))
      if (button.textContent === 'Find base word') button.hidden = !f.wordFormation;
    if (disabled)
      for (const control of Array.from(body.querySelectorAll('input,textarea,button')))
        (control as HTMLInputElement).disabled = true;
  }
  private renderContext(body: HTMLElement, draft: Draft, readOnly: boolean) {
    const section = body.createDiv({ cls: 'cc-context-field' });
    section.createEl('h3', { text: 'Context from your book' });
    const passage = section.createDiv({ cls: 'cc-context-passage' });
    if (!answerValid(draft)) {
      passage.textContent = draft.context;
      if (!readOnly)
        this.button(
          section,
          'Choose the answer',
          () => this.chooseAnswer(draft),
          'cc-answer-trigger',
        );
      return;
    }
    passage.appendText(draft.context.slice(0, draft.answerStart));
    if (readOnly) {
      passage.createEl('mark', { cls: 'cc-context-answer', text: draft.answer });
    } else {
      const answer = this.button(
        passage,
        '',
        () => this.chooseAnswer(draft),
        'cc-context-answer cc-answer-trigger',
      );
      answer.setAttribute('aria-label', `Change answer: ${typedAnswer(draft.answer)}`);
      answer.setAttribute('aria-haspopup', 'dialog');
      answer.createSpan({ text: draft.answer });
      setIcon(
        answer.createSpan({ cls: 'cc-answer-icon', attr: { 'aria-hidden': 'true' } }),
        'pencil',
      );
    }
    passage.appendText(draft.context.slice(draft.answerStart + draft.answer.length));
    const highlight = passage.querySelector('.cc-context-answer');
    if (highlight && passage.scrollHeight > passage.clientHeight) {
      const bounds = passage.getBoundingClientRect();
      const answer = highlight.getBoundingClientRect();
      if (answer.bottom > bounds.bottom) passage.scrollTop = answer.top - bounds.top - 12;
    }
  }
  private renderPreview(body: HTMLElement, draft: Draft) {
    const toolbar = body.createDiv({ cls: 'cc-preview-toolbar' });
    toolbar.setAttribute('role', 'group');
    toolbar.setAttribute('aria-label', 'Card type');
    const recognition = this.button(toolbar, 'Recognition', () => {
      this.cancelPreviewFlip();
      this.direction = 'recognition';
      this.back = false;
      this.updatePreview(draft);
    });
    recognition.dataset.ccDirection = 'recognition';
    recognition.setAttribute('aria-label', 'Recognition');
    const recall = this.button(toolbar, 'Recall', () => {
      this.cancelPreviewFlip();
      this.direction = 'recall';
      this.back = false;
      this.updatePreview(draft);
    });
    recall.dataset.ccDirection = 'recall';
    recall.setAttribute('aria-label', 'Recall');
    const card = body.createDiv({ cls: 'cc-preview-card' });
    const header = card.createDiv({ cls: 'cc-preview-card-header' });
    header.createSpan({ cls: 'cc-preview-side' });
    this.button(header, 'Flip card', () => void this.flipPreview(card, draft));
    const frame = card.createEl('iframe', {
      cls: 'cc-preview-frame',
      attr: { title: 'Anki card preview', sandbox: 'allow-same-origin' },
    });
    this.previewFrame = frame;
    frame.addEventListener('load', () => {
      if (this.previewFrame !== frame || !frame.contentDocument?.querySelector('.cc-card')) return;
      this.previewObserver?.disconnect();
      const content = frame.contentDocument.body;
      const resize = () => {
        frame.style.height = `${Math.ceil(content.getBoundingClientRect().height) + 2}px`;
      };
      this.previewObserver = new ResizeObserver(resize);
      this.previewObserver.observe(content);
      resize();
      frame.classList.add('is-ready');
    });
    frame.title = 'Anki card preview. Typed answers are compared during review in Anki.';
    this.updatePreview(draft);
  }
  private cancelPreviewFlip() {
    this.previewAnimation?.cancel();
    this.previewAnimation = undefined;
  }
  private async flipPreview(card: HTMLElement, draft: Draft) {
    if (this.previewAnimation) return;
    const showOtherSide = () => {
      this.back = !this.back;
      this.updatePreview(draft);
    };
    if (
      !this.previewFrame?.classList.contains('is-ready') ||
      typeof card.animate !== 'function' ||
      card.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      showOtherSide();
      return;
    }

    const angle = this.back ? 88 : -88;
    const face = {
      transform: 'perspective(1350px) rotateY(0deg) scale(1)',
      boxShadow: 'inset 0 0 0 0 transparent',
    };
    const edge = {
      transform: `perspective(1350px) rotateY(${angle}deg) scale(.97)`,
      boxShadow: 'inset 0 0 0 2px var(--cc-accent)',
    };
    const turnAway = card.animate([face, edge], {
      duration: 245,
      easing: 'cubic-bezier(.45, .05, .75, .55)',
      fill: 'forwards',
    });
    this.previewAnimation = turnAway;
    await turnAway.finished.catch(() => undefined);
    if (this.previewAnimation !== turnAway) return;

    // Keep the loaded iframe and switch its contents while the card is edge-on.
    showOtherSide();
    const turnBack = card.animate(
      [{ ...edge, transform: `perspective(1350px) rotateY(${-angle}deg) scale(.97)` }, face],
      { duration: 295, easing: 'cubic-bezier(.15, .55, .28, 1)', fill: 'both' },
    );
    this.previewAnimation = turnBack;
    turnAway.cancel();
    await turnBack.finished.catch(() => undefined);
    if (this.previewAnimation === turnBack) this.cancelPreviewFlip();
  }
  private updatePreview(draft: Draft) {
    if (!this.previewFrame) return;
    for (const button of Array.from(
      this.contentEl.querySelectorAll<HTMLButtonElement>('[data-cc-direction]'),
    )) {
      const selected = button.dataset.ccDirection === this.direction;
      button.setAttribute('aria-pressed', String(selected));
    }
    const header = this.previewFrame.parentElement?.querySelector('.cc-preview-card-header');
    const side = header?.querySelector('.cc-preview-side');
    if (side) side.textContent = this.back ? 'Answer' : 'Question';
    const flip = header?.querySelector('button');
    if (flip) flip.title = this.back ? 'Show question' : 'Show answer';
    const original = draft;
    draft = visibleDraft(draft, this.plugin.settings);
    const list = (values: string[]) =>
      `<ul>${values
        .filter(Boolean)
        .map((v) => `<li>${htmlText(v)}</li>`)
        .join('')}</ul>`;
    let html = '';
    if (this.direction === 'recognition')
      html =
        `<div class="cc-eyebrow">Recall the meaning used in the source</div><div class="cc-expression">${htmlText(draft.expression)}</div>` +
        (this.back
          ? draft.context
            ? `<div class="cc-context">${contextHtml(draft)}</div>`
            : ''
          : draft.context
            ? `<details class="cc-details"><summary>Show context</summary><div>${contextHtml(draft)}</div></details>`
            : '');
    else
      html =
        `<div class="cc-eyebrow">Restore the original word or expression</div><div class="cc-context">${contextHtml(original, true)}</div>` +
        (this.back
          ? `<div class="cc-expression">${htmlText(typedAnswer(draft.answer))}</div>`
          : ` ${draft.meaning ? `<details class="cc-details"><summary>Show definition</summary><div>${htmlText(draft.meaning)}</div></details>` : ''}<input id="typeans" aria-label="Your answer" placeholder="Type the missing expression" autocomplete="off">`);
    if (this.back)
      html +=
        `<div class="cc-notes">${[draft.partOfSpeech, draft.americanIpa].filter(Boolean).map(htmlText).join(' · ')}</div>` +
        `<hr id="answer">${draft.meaning ? `<div class="cc-label">Meaning in this context</div><div class="cc-meaning">${htmlText(draft.meaning)}</div>` : ''}${draft.generalMeaning ? `<div class="cc-label">General meaning</div><div>${htmlText(draft.generalMeaning)}</div>` : ''}${draft.wordFormation ? `<div class="cc-label">Word formation</div><div>${htmlText(draft.wordFormation)}</div>` : ''}${draft.explanation ? `<div class="cc-label">Explanation</div><div>${htmlText(draft.explanation)}</div>` : ''}${draft.examples.length ? `<div class="cc-label">Usage examples</div>${examplesHtml(draft)}` : ''}${draft.notes.length ? `<div class="cc-label">Usage notes</div>${list(draft.notes)}` : ''}`;
    const bodyClass = this.contentEl.ownerDocument.body.classList.contains('theme-dark')
      ? 'card nightMode'
      : 'card';
    const dark = bodyClass.includes('nightMode');
    const background = dark ? '#202420' : '#faf9f6';
    const document = this.previewFrame.contentDocument;
    const card = document?.querySelector<HTMLElement>('.cc-card');
    // Keep the loaded document and stylesheet while flipping. Navigating srcdoc
    // for every side briefly exposes the iframe's blank canvas in dark themes.
    if (this.previewFrame.classList.contains('is-ready') && card && document) {
      document.body.className = bodyClass;
      document.documentElement.style.backgroundColor = background;
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
      card.innerHTML = html;
      return;
    }
    this.previewFrame.classList.remove('is-ready');
    this.previewFrame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><style>${CARD_CSS}html{background:${background};color-scheme:${dark ? 'dark' : 'light'}}body{margin:0;padding:20px}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #cdd5c5;border-radius:6px;font:inherit}</style></head><body class="${bodyClass}"><div class="cc-card">${html}</div></body></html>`;
  }
  private refreshFooter(draft: Draft) {
    if (this.warning) {
      const detailsOpen =
        this.warning.querySelector<HTMLDetailsElement>('.cc-error-details')?.open ??
        this.sections.get('error-details') ??
        false;
      this.warning.empty();
      if (draft.error)
        renderErrorFeedback(this.warning.createDiv(), draft.error, this.plugin.settings);
      const details = this.warning.querySelector<HTMLDetailsElement>('.cc-error-details');
      if (details) {
        details.dataset.ccSection = 'error-details';
        details.open = detailsOpen;
      }
      if (draft.status !== 'ready' && draft.question)
        this.warning.createDiv({ text: draft.question });
      this.warning.toggleClass('is-visible', !!draft.error || draft.status !== 'ready');
    }
    if (!this.footer) return;
    if (draft.phase === 'saved' || this.tab === 'preview') {
      this.footer.empty();
      return;
    }
    // Keep destination inputs mounted while footer validation/actions refresh on each keystroke.
    for (const child of Array.from(this.footer.children))
      if (child !== this.destination) child.remove();
    if (this.destination && this.destination.parentElement !== this.footer)
      this.footer.appendChild(this.destination);
    if (draft.duplicates?.length) {
      const duplicate = this.footer.createDiv({ cls: 'cc-duplicate' });
      duplicate.createDiv({ text: 'This expression is already in Anki.' });
      this.button(duplicate, 'View existing', () => void this.plugin.openAnki(draft.duplicates!));
      const label = duplicate.createEl('label');
      const check = label.createEl('input', { type: 'checkbox' });
      check.checked = draft.allowDuplicate;
      label.appendText(' Add as a different sense');
      check.addEventListener('change', () => {
        draft.allowDuplicate = check.checked;
        this.plugin.persist();
        this.refreshFooter(draft);
      });
    }
    const problems = issues(draft, this.plugin.settings);
    if (problems.length && draft.meaning)
      this.footer.createDiv({ cls: 'cc-validation', text: problems[0] });
    const actions = this.footer.createDiv({ cls: 'cc-footer-actions' });
    const generate = this.button(
      actions,
      draft.seconds !== undefined || draft.meaning || draft.explanation || draft.generalMeaning
        ? 'Regenerate'
        : 'Generate draft',
      () => void this.plugin.generate(draft),
    );
    generate.disabled = ['generating', 'sending'].includes(draft.phase);
    const approve = this.button(
      actions,
      draft.phase === 'sending' ? 'Adding…' : 'Add to Anki',
      () => void this.plugin.approve(draft),
      'mod-cta',
    );
    approve.disabled =
      problems.length > 0 ||
      ['generating', 'sending'].includes(draft.phase) ||
      !!draft.pendingContent ||
      (!!draft.duplicates?.length && !draft.allowDuplicate);
    approve.title = problems.join('\n');
    generate.title =
      draft.seconds === undefined
        ? 'Generate an editable draft'
        : `Last generation: ${draft.seconds.toFixed(1)}s`;
    const discard = this.button(
      actions,
      '',
      () => this.plugin.discard(draft),
      'cc-discard clickable-icon',
    );
    setIcon(discard, 'trash-2');
    discard.setAttribute('aria-label', 'Discard draft');
    discard.title = 'Discard draft';
    discard.disabled = draft.phase === 'sending';
  }
}
