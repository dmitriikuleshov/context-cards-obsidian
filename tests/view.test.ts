// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ReviewView } from '../src/view';
import type ContextCardsPlugin from '../src/main';
import { DEFAULTS, type Content } from '../src/types';
import { createDraft, issues } from '../src/text';
import { restoreData } from '../src/storage';
import { noteFields } from '../src/templates';
import { installDomHelpers } from './dom';
beforeAll(installDomHelpers);
function setup() {
  const draft = createDraft(
    {
      text: 'She brushed off my advice.',
      start: 4,
      end: 15,
      selected: 'brushed off',
      file: 'Book.md',
      book: 'Book',
      vault: 'Test',
      mode: 'reading',
    },
    DEFAULTS,
  );
  Object.assign(draft, {
    expression: 'brush off',
    partOfSpeech: 'phrasal verb',
    americanIpa: '/bɹʌʃ ɔf/',
    meaning: 'dismiss without considering',
    explanation: 'She dismissed the advice.',
    examples: [
      'He brushed off my advice.',
      'They brushed off the warning.',
      'She brushed off the criticism.',
      'We brushed off his suggestion.',
      'They brushed off our complaints.',
    ],
  });
  const plugin = {
    settings: structuredClone(DEFAULTS),
    drafts: [draft],
    deckNames: [],
    persist: vi.fn(),
    approve: vi.fn(),
    generate: vi.fn(),
    generateGeneralMeaning: vi.fn(),
    discard: vi.fn(),
    clearDrafts: vi.fn(),
    openSource: vi.fn(),
    openSettings: vi.fn(),
    openAnki: vi.fn(),
  } as unknown as ContextCardsPlugin;
  const view = new ReviewView({} as any, plugin);
  view.show(draft);
  document.body.replaceChildren(view.contentEl);
  const click = (text: string) => {
    const surface = document.querySelector('.cc-sidebar-dialog') ?? view.contentEl;
    const button = Array.from(surface.querySelectorAll('button')).find(
      (e) => e.textContent === text || e.getAttribute('aria-label') === text,
    );
    expect(button).toBeTruthy();
    button!.click();
  };
  const field = (label: string) => {
    const e = Array.from(view.contentEl.querySelectorAll('label')).find(
      (e) => e.textContent === label,
    )!;
    return view.contentEl.querySelector(`#${e.htmlFor}`)! as HTMLInputElement | HTMLTextAreaElement;
  };
  return { draft, plugin, view, click, field };
}
describe('manual usage lists', () => {
  it('keeps Examples last and adds usages beyond the generation limit without changing other fields', () => {
    const { draft, view, click, field, plugin } = setup();
    const original = draft.explanation;
    plugin.settings.fields.maxUsages = 1;
    for (let i = 2; i <= 7; i++) {
      click('Add usage');
      for (const [label, value] of [
        [`Meaning / usage ${i}`, `Meaning ${i}`],
        [`Usage ${i}, example 1`, `Example ${i}.`],
      ]) {
        const input = field(label!);
        input.value = value!;
        input.dispatchEvent(new Event('input'));
      }
    }
    expect(draft.exampleGroups).toHaveLength(7);
    expect(draft.examples).toHaveLength(11);
    expect(draft.explanation).toBe(original);
    expect(issues(draft)).toEqual([]);
    const sections = view.contentEl.querySelectorAll('.cc-teaching-section');
    expect(sections[sections.length - 1]!.getAttribute('data-cc-section')).toBe('examples');
    const restored = restoreData({ drafts: [JSON.parse(JSON.stringify(draft))] }).drafts[0]!;
    expect(restored.exampleGroups).toEqual(draft.exampleGroups);
    expect(noteFields(restored).Examples).toContain('Example 7.');
  });
  it('adds a row, retains typing focus, and restores the latest edited text after deletion', () => {
    const { draft, view, click, field } = setup();
    click('Add example');
    const input = field('Usage example 6');
    expect(document.activeElement).toBe(input);
    input.value = 'Manually edited example.';
    input.dispatchEvent(new Event('input'));
    expect(document.activeElement).toBe(input);
    click('Delete usage 1, example 6');
    expect(draft.examples).toHaveLength(5);
    // A later edit must not be overwritten by Undo.
    field('Usage example 1').value = 'Keep this later edit.';
    field('Usage example 1').dispatchEvent(new Event('input'));
    view.render();
    click('Undo');
    expect(draft.examples[0]).toBe('Keep this later edit.');
    expect(draft.examples[5]).toBe('Manually edited example.');
    expect(noteFields(draft).Examples).toContain('Manually edited example.');
  });
  it('allows export after deleting the final usage and restores it alongside later additions', () => {
    const { draft, view, click, field } = setup();
    expect(view.contentEl.querySelector('.cc-examples')!.textContent).not.toContain(
      'Clear examples',
    );
    click('Delete usage 1');
    expect(draft.exampleGroups).toEqual([]);
    expect(draft.examples).toEqual([]);
    expect(issues(draft)).toEqual([]);
    expect(noteFields(draft).Examples).toBe('');
    expect(view.contentEl.querySelector('.cc-examples')!.textContent).not.toContain(
      'Clear examples',
    );
    const restored = restoreData({ drafts: [draft] }).drafts[0]!;
    expect(restored.exampleGroups).toEqual([]);
    expect(restored.examples).toEqual([]);
    click('Add usage');
    field('Meaning / usage 1').value = 'New usage';
    field('Meaning / usage 1').dispatchEvent(new Event('input'));
    click('Undo');
    expect(draft.exampleGroups).toHaveLength(2);
    expect(draft.exampleGroups![1]!.meaning).toBe('New usage');
    expect(draft.examples).toHaveLength(6);
  });
  it('deletes and restores a usage and an empty final example without losing incomplete work on reload', () => {
    const { draft, view, click } = setup();
    click('Add usage');
    expect(issues(draft)).toContain('Complete each meaning group and its examples.');
    click('Delete usage 2, example 1');
    const restored = restoreData({ drafts: [draft] }).drafts[0]!;
    expect(restored.exampleGroups![1]).toEqual({ meaning: '', examples: [] });
    click('Delete usage 2');
    expect(draft.exampleGroups).toHaveLength(1);
    expect(issues(draft)).toEqual([]);
    click('Undo');
    click('Undo');
    expect(draft.exampleGroups![1]!.examples).toEqual(['']);
    view.render();
    expect(view.contentEl.querySelectorAll('.cc-example-group')).toHaveLength(2);
  });
  it('keeps usage content expanded after redraw and hides the whole section when disabled', () => {
    const { view, plugin } = setup();
    expect(view.contentEl.querySelector('.cc-usage-toggle')).toBeNull();
    expect(view.contentEl.querySelector('.cc-example-group-header')).toBeNull();
    expect(view.contentEl.querySelector('.cc-example-group-body')!.hasAttribute('hidden')).toBe(
      false,
    );
    view.render();
    expect(view.contentEl.querySelector('.cc-example-group-body')!.hasAttribute('hidden')).toBe(
      false,
    );
    plugin.settings.fields.examples = false;
    view.render();
    expect(view.contentEl.querySelector('.cc-examples')!.hasAttribute('hidden')).toBe(true);
  });
  it('discards stale Undo after generation replaces examples and keeps saved/exporting content read-only', () => {
    const { draft, view, click } = setup();
    click('Delete usage 1');
    draft.examples = ['A new generated example.'];
    draft.exampleGroups = [{ meaning: 'New generation', examples: draft.examples }];
    view.render();
    expect(view.contentEl.querySelector('.cc-examples-undo')).toBeNull();
    for (const phase of ['sending', 'saved'] as const) {
      draft.phase = phase;
      view.render();
      const controls = view.contentEl.querySelectorAll<HTMLInputElement>(
        '.cc-examples button,.cc-examples textarea',
      );
      expect([...controls].every((control) => control.disabled)).toBe(true);
      click('Delete usage 1');
      expect(draft.examples).toEqual(['A new generated example.']);
      const examples = view.contentEl.querySelector<HTMLDetailsElement>(
        '[data-cc-section=examples]',
      )!;
      const before = examples.open;
      examples.querySelector('summary')!.click();
      expect(examples.open).not.toBe(before);
    }
  });
});
describe('editable review panel', () => {
  it('disables clearing while any draft is exporting and unlocks it when the export finishes', () => {
    const { plugin, view, click } = setup();
    const other = { ...structuredClone(plugin.drafts[0]!), id: 'sending' };
    other.phase = 'sending';
    plugin.drafts.push(other);
    view.render();
    const clear = () => view.contentEl.querySelector<HTMLButtonElement>('.cc-clear-drafts')!;
    expect(clear().disabled).toBe(true);
    click('Clear drafts…');
    expect(plugin.clearDrafts).not.toHaveBeenCalled();
    other.phase = 'saved';
    view.render();
    expect(clear().disabled).toBe(false);
    click('Clear drafts…');
    expect(plugin.clearDrafts).not.toHaveBeenCalled();
    click('Clear 2 drafts');
    expect(plugin.clearDrafts).toHaveBeenCalledOnce();
  });
  it('keeps the deck visible in the footer and restores focus after committing a custom deck', () => {
    const { view, draft, click, plugin } = setup();
    const deck = view.contentEl.querySelector<HTMLButtonElement>('.cc-deck-trigger')!;
    expect(view.contentEl.querySelector('.cc-footer')!.contains(deck)).toBe(true);
    click('Deck');
    const search = view.contentEl.querySelector<HTMLInputElement>('.cc-deck-search input')!;
    expect(document.activeElement).toBe(search);
    search.value = 'English::Books::New';
    search.dispatchEvent(new Event('input'));
    expect(draft.deck).not.toBe(search.value);
    view.contentEl.querySelector<HTMLButtonElement>('.cc-deck-option')!.click();
    expect(draft.deck).toBe('English::Books::New');
    expect(plugin.persist).toHaveBeenCalled();
    expect(document.activeElement).toBe(deck);
  });
  it('places explanation and usage notes between the book context and Examples', () => {
    const { view, field } = setup();
    const context = view.contentEl.querySelector('.cc-context-field')!;
    const explanation = field('Explanation').parentElement;
    const notes = field('Usage notes').parentElement!;
    expect(context.nextElementSibling).toBe(explanation);
    expect(notes.previousElementSibling).toBe(explanation);
    expect(notes.nextElementSibling?.matches('details[data-cc-section=examples]')).toBe(true);
  });
  it('edits grouped examples and renders safe headings in the Anki preview', () => {
    const { draft, view, field } = setup();
    draft.exampleGroups = [
      {
        meaning: 'Dismiss a concern',
        examples: ['She brushed off the warning.', 'He brushed off my advice.'],
      },
      {
        meaning: 'Remove by brushing',
        examples: ['She brushed off the dust.', 'He brushed off the crumbs.'],
      },
    ];
    view.render();
    expect(field('Meaning / usage 2').value).toBe('Remove by brushing');
    const example = field('Usage 2, example 1');
    example.value = 'He brushed off the dirt.';
    example.dispatchEvent(new Event('input'));
    expect(draft.exampleGroups[1]!.examples[0]).toBe(example.value);
    expect(draft.examples).toContain(example.value);
  });
  it('edits general meaning separately and keeps the contextual field intact', () => {
    const { draft, field, view } = setup();
    const original = draft.meaning;
    for (const phase of ['generating', 'editing'] as const) {
      draft.phase = phase;
      view.render();
      expect(view.contentEl.textContent).not.toContain('Generate general meaning');
    }
    const general = field('General meaning');
    general.value = 'General definition. General clarification.';
    general.dispatchEvent(new Event('input'));
    expect(draft.generalMeaning).toBe(general.value);
    expect(field('Meaning in this context').value).toBe(original);
  });
  it('keeps technical fields available and remembers expanded sections after an update', () => {
    const { view, field, draft } = setup();
    const technical = view.contentEl.querySelector<HTMLDetailsElement>('.cc-technical')!;
    expect(technical.open).toBe(false);
    technical.open = true;
    const tags = field('Tags');
    tags.value = 'english reading';
    tags.dispatchEvent(new Event('input'));
    tags.focus();
    view.render();
    expect(view.contentEl.querySelector<HTMLDetailsElement>('.cc-technical')!.open).toBe(true);
    expect(field('Tags').value).toBe('reading');
    expect(view.contentEl.querySelector('.cc-tag-chips')!.textContent).toContain('english');
    expect(draft.tags).toBe('context-cards english reading');
    expect(document.activeElement).toBe(field('Tags'));
    expect(view.contentEl.querySelector('.cc-field-hint')).toBeNull();
  });
  it('requires fresh confirmation if another panel changes the list', () => {
    const { plugin, click, draft } = setup();
    click('Clear drafts…');
    plugin.drafts = [{ ...draft, id: 'new' }];
    click('Clear draft');
    expect(plugin.clearDrafts).not.toHaveBeenCalled();
    expect(document.querySelector('.cc-sidebar-overlay')).toBeNull();
  });
  it('removes the sidebar overlay and releases the editor when closing the vocabulary view', async () => {
    const { view, plugin, click } = setup();
    click('Clear drafts…');
    expect(document.querySelector('.cc-sidebar-overlay')).toBeTruthy();
    expect(view.contentEl.inert).toBe(true);
    await view.onClose();
    expect(document.querySelector('.cc-sidebar-overlay')).toBeNull();
    expect(view.contentEl.inert).toBe(false);
    expect(plugin.clearDrafts).not.toHaveBeenCalled();
  });
  it('clears the draft selector only after confirmation', () => {
    const { view, plugin, click } = setup();
    vi.mocked(plugin.clearDrafts).mockImplementation(async () => {
      plugin.drafts = [];
      view.render();
    });
    click('Clear drafts…');
    click('Cancel');
    expect(plugin.clearDrafts).not.toHaveBeenCalled();
    click('Clear drafts…');
    click('Clear draft');
    expect(plugin.clearDrafts).toHaveBeenCalledOnce();
    expect(view.contentEl.querySelector('select')).toBeNull();
    expect(view.contentEl.querySelector('.cc-empty')).toBeTruthy();
  });
  it('edits grammar and IPA separately and exposes five example fields', () => {
    const { draft, field } = setup();
    for (const [label, value] of [
      ['Grammar', 'plural noun'],
      ['American IPA', '/ˈveɪɡəɹiz/'],
    ]) {
      const input = field(label!);
      input.value = value!;
      input.dispatchEvent(new Event('input'));
    }
    expect(draft.partOfSpeech).toBe('plural noun');
    expect(draft.americanIpa).toBe('/ˈveɪɡəɹiz/');
    expect(field('Usage example 5')).toBeTruthy();
    expect(draft.explanation).toBe('She dismissed the advice.');
  });
  it('retains keyboard focus and caret when an asynchronous update redraws the panel', () => {
    const { view, field } = setup();
    const input = field('Explanation');
    input.focus();
    input.setSelectionRange(5, 8);
    view.render();
    const replacement = field('Explanation');
    expect(document.activeElement).toBe(replacement);
    expect(replacement.selectionStart).toBe(5);
    expect(replacement.selectionEnd).toBe(8);
  });
  it('stores edits immediately and approves the edited draft', () => {
    const { draft, plugin, field, click } = setup(),
      input = field('Explanation');
    input.value = 'My edited explanation';
    input.dispatchEvent(new Event('input'));
    expect(draft.explanation).toBe('My edited explanation');
    expect(plugin.persist).toHaveBeenCalled();
    click('Add to Anki');
    expect(plugin.approve).toHaveBeenCalledWith(draft);
  });
  it('sets the exact repeated occurrence selected in the answer dialog', () => {
    const { draft, view, click } = setup();
    draft.context += '\r\nThe advice was useful.';
    view.render();
    click('Change answer: brushed off');
    const context = document.querySelector<HTMLTextAreaElement>('.cc-answer-text')!;
    const selectionStart = context.value.lastIndexOf('advice');
    context.setSelectionRange(selectionStart - 1, selectionStart + 6);
    click('Set answer');
    const start = draft.context.lastIndexOf('advice');
    expect(draft.context).toContain('\r\nThe advice');
    expect(draft.answer).toBe('advice');
    expect(draft.answerStart).toBe(start);
    const highlight = view.contentEl.querySelector('.cc-context-answer')!;
    expect(highlight.previousSibling?.textContent).toBe(draft.context.slice(0, start));
    expect(document.activeElement).toBe(highlight);
  });
  it('lets an older unaligned draft recover its answer with context display turned off', () => {
    const { draft, plugin, view, click } = setup();
    draft.answerStart = -1;
    plugin.settings.fields.context = false;
    view.render();
    click('Choose the answer');
    const context = document.querySelector<HTMLTextAreaElement>('.cc-answer-text')!;
    const start = draft.context.indexOf('brushed off');
    context.setSelectionRange(start, start + draft.answer.length);
    context.dispatchEvent(new Event('select'));
    click('Set answer');
    expect(draft.answerStart).toBe(start);
    expect(view.contentEl.querySelector('.cc-context-field')).toBeNull();
  });
  it('keeps the word formation field without showing a separate action during generation', () => {
    const { view, draft, field } = setup();
    draft.phase = 'generating';
    view.render();
    expect(field('Word formation').value).toBe('');
    expect(view.contentEl.textContent).not.toContain('Find base word');

    draft.phase = 'editing';
    draft.wordFormation = 'brush — To sweep lightly.';
    view.render();
    expect(field('Word formation').value).toBe('brush — To sweep lightly.');
  });
  it('locks draft fields and closes the answer picker when preparation starts', () => {
    const { view, draft, click, field } = setup();
    click('Change answer: brushed off');
    expect(document.querySelector('.cc-answer-dialog')).toBeTruthy();

    draft.phase = 'generating';
    draft.pendingContent = { ...draft };
    view.render();
    expect(document.querySelector('.cc-answer-dialog')).toBeNull();
    expect(view.contentEl.querySelector('.cc-answer-trigger')).toBeNull();
    expect(view.contentEl.querySelector('mark.cc-context-answer')?.textContent).toBe('brushed off');
    const inputLabels = [
      'Word or expression',
      'Grammar',
      'American IPA',
      'Meaning in this context',
      'General meaning',
      'Word formation',
      'Explanation',
      'Usage notes',
      'Usage example 1',
      'Tags',
    ];
    for (const label of inputLabels) expect(field(label).disabled, label).toBe(true);
    for (const label of ['Cancel', 'Apply new version', 'Keep my draft']) {
      const button = [...view.contentEl.querySelectorAll('button')].find(
        (el) => el.textContent === label,
      );
      expect(button?.disabled).toBe(label !== 'Cancel');
    }

    draft.phase = 'editing';
    view.render();
    for (const label of inputLabels) expect(field(label).disabled, label).toBe(false);
    expect(view.contentEl.querySelector('.cc-answer-trigger')).toBeTruthy();
  });
  it('shows generation and approval actions only in the editor', () => {
    const { view, click } = setup();
    const buttons = () =>
      Array.from(view.contentEl.querySelectorAll('button')).map((b) => b.textContent);
    expect(buttons()).toContain('Regenerate');
    expect(buttons()).toContain('Add to Anki');
    click('Preview cards');
    expect(buttons()).not.toContain('Regenerate');
    expect(buttons()).not.toContain('Add to Anki');
    expect(view.contentEl.querySelector('.cc-footer')!.childElementCount).toBe(0);
    click('Edit draft');
    expect(buttons()).toContain('Regenerate');
    expect(buttons()).toContain('Add to Anki');
  });
  it('previews both directions without exposing the expression on the recall front', () => {
    const { view, click } = setup();
    click('Preview cards');
    click('Recall');
    expect(
      view.contentEl.querySelector('[data-cc-direction="recall"]')!.getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      view.contentEl
        .querySelector('[data-cc-direction="recognition"]')!
        .getAttribute('aria-pressed'),
    ).toBe('false');
    expect(view.contentEl.querySelector('.cc-preview-toolbar')!.textContent).not.toContain(
      'Flip card',
    );
    expect(view.contentEl.querySelector('.cc-preview-card-header')!.textContent).toContain(
      'Flip card',
    );
    const frame = () => view.contentEl.querySelector('iframe')!;
    expect(frame().srcdoc).toContain('Show definition');
    expect(frame().srcdoc).toContain('cc-gap');
    expect(frame().srcdoc).not.toContain('brush off');
    expect(frame().srcdoc).not.toContain('brushed off');
    click('Flip card');
    expect(view.contentEl.querySelector('.cc-preview-side')!.textContent).toBe('Answer');
    expect(frame().srcdoc).toContain('brushed off');
    expect(frame().getAttribute('sandbox')).toBe('allow-same-origin');
  });
  it('refuses a pending replacement after its source context is edited', () => {
    const { view, draft, click } = setup();
    const original = draft.meaning;
    draft.pendingContent = { ...draft, meaning: 'Meaning from the previous source.' };
    draft.pendingSource = { context: draft.context, answer: draft.answer };
    view.render();
    click('Change answer: brushed off');
    const context = document.querySelector<HTMLTextAreaElement>('.cc-answer-text')!;
    context.value += ' A new sentence changes the passage.';
    context.setSelectionRange(draft.answerStart, draft.answerStart + draft.answer.length);
    click('Set answer');
    click('Apply new version');
    expect(draft.meaning).toBe(original);
    expect(draft.pendingContent).toBeUndefined();
    expect(draft.error).toContain('source changed');
  });
  it('makes regeneration a deliberate choice and preserves the source answer', () => {
    const { view, draft, click } = setup();
    draft.pendingContent = {
      status: 'ready',
      expression: 'new lemma',
      partOfSpeech: 'noun',
      americanIpa: '/tɜɹm/',
      meaning: 'new meaning',
      explanation: 'new explanation',
      examples: ['First.', 'Second.', 'Third.', 'Fourth.', 'Fifth.'],
      notes: [],
      question: '',
    } satisfies Content;
    view.render();
    expect(view.contentEl.textContent).toContain('Your current edits are intact');
    click('Apply new version');
    expect(draft.expression).toBe('new lemma');
    expect(draft.answer).toBe('brushed off');
    expect(draft.pendingContent).toBeUndefined();
  });
  it('requires an explicit different-sense choice when duplicates are reported', () => {
    const { view, draft } = setup();
    draft.duplicates = [42];
    view.render();
    const approve = () =>
      Array.from(view.contentEl.querySelectorAll('button')).find(
        (e) => e.textContent === 'Add to Anki',
      )!;
    expect(approve().disabled).toBe(true);
    const checkbox = view.contentEl.querySelector('input[type=checkbox]') as HTMLInputElement;
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    expect(approve().disabled).toBe(false);
    expect(draft.allowDuplicate).toBe(true);
  });
  it('makes exported notes read-only', () => {
    const { view, draft } = setup();
    draft.phase = 'saved';
    draft.noteId = 42;
    view.render();
    expect(view.contentEl.textContent).toContain('Two cards added to Anki.');
    expect(
      Array.from(
        view.contentEl.querySelectorAll('.cc-panel-body input,.cc-panel-body textarea'),
      ).every((e) => (e as HTMLInputElement).disabled),
    ).toBe(true);
    expect(view.contentEl.querySelector('.cc-footer button')).toBeNull();
  });
});
