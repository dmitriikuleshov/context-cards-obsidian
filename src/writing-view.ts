import { ItemView, setIcon, type WorkspaceLeaf } from 'obsidian';
import type ContextCardsPlugin from './main';
import {
  canPractise,
  correctedSentence,
  parseWritingAnalysis,
  writingPracticeFields,
  writingCorrectionTitle,
  validateWritingTarget,
  type WritingFinding,
  type WritingSession,
} from './writing';
import { writingHighlights } from './writing-workflow';
import { enhanceSelects } from './select-menu';
import { renderDraftPicker } from './draft-picker';
import { DeckPicker } from './deck-picker';
import { renderPanelHeader } from './panel-header';
import { renderErrorFeedback, scrollPanelToTop } from './error-feedback';
import { PreviewCard } from './preview-card';

export const WRITING_VIEW = 'context-cards-writing';
type Screen = 'review' | 'preview' | 'done';
export class WritingView extends ItemView {
  private current = '';
  private screen: Screen = 'review';
  private findingIds = new Map<string, string>();
  private editing?: string;
  private sections = new Map<string, boolean>();
  private attempt = 0;
  private renderKey = '';
  private editorValues = new Map<string, string>();
  private dropdownCleanup?: () => void;
  private deckPicker?: DeckPicker;
  private previewCards: PreviewCard[] = [];
  private previewAnswers = new Set<string>();
  private errorState?: { id: string; error: string; phase: WritingSession['phase'] };
  async onClose() {
    this.deckPicker?.close();
    this.dropdownCleanup?.();
    this.editorValues.clear();
    this.closePreviewCards();
  }
  private closePreviewCards() {
    for (const card of this.previewCards) card.cancelFlip();
    this.previewCards = [];
  }
  private scrollOwner(): HTMLElement {
    return this.contentEl.querySelector<HTMLElement>('.cc-panel-body') ?? this.contentEl;
  }
  private openEditor(f: WritingFinding) {
    this.editorValues.clear();
    this.editing = f.id;
    this.render();
  }
  constructor(
    leaf: WorkspaceLeaf,
    private host: ContextCardsPlugin,
  ) {
    super(leaf);
  }
  getViewType() {
    return WRITING_VIEW;
  }
  getDisplayText() {
    return 'Writing practice';
  }
  getIcon() {
    return 'spell-check';
  }
  async onOpen() {
    this.render();
  }
  show(s: WritingSession) {
    this.current = s.id;
    this.screen = 'review';
    this.editing = undefined;
    this.editorValues.clear();
    this.attempt++;
    this.render();
  }
  private button(root: HTMLElement, text: string, action: () => void, primary = false) {
    const b = root.createEl('button', {
      text,
      cls: primary ? 'cc-writing-button mod-cta' : 'cc-writing-button',
    });
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }
  private section(root: HTMLElement, key: string, title: string) {
    const el = root.createEl('details', { cls: 'cc-section' });
    el.dataset.writingSection = key;
    el.open = this.sections.get(key) ?? false;
    el.createEl('summary', { text: title });
    return el;
  }
  private active(s: WritingSession) {
    return s.findings.find((f) => f.id === this.findingIds.get(s.id)) ?? s.findings[0];
  }
  private selected(s: WritingSession) {
    return s.findings.filter((f) => f.selected && canPractise(f));
  }
  private pending(s: WritingSession) {
    return this.selected(s).filter((f) => !f.noteId);
  }
  private valid(f: WritingFinding) {
    try {
      writingPracticeFields(f);
      return true;
    } catch {
      return false;
    }
  }
  private changed(s: WritingSession) {
    s.error = '';
    this.host.persist();
    this.render();
  }
  private decide(s: WritingSession, f: WritingFinding, include: boolean) {
    if (s.phase !== 'idle' || f.noteId) return;
    if (include && f.kind !== 'grammar' && f.kind !== 'vocabulary') return;
    f.selected = include;
    f.dismissed = !include;
    this.findingIds.set(s.id, f.id);
    this.changed(s);
  }
  private field(
    root: HTMLElement,
    label: string,
    value: string,
    key: string,
    s: WritingSession,
    change: (v: string) => void,
    multiline = false,
    locked = false,
  ) {
    const wrap = root.createDiv({ cls: 'cc-field' }),
      id = `writing-${crypto.randomUUID()}`;
    wrap.createEl('label', { text: label, attr: { for: id } });
    const input = multiline
      ? wrap.createEl('textarea', { attr: { rows: '3' } })
      : wrap.createEl('input', { type: 'text' });
    input.id = id;
    input.value = this.editing ? (this.editorValues.get(key) ?? value) : value;
    input.dataset.writingField = key;
    input.disabled = s.phase !== 'idle' || locked;
    input.addEventListener('input', () => {
      if (this.editing) this.editorValues.set(key, input.value);
      change(input.value);
      s.error = '';
      this.host.persist();
    });
    return input;
  }
  private async prepare(s: WritingSession) {
    if (s.phase !== 'idle') return;
    const ticket = ++this.attempt;
    if (this.pending(s).some((f) => !this.valid(f))) await this.host.writing.generate(s);
    if (ticket !== this.attempt || this.current !== s.id) return;
    // A cancelled or unsuccessful attempt never silently advances the workflow.
    if (this.pending(s).every((f) => this.valid(f)) && !s.error) this.screen = 'preview';
    this.render();
  }
  private async export(s: WritingSession) {
    if (s.phase !== 'idle') return;
    const ticket = ++this.attempt;
    await this.host.writing.export(s);
    if (ticket !== this.attempt || this.current !== s.id) return;
    if (!s.error && !this.pending(s).length) this.screen = 'done';
    this.render();
  }
  render() {
    this.closePreviewCards();
    if (this.screen !== 'preview') this.previewAnswers.clear();
    this.deckPicker?.close();
    this.deckPicker = undefined;
    this.dropdownCleanup?.();
    this.dropdownCleanup = undefined;
    const root = this.contentEl,
      owner = this.scrollOwner(),
      scroll = owner.scrollTop;
    const focused = root.ownerDocument.activeElement as
      HTMLInputElement | HTMLTextAreaElement | null;
    const focusKey = focused && root.contains(focused) ? focused.dataset.writingField : undefined;
    const caret =
      focusKey && typeof focused?.selectionStart === 'number'
        ? [focused.selectionStart, focused.selectionEnd]
        : undefined;
    for (const d of Array.from(root.querySelectorAll<HTMLDetailsElement>('[data-writing-section]')))
      this.sections.set(d.dataset.writingSection!, d.open);
    root.empty();
    root.addClass('cc-panel', 'cc-writing-panel', 'cc-writing-workflow');
    root.lang = 'en';
    renderPanelHeader(root, () => this.host.openSettings());
    const sessions = this.host.writing.sessions,
      s = sessions.find((s) => s.id === this.current) ?? sessions.at(-1);
    if (!s) {
      this.errorState = undefined;
      const empty = root.createDiv({ cls: 'cc-empty' });
      empty.createEl('h2', { text: 'No writing drafts' });
      empty.createEl('p', { text: 'Select your English writing and choose Find mistakes.' });
      this.editorValues.clear();
      this.renderKey = '';
      owner.scrollTop = 0;
      return;
    }
    this.current = s.id;
    const scrollArea = root.createDiv({ cls: 'cc-panel-body' });
    const draftRow = scrollArea.createDiv({ cls: 'cc-draft-switcher' });
    const closeDraftPicker = renderDraftPicker(
      draftRow,
      'Writing review',
      sessions.map((item) => ({
        id: item.id,
        title: item.capture.book,
        description: item.created.slice(0, 16).replace('T', ' '),
      })),
      s.id,
      (id) => {
        const selected = this.host.writing.sessions.find((item) => item.id === id);
        if (selected) this.show(selected);
      },
    );
    const clear = draftRow.createEl('button', {
      text: 'Clear all',
      cls: 'cc-clear-drafts',
      attr: { type: 'button', 'aria-label': 'Clear all writing drafts' },
    });
    clear.addEventListener('click', () => {
      this.attempt++;
      this.editing = undefined;
      this.screen = 'review';
      this.current = '';
      void this.host.writing.clear();
    });
    clear.title =
      'Clear writing drafts and cancel analysis/preparation. Existing Anki cards and saved reviews are kept.';
    clear.disabled = sessions.some((s) => s.phase === 'exporting' || s.phase === 'saving');
    const body = scrollArea.createDiv({ cls: 'cc-writing-content' }),
      busy = s.phase !== 'idle';
    if (busy) {
      const status = body.createDiv({ cls: 'cc-busy', attr: { role: 'status' } });
      status.createSpan({ cls: 'cc-spinner' });
      status.createSpan({
        text:
          s.phase === 'analysing'
            ? 'Checking your writing…'
            : s.phase === 'generating'
              ? 'Preparing selected cards…'
              : s.phase === 'exporting'
                ? 'Adding cards to Anki…'
                : 'Saving review…',
      });
      if (s.phase === 'analysing' || s.phase === 'generating')
        this.button(status, 'Cancel', () => {
          this.attempt++;
          this.host.writing.cancel(s);
        });
    }
    if (s.error) {
      const error = renderErrorFeedback(
        body.createDiv(),
        s.error,
        this.host.settings,
        this.screen === 'preview' && this.pending(s).every((f) => this.valid(f)) ? 'anki' : 'model',
      );
      if (!busy) {
        if (!s.analysed)
          this.button(error, 'Try analysis again', () => void this.host.writing.analyse(s), true);
        else if (this.screen === 'preview' && this.pending(s).every((f) => this.valid(f)))
          this.button(error, 'Retry remaining cards', () => void this.export(s), true);
        else if (this.pending(s).length)
          this.button(error, 'Retry preparing cards', () => void this.prepare(s), true);
      }
    }
    if (this.editing) {
      const f = s.findings.find((f) => f.id === this.editing);
      if (f) this.renderEditor(body, s, f);
      else this.editing = undefined;
    }
    if (!this.editing) {
      if (this.screen === 'done') {
        body.createEl('h2', {
          text: s.findings.some((f) => f.noteId) ? 'Added to Anki' : 'Review finished',
        });
        body.createEl('p', {
          cls: 'cc-writing-success',
          text: `${s.findings.filter((f) => f.noteId).length} cards added. Your original text is unchanged.`,
        });
        this.button(body, 'Back to corrections', () => {
          this.screen = 'review';
          this.render();
        });
      } else if (this.screen === 'preview') this.renderPreviews(body, s);
      else this.renderReview(body, s);
      this.renderFooter(root, s);
    }
    const closeSelects = enhanceSelects(root);
    this.dropdownCleanup = () => {
      closeDraftPicker();
      closeSelects();
    };
    const key = `${this.current}/${this.screen}/${this.editing ?? ''}`;
    this.scrollOwner().scrollTop = this.renderKey === key ? scroll : 0;
    if (this.renderKey === key && focusKey) {
      const replacement = Array.from(
        root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-writing-field]'),
      ).find((el) => el.dataset.writingField === focusKey);
      replacement?.focus({ preventScroll: true });
      if (replacement && caret) replacement.setSelectionRange(caret[0]!, caret[1]!);
    }
    this.renderKey = key;
    const previous = this.errorState;
    if (
      s.error &&
      (previous?.id !== s.id ||
        previous.error !== s.error ||
        (previous.phase !== 'idle' && s.phase === 'idle'))
    )
      scrollPanelToTop(root, this.scrollOwner());
    this.errorState = { id: s.id, error: s.error, phase: s.phase };
  }
  private renderReview(body: HTMLElement, s: WritingSession) {
    const busy = s.phase !== 'idle',
      f = this.active(s);
    body.createEl('h2', { text: 'Review your writing' });
    const text = body.createDiv({
      cls: 'cc-writing-text',
      attr: { 'aria-label': 'Original selected text' },
    });
    let end = 0;
    for (const range of writingHighlights(s.capture.selected, s.findings)) {
      text.appendText(s.capture.selected.slice(end, range.start));
      const finding = s.findings.find((f) => f.id === range.id)!;
      const mark = this.button(text, s.capture.selected.slice(range.start, range.end), () => {
        this.findingIds.set(s.id, range.id);
        this.render();
        Array.from(this.contentEl.querySelectorAll<HTMLButtonElement>('.cc-writing-word'))
          .find((el) => el.dataset.findingId === range.id)
          ?.focus({ preventScroll: true });
        this.contentEl.querySelector('.cc-writing-change')?.scrollIntoView({ block: 'nearest' });
      });
      mark.className = 'cc-writing-word';
      mark.dataset.findingId = finding.id;
      mark.classList.toggle('is-kept', finding.selected || !!finding.noteId);
      mark.classList.toggle('is-skipped', !!finding.dismissed);
      mark.setAttribute('aria-pressed', String(f?.id === finding.id));
      mark.setAttribute(
        'aria-label',
        `${writingCorrectionTitle(finding)}${finding.noteId ? ', added' : finding.dismissed ? ', skipped' : finding.selected ? ', kept' : ''}`,
      );
      mark.createEl('sup', {
        text:
          finding.noteId || finding.selected
            ? '✓'
            : finding.dismissed
              ? '–'
              : String(s.findings.indexOf(finding) + 1),
      });
      end = range.end;
    }
    text.appendText(s.capture.selected.slice(end));
    if (!s.analysed) return;
    if (!s.findings.length) {
      body.createEl('p', {
        text: 'No issues were flagged. You can select another passage.',
      });
      return;
    }
    body.createDiv({ cls: 'cc-writing-legend', text: '✓ Card selected     – Not selected' });
    body.createEl('hr');
    if (!f) return;
    const change = body.createDiv({ cls: 'cc-writing-change' });
    change.createEl('del', { text: f.before });
    change.createSpan({ text: '→', attr: { 'aria-hidden': 'true' } });
    change.createEl('ins', { text: f.after || '(remove)' });
    body.createEl('p', { cls: 'cc-writing-why', text: f.explanation });
    if (f.noteId) {
      body.createEl('p', { cls: 'cc-writing-success', text: 'Already added to Anki.' });
      this.button(body, 'Open in Anki', () => void this.host.openAnki([f.noteId!]));
    } else if (f.kind === 'style' || f.kind === 'typo' || f.kind === 'unclear')
      body.createEl('p', {
        cls: 'cc-muted',
        text:
          f.kind === 'style'
            ? 'Optional style suggestion. No practice card is needed.'
            : f.kind === 'typo'
              ? 'Typing slip. No practice card is needed.'
              : 'Clarify your intended meaning before treating this as an error.',
      });
    const decisions = body.createDiv({ cls: 'cc-writing-decisions' });
    this.button(decisions, 'Edit', () => {
      this.openEditor(f);
    }).disabled = busy || !!f.noteId;
    let valid = true;
    try {
      correctedSentence(f);
      if (canPractise(f)) validateWritingTarget(f);
      if (!f.explanation.trim()) valid = false;
    } catch {
      valid = false;
    }
    const toggle = decisions.createEl('label', { cls: 'cc-writing-card-toggle' });
    toggle.dataset.writingCardToggle = '';
    const checkbox = toggle.createEl('input', { type: 'checkbox' });
    checkbox.checked = f.selected || !!f.noteId;
    checkbox.disabled =
      busy || !!f.noteId || !valid || (f.kind !== 'grammar' && f.kind !== 'vocabulary');
    toggle.classList.toggle('is-selected', checkbox.checked);
    toggle.classList.toggle('is-disabled', checkbox.disabled);
    toggle.createSpan({ text: 'Create an Anki card' });
    checkbox.addEventListener('change', () => {
      this.decide(s, f, checkbox.checked);
      this.contentEl
        .querySelector<HTMLInputElement>('[data-writing-card-toggle] input')
        ?.focus({ preventScroll: true });
    });
  }
  private renderEditor(body: HTMLElement, s: WritingSession, f: WritingFinding) {
    body.createEl('h2', { text: 'Edit correction' });
    body.createEl('p', { text: f.original });
    const after = this.field(
      body,
      'Correction',
      f.after,
      `${f.id}-after`,
      s,
      () => {},
      false,
      !!f.noteId,
    );
    const why = this.field(
      body,
      'Explanation',
      f.explanation,
      `${f.id}-why`,
      s,
      () => {},
      true,
      !!f.noteId,
    );
    const more = this.section(body, 'edit-details', 'More details');
    const title = this.field(
      more,
      'Issue title',
      f.title,
      `${f.id}-title`,
      s,
      () => {},
      false,
      !!f.noteId,
    );
    const categoryWrap = more.createDiv({ cls: 'cc-field' }),
      categoryId = `writing-category-${crypto.randomUUID()}`;
    categoryWrap.createEl('label', { text: 'Finding category', attr: { for: categoryId } });
    const category = categoryWrap.createEl('select', {
      attr: { id: categoryId, 'aria-label': 'Finding category' },
    });
    for (const kind of ['grammar', 'vocabulary', 'style', 'unclear', 'typo'])
      category.createEl('option', { text: kind, attr: { value: kind } });
    category.value = this.editorValues.get('category') ?? f.kind;
    category.dataset.writingField = 'category';
    category.addEventListener('change', () => this.editorValues.set('category', category.value));
    category.disabled = s.phase !== 'idle' || !!f.noteId;
    const tip = this.field(more, 'Tip', f.tip, `${f.id}-tip`, s, () => {}, true, !!f.noteId);
    const before = this.field(
      more,
      'Highlighted text',
      f.before,
      `${f.id}-before`,
      s,
      () => {},
      false,
      !!f.noteId,
    );
    const formatWrap = more.createDiv({ cls: 'cc-field' }),
      formatId = `writing-format-${crypto.randomUUID()}`;
    formatWrap.createEl('label', { text: 'Exercise type', attr: { for: formatId } });
    const format = formatWrap.createEl('select', {
      attr: { id: formatId, 'aria-label': 'Exercise type' },
    });
    format.createEl('option', { text: 'Correct the mistake', attr: { value: 'correction' } });
    format.createEl('option', { text: 'Fill in the missing word', attr: { value: 'gap' } });
    format.value = this.editorValues.get('format') ?? f.format;
    format.dataset.writingField = 'format';
    format.addEventListener('change', () => this.editorValues.set('format', format.value));
    format.disabled = s.phase !== 'idle' || !!f.noteId;
    const cardInputs: Partial<
      Record<keyof NonNullable<WritingFinding['card']>, HTMLInputElement | HTMLTextAreaElement>
    > = {};
    if (f.card) {
      const details = this.section(more, 'card-fields', 'Edit card fields');
      for (const [label, key] of [
        ['Question', 'question'],
        ['Answer', 'answer'],
        ['Corrected sentence', 'corrected'],
        ['Hint', 'hint'],
        ['Card explanation', 'explanation'],
        ['Card tip', 'tip'],
      ] as const)
        cardInputs[key] = this.field(
          details,
          label,
          f.card[key],
          `${f.id}-card-${key}`,
          s,
          () => {},
          true,
          !!f.noteId,
        );
    }
    const error = body.createDiv({ cls: 'cc-writing-error', attr: { role: 'alert' } }),
      actions = body.createDiv({ cls: 'cc-writing-decisions' });
    this.button(actions, 'Cancel', () => {
      this.editing = undefined;
      this.editorValues.clear();
      this.render();
    }).disabled = s.phase !== 'idle';
    this.button(
      actions,
      'Save changes',
      () => {
        try {
          const draft = {
            ...f,
            title: title.value.trim(),
            kind: category.value as WritingFinding['kind'],
            before: before.value,
            after: after.value,
            explanation: why.value.trim(),
            tip: tip.value.trim(),
            format: format.value as WritingFinding['format'],
          };
          if (draft.kind !== 'unclear') correctedSentence(draft);
          if (canPractise(draft)) {
            validateWritingTarget(draft);
            const findings = s.findings.map((item) => (item.id === f.id ? draft : item));
            const visible = new Set(
              writingHighlights(s.capture.selected, findings).map((range) => range.id),
            );
            if (findings.some((item) => canPractise(item) && !visible.has(item.id)))
              throw new Error('Corrections overlap. Choose a smaller highlighted target.');
          }
          if (!draft.explanation) throw new Error('Enter an explanation.');
          if (!draft.title) throw new Error('Enter an issue title.');
          if (draft.format === 'gap' && !draft.after.trim())
            throw new Error('Use Correct the mistake for a deletion.');
          parseWritingAnalysis(
            JSON.stringify({
              summary: '',
              findings: [
                {
                  kind: draft.kind,
                  title: draft.title,
                  original_sentence: draft.original,
                  target_before: draft.before,
                  target_after: draft.after,
                  explanation: draft.explanation,
                  tip: draft.tip,
                  pattern: draft.pattern,
                  recommended_format: draft.format,
                },
              ],
            }),
            s.capture.selected,
          );
          const underlyingChanged = (
            ['before', 'after', 'explanation', 'tip', 'kind', 'format'] as const
          ).some((key) => draft[key] !== f[key]);
          if (!underlyingChanged && f.card) {
            draft.card = { ...f.card };
            for (const [key, input] of Object.entries(cardInputs))
              (draft.card as unknown as Record<string, string>)[key] = input!.value;
            writingPracticeFields(draft);
          }
          Object.assign(f, draft);
          if (!canPractise(f)) f.selected = false;
          if (underlyingChanged) this.host.writing.editFinding(f);
          this.editing = undefined;
          this.editorValues.clear();
          this.changed(s);
        } catch (e) {
          renderErrorFeedback(
            error,
            e instanceof Error ? e.message : String(e),
            this.host.settings,
            'validation',
          );
          body.prepend(error);
          scrollPanelToTop(this.contentEl, body);
        }
      },
      true,
    ).disabled = s.phase !== 'idle' || !!f.noteId;
  }
  private renderPreviews(body: HTMLElement, s: WritingSession) {
    const corrections = this.button(body, '← Corrections', () => {
      this.screen = 'review';
      this.render();
    });
    corrections.addClass('cc-writing-back');
    body.createEl('h2', { text: 'Review your cards' });
    body.createEl('p', { cls: 'cc-muted', text: 'Check the question and answer before adding.' });
    const selected = this.selected(s);
    for (const [i, f] of selected.entries()) {
      const card = body.createEl('article', { cls: 'cc-writing-preview' });
      const heading = card.createEl('h3', { text: `Card ${i + 1}` });
      heading.id = `cc-writing-preview-${crypto.randomUUID()}`;
      card.setAttribute('aria-labelledby', heading.id);
      if (f.noteId)
        card.createEl('p', {
          cls: 'cc-writing-success',
          text: f.reused ? '✓ Existing Anki practice reused' : '✓ Already added',
        });
      try {
        const fields = writingPracticeFields(f);
        const showSide = (answer: boolean) => {
          front.hidden = answer;
          back.hidden = !answer;
        };
        const preview = new PreviewCard(card, (answer) => {
          if (answer) this.previewAnswers.add(f.id);
          else this.previewAnswers.delete(f.id);
          showSide(answer);
        });
        this.previewCards.push(preview);
        const front = preview.element.createDiv({ cls: 'cc-writing-card-face' });
        front.createDiv({
          cls: 'cc-writing-card-instruction',
          text:
            f.card!.kind === 'gap' ? 'Fill in the missing word' : 'Correct the highlighted part',
        });
        // These fields come from the escaping/validation shared with the real Anki note.
        front.createDiv({ cls: 'cc-writing-question' }).innerHTML = fields.Question!;
        const back = preview.element.createDiv({ cls: 'cc-writing-card-face' });
        back.createDiv({ cls: 'cc-writing-answer' }).innerHTML = fields.Corrected!;
        back.createEl('p', { text: f.card!.explanation });
        if (f.card!.tip) back.createEl('p', { cls: 'cc-muted', text: f.card!.tip });
        const answer = this.previewAnswers.has(f.id);
        preview.showSide(answer);
        showSide(answer);
      } catch (e) {
        renderErrorFeedback(
          card.createDiv(),
          e instanceof Error ? e.message : String(e),
          this.host.settings,
          'validation',
        );
      }
    }
    if (!selected.length)
      body.createEl('p', { text: 'No cards selected. Return to corrections to keep one.' });
  }
  private renderFooter(root: HTMLElement, s: WritingSession) {
    const busy = s.phase !== 'idle';
    const footer = root.createDiv({ cls: 'cc-footer' });
    const destination = footer.createDiv({ cls: 'cc-destination cc-writing-destination' });
    const deckRow = destination.createDiv({ cls: 'cc-deck-row' });
    const icon = deckRow.createSpan({ cls: 'cc-deck-icon' });
    setIcon(icon, 'layers');
    icon.setAttribute('aria-hidden', 'true');
    this.deckPicker = new DeckPicker(deckRow, root, {
      value: s.deck,
      names: () => this.host.deckNames,
      onSelect: (value) => {
        if (value === s.deck) return;
        s.deck = value;
        s.error = '';
        this.host.persist();
      },
      refresh: () => this.host.refreshDecks(),
      disabled: busy,
    });
    const options = this.section(destination, 'options', 'Options');
    options.addClass('cc-technical', 'cc-destination-tools');
    options.addEventListener('toggle', () => {
      if (options.isConnected) this.sections.set('options', options.open);
    });
    this.button(options, 'Recheck selection', () => {
      void this.host.writing.analyse(s);
    }).disabled = busy || s.findings.some((f) => !!f.noteId);
    if (this.screen === 'done') return;
    const actions = footer.createDiv({ cls: 'cc-footer-actions cc-writing-footer-actions' }),
      pending = this.pending(s);
    if (!s.analysed) {
      actions.createSpan({ text: '0 cards selected' });
      this.button(
        actions,
        'Find mistakes',
        () => void this.host.writing.analyse(s),
        true,
      ).disabled = busy;
      return;
    }
    if (this.screen === 'preview') {
      actions.createSpan({
        text: `${pending.length} ${pending.length === 1 ? 'card' : 'cards'} selected`,
      });
      const valid = pending.length > 0 && pending.every((f) => this.valid(f));
      this.button(
        actions,
        `Add ${pending.length} ${pending.length === 1 ? 'card' : 'cards'} to Anki`,
        () => void this.export(s),
        true,
      ).disabled = busy || !valid;
      if (!valid && pending.length)
        this.button(actions, 'Prepare missing cards', () => void this.prepare(s)).disabled = busy;
    } else {
      const count = this.selected(s).length;
      actions.createSpan({ text: `${count} ${count === 1 ? 'card' : 'cards'} selected` });
      if (!count && s.findings.every((f) => f.dismissed || f.noteId))
        this.button(
          actions,
          'Finish review',
          () => {
            this.screen = 'done';
            this.render();
          },
          true,
        ).disabled = busy;
      else
        this.button(
          actions,
          `Review${count ? ' ' + count : ''} ${count === 1 ? 'card' : 'cards'}`,
          () => void this.prepare(s),
          true,
        ).disabled = busy || !count;
    }
  }
}
