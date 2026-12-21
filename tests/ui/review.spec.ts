import { test, expect } from '@playwright/test';

test('post-export actions remain clickable, signal an Anki request and route back to the source', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.goto('/');
  await page.evaluate(() => {
    const p = (window as any).contextCardsPreview;
    p.calls = { anki: [], source: [] };
    p.host.openAnki = async (ids: number[]) => {
      p.calls.anki.push(ids);
      await new Promise<void>((resolve) => {
        p.finishOpen = resolve;
      });
    };
    p.host.openSource = (d: any) => p.calls.source.push(d.id);
    p.draft.phase = 'saved';
    p.draft.noteId = 1234;
    p.view.render();
  });
  const success = page.locator('.cc-success');
  await expect(success.getByRole('button', { name: 'Open in Anki', exact: true })).toBeEnabled();
  await success.getByRole('button', { name: 'Open in Anki', exact: true }).click();
  await expect(success.getByRole('button', { name: 'Opening…', exact: true })).toBeDisabled();
  expect(await page.evaluate(() => (window as any).contextCardsPreview.calls.anki)).toEqual([
    [1234],
  ]);
  await page.evaluate(() => (window as any).contextCardsPreview.finishOpen());
  await expect(success.getByRole('button', { name: 'Open in Anki', exact: true })).toBeEnabled();
  await success.getByRole('button', { name: 'Continue reading', exact: true }).click();
  expect(
    await page.evaluate(() => {
      const p = (window as any).contextCardsPreview;
      return p.calls.source;
    }),
  ).toHaveLength(1);
  await expect(page.getByLabel('Word or expression', { exact: true })).toBeDisabled();
  await page.screenshot({ path: '.test-artifacts/post-export-actions.png' });
});
test('draft fields and context editing actions fit a narrow sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 850 });
  await page.goto('/');
  await page.locator('[data-cc-section=examples] > summary .cc-examples-title').click();
  for (const name of [
    'Grammar',
    'American IPA',
    'Usage example 1',
    'Usage example 5',
    'Usage notes',
  ])
    await expect(page.getByLabel(name, { exact: true })).toBeVisible();
  const deck = page.getByRole('button', { name: 'Deck', exact: true });
  await expect(deck).toBeVisible();
  await page.locator('.cc-technical > summary').click();
  await deck.click();
  await page.getByRole('searchbox', { name: 'Search decks' }).fill('English::Books::Shared');
  await page.getByRole('button', { name: /Use as a new deck/ }).click();
  await page.getByLabel('Tags', { exact: true }).fill('reading');
  await page.evaluate(() => (window as any).contextCardsPreview.view.render());
  await expect(deck).toContainText('English › Books › Shared');
  await expect(page.getByLabel('Tags', { exact: true })).toHaveValue('reading');
  await page.getByRole('button', { name: 'Change answer: brushed off', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Choose the answer' });
  const context = dialog.getByRole('textbox', { name: 'Context from your book' });
  await context.evaluate((node) => {
    const text = node as HTMLTextAreaElement;
    const start = text.value.indexOf('warning');
    text.focus();
    text.setSelectionRange(start, start + 7);
  });
  await dialog.getByRole('button', { name: 'Set answer' }).click();
  const highlight = page.getByRole('button', { name: 'Change answer: warning', exact: true });
  await expect(highlight).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: '.test-artifacts/compact-narrow.png', fullPage: true });
  await highlight.click();
  await context.fill(
    'Mara brushed off the warning. ' + 'A long passage from the book. '.repeat(100),
  );
  expect((await context.boundingBox())!.height).toBeLessThanOrEqual(241);
});

test('tags become removable chips and overflow on one line in the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/');
  await page.locator('body').evaluate((body) => body.classList.add('theme-dark'));
  await page.locator('.cc-technical > summary').click();
  const tags = page.getByRole('textbox', { name: 'Tags', exact: true });
  const row = page.locator('.cc-tag-row');
  await tags.fill('literature');
  await tags.press('Space');
  await tags.fill('books::horror');
  await tags.press('Enter');
  await tags.fill('Literature');
  await tags.press('Space');
  await expect(tags).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Remove literature', exact: true })).toHaveCount(1);
  const remove = page.getByRole('button', { name: 'Remove books::horror', exact: true });
  await remove.hover();
  await expect(remove).toHaveCSS('background-color', 'rgb(75, 81, 72)');
  await expect(remove).toHaveCSS('width', '24px');
  await expect(remove).toHaveCSS('height', '24px');
  await remove.click();
  await expect(remove).toHaveCount(0);
  await expect(tags).toBeFocused();
  await tags.fill('fiction archive revision draft-vocabulary ');
  expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth && el.scrollLeft > 0)).toBe(
    true,
  );
  const levels = await row
    .locator('.cc-tag-chip')
    .evaluateAll((chips) => new Set(chips.map((chip) => chip.getBoundingClientRect().top)).size);
  expect(levels).toBe(1);
  await tags.fill('last-tag');
  await page.getByRole('button', { name: 'Add to Anki', exact: true }).click();
  await expect(page.getByText('Two cards added to Anki.')).toBeVisible();
  expect(await page.evaluate(() => (window as any).contextCardsPreview.draft.tags)).toBe(
    'context-cards literature fiction archive revision draft-vocabulary last-tag',
  );
});
test('answer picker blocks only the sidebar and preserves the original context on cancel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.goto('/');
  await page.locator('.book p').evaluate((book) => book.setAttribute('contenteditable', 'true'));
  const highlight = page.getByRole('button', { name: 'Change answer: brushed off', exact: true });
  await highlight.click();
  const dialog = page.getByRole('dialog', { name: 'Choose the answer' });
  const panel = (await page.locator('#panel').boundingBox())!;
  const shade = (await page.locator('.cc-sidebar-overlay').boundingBox())!;
  const bounds = (await dialog.boundingBox())!;
  expect(shade.x).toBeGreaterThanOrEqual(panel.x);
  expect(shade.x + shade.width).toBeLessThanOrEqual(panel.x + panel.width);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(shade.x + shade.width / 2, 0);
  expect(bounds.y + bounds.height / 2).toBeCloseTo(shade.y + shade.height / 2, 0);
  await expect(page.locator('.cc-panel')).toHaveAttribute('inert', '');
  const context = dialog.getByRole('textbox');
  expect(
    await context.evaluate((input: HTMLTextAreaElement) =>
      input.value.slice(input.selectionStart, input.selectionEnd),
    ),
  ).toBe('brushed off');
  await context.press('ArrowRight');
  await expect(dialog.getByRole('button', { name: 'Set answer' })).toBeDisabled();
  await context.fill('An unsaved context edit.');
  const book = page.locator('.book p');
  await book.click();
  await expect(book).toBeFocused();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(highlight).toBeFocused();
  await expect(page.locator('.cc-context-passage')).not.toContainText('An unsaved context edit.');
});
for (const width of [320, 1000]) {
  test(`confirm, cancel and undo clearing an edited vocabulary draft (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    if (width === 1000) {
      await page.locator('.book').evaluate((book) => {
        const search = document.createElement('input');
        search.setAttribute('aria-label', 'Find in note');
        book.prepend(search);
      });
    }
    const clear = page.getByRole('button', { name: 'Clear drafts…', exact: true });
    const field = page.getByLabel('Meaning in this context', { exact: true });
    await field.fill('My own meaning');
    const picker = page.locator('.cc-draft-switcher .cc-draft-current');
    const pickerBefore = await picker.boundingBox();
    await clear.click();
    const confirm = page.getByRole('dialog', { name: 'Clear this vocabulary draft?' });
    await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();
    expect(await picker.boundingBox()).toEqual(pickerBefore);
    const panel = (await page.locator('#panel').boundingBox())!;
    const shade = (await page.locator('.cc-sidebar-overlay').boundingBox())!;
    const bounds = (await confirm.boundingBox())!;
    expect(shade.x).toBeGreaterThanOrEqual(panel.x);
    expect(shade.x + shade.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(shade.y).toBe(panel.y);
    expect(shade.height).toBe(panel.height);
    expect(bounds.x + bounds.width / 2).toBeCloseTo(shade.x + shade.width / 2, 0);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(shade.y + shade.height / 2, 0);
    await expect(page.locator('.cc-panel')).toHaveAttribute('inert', '');
    await page.screenshot({ path: `.test-artifacts/clear-confirm-${width}.png` });
    await page.keyboard.press('Tab');
    await expect(confirm.getByRole('button', { name: 'Clear draft', exact: true })).toBeFocused();
    // Click through the dimmed backdrop at the selector's actual position.
    await page.mouse.click(pickerBefore!.x + 10, pickerBefore!.y + 10);
    await expect(confirm).toBeVisible();
    await expect(picker.locator('.cc-select-chevron')).toHaveCount(0);
    if (width === 1000) {
      const outside = page.getByRole('textbox', { name: 'Find in note' });
      await outside.click();
      await page.keyboard.type('warning');
      await expect(outside).toHaveValue('warning');
      await expect(confirm).toBeVisible();
      await confirm.getByRole('button', { name: 'Cancel' }).focus();
    }
    await expect(confirm).toContainText('Cards in Anki will stay.');
    await page.keyboard.press('Escape');
    await expect(clear).toBeFocused();
    await expect(page.locator('.cc-panel')).not.toHaveAttribute('inert', '');
    await clear.click();
    await confirm.getByRole('button', { name: 'Cancel' }).click();
    await expect(field).toHaveValue('My own meaning');
    await clear.click();
    await confirm.getByRole('button', { name: 'Clear draft', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Keep the words worth keeping.' }),
    ).toBeVisible();
    await expect(page.getByText('1 draft cleared')).toBeVisible();
    const undo = page.getByRole('button', { name: 'Undo', exact: true });
    await expect(undo).toBeFocused();
    await page.screenshot({ path: `.test-artifacts/clear-empty-${width}.png` });
    await undo.click();
    await expect(field).toHaveValue('My own meaning');
    await expect(clear).toBeFocused();
    await expect(undo).toHaveCount(0);
    await page.screenshot({ path: `.test-artifacts/clear-restored-${width}.png` });
    expect(await page.locator('.cc-panel').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  });
}

test('clearing during generation warns before stopping work and preserves the preview on cancel', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/');
  await page.addStyleTag({
    content:
      ':root{--background-primary:transparent;--background-primary-alt:transparent;--background-secondary:#151515;--background-modifier-border:#383838;--text-normal:#ccc;--text-muted:#999}#panel{background:#1f1f1f}input,textarea,button{background:#282828;border-color:#383838}',
  });
  await page.evaluate(() => {
    document.body.classList.add('theme-dark');
    const { host, draft, view } = (window as any).contextCardsPreview;
    host.drafts.unshift({ ...structuredClone(draft), id: 'busy', phase: 'generating' });
    view.render();
  });
  await page.getByRole('tab', { name: 'Preview cards' }).click();
  await page.getByRole('button', { name: 'Clear drafts…' }).click();
  const prompt = page.getByRole('dialog', { name: 'Clear all 2 vocabulary drafts?' });
  await expect(prompt).toContainText('Generation will stop.');
  await expect(prompt).toHaveCSS('background-color', 'rgb(38, 38, 38)');
  await expect(prompt.getByRole('button', { name: 'Clear 2 drafts' })).toBeEnabled();
  await page.screenshot({ path: '.test-artifacts/clear-preview-dark.png' });
  await page.evaluate(() => (window as any).contextCardsPreview.view.render());
  await expect(prompt).toBeVisible();
  await prompt.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Clear drafts…' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Preview cards' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('.cc-draft-option')).toHaveCount(2);
});
test('clear drafts stays disabled while another draft is being sent to Anki', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 850 });
  await page.goto('/');
  await page.evaluate(() => {
    const { host, draft, view } = (window as any).contextCardsPreview;
    host.drafts.unshift({ ...structuredClone(draft), id: 'export-in-progress', phase: 'sending' });
    view.render();
  });
  const clear = page.getByRole('button', { name: 'Clear drafts…', exact: true });
  await expect(clear).toBeDisabled();
  await expect(clear).toHaveAttribute('title', /Wait for the Anki export/);
  await page.evaluate(() => {
    const { host, view } = (window as any).contextCardsPreview;
    host.drafts[0].phase = 'saved';
    host.drafts[0].noteId = 42;
    view.render();
  });
  await expect(clear).toBeEnabled();
  await clear.click();
  await page.getByRole('button', { name: 'Clear 2 drafts' }).click();
  await expect(page.getByText('2 drafts cleared')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Keep the words worth keeping.' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.cc-draft-option')).toHaveCount(2);
  await expect(page.getByLabel('Word or expression', { exact: true })).toBeEnabled();
});
test('review, edit and both expandable hints work in a real browser', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByLabel('Word or expression', { exact: true })).toHaveValue('brush off');
  const passage = page.locator('.cc-context-passage');
  await expect(passage).toContainText('the first warning.');
  await expect(
    passage.getByRole('button', { name: 'Change answer: brushed off', exact: true }),
  ).toBeVisible();
  await page.getByLabel('Explanation', { exact: true }).fill('Mara dismissed the warning.');
  await page.getByRole('tab', { name: 'Preview cards', exact: true }).click();
  const card = page.frameLocator('iframe');
  await expect(card.getByText('Mara', { exact: false })).toBeHidden();
  await card.getByText('Show context', { exact: true }).click();
  await expect(card.locator('mark')).toHaveText('brushed off');
  await expect(card.locator('.cc-details')).toContainText('Mara brushed off the first warning.');
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await expect(card.locator('.cc-gap')).toHaveCount(1);
  await expect(
    card.getByText('to dismiss something without considering it seriously', { exact: true }),
  ).toBeHidden();
  await card.getByText('Show definition', { exact: true }).click();
  await expect(
    card.getByText('to dismiss something without considering it seriously', { exact: true }),
  ).toBeVisible();
  await card.getByRole('textbox', { name: 'Your answer', exact: true }).fill('brushed off');
  await page.getByRole('button', { name: 'Flip card', exact: true }).click();
  await expect(card.locator('.cc-expression')).toHaveText('brushed off');
  await expect(card.getByText('Mara dismissed the warning.', { exact: true })).toBeHidden();
  await card.getByText('Word details', { exact: true }).click();
  await expect(card.getByText('Mara dismissed the warning.', { exact: true })).toBeVisible();
  await page.screenshot({ path: '.test-artifacts/recall-preview.png', fullPage: true });
  await page.getByRole('tab', { name: 'Edit draft', exact: true }).click();
  await page.screenshot({ path: '.test-artifacts/edit-draft.png', fullPage: true });
  await page.getByRole('button', { name: 'Add to Anki', exact: true }).click();
  await expect(page.getByText('Two cards added to Anki.', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('regeneration preserves edits until accepted, including in a narrow sidebar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Explanation', { exact: true }).fill('My own explanation.');
  await page.getByRole('button', { name: 'Regenerate', exact: true }).click();
  await expect(page.getByLabel('Explanation', { exact: true })).toHaveValue('My own explanation.');
  await expect(page.getByRole('button', { name: 'Add to Anki', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Keep my draft', exact: true }).click();
  await expect(page.getByLabel('Explanation', { exact: true })).toHaveValue('My own explanation.');
  await expect(page.getByRole('button', { name: 'Add to Anki', exact: true })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('grouped examples stay editable and appear on the card back', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 850 });
  await page.goto('/');
  await page.evaluate(() => {
    const { draft, view } = (window as any).contextCardsPreview;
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
  });
  await page.locator('[data-cc-section=examples] > summary .cc-examples-title').click();
  await page.getByLabel('Meaning / usage 2', { exact: true }).fill('Remove dust or dirt');
  await page.getByLabel('Usage 2, example 1', { exact: true }).fill('She brushed off the dirt.');
  await expect(page.getByLabel('Meaning / usage 2', { exact: true })).toHaveValue(
    'Remove dust or dirt',
  );
  await page.screenshot({ path: '.test-artifacts/grouped-examples.png', fullPage: true });
  await page.getByRole('tab', { name: 'Preview cards', exact: true }).click();
  await page.getByRole('button', { name: 'Flip card', exact: true }).click();
  const card = page.frameLocator('iframe');
  await card.getByText('Usage examples', { exact: true }).click();
  await expect(card.getByText('Remove dust or dirt', { exact: true })).toBeVisible();
  await expect(card.getByText('She brushed off the dirt.', { exact: true })).toBeVisible();
});

for (const width of [320, 440]) {
  test(`usage headings wrap completely and resize with the panel (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const labels = [
      'Electrical energy or force used to operate machinery, lighting, and other equipment in homes and workplaces',
      'Authority, control, or influence over people or situations, especially within a government or organisation',
    ];
    await page.evaluate((meaningLabels) => {
      const { draft, view } = (window as any).contextCardsPreview;
      draft.exampleGroups = meaningLabels.map((meaning: string) => ({
        meaning,
        examples: ['First example.', 'Second example.'],
      }));
      draft.examples = draft.exampleGroups.flatMap((g: any) => g.examples);
      view.render();
    }, labels);
    await page.locator('[data-cc-section=examples] > summary .cc-examples-title').click();
    const first = page.getByLabel('Meaning / usage 1', { exact: true });
    const second = page.getByLabel('Meaning / usage 2', { exact: true });
    const fullyShown = async () => {
      for (const field of [first, second]) {
        await expect(field).toBeVisible();
        expect(await field.evaluate((el) => el.tagName)).toBe('TEXTAREA');
        expect(
          await field.evaluate(
            (el) => el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1,
          ),
        ).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    };
    await expect(first).toHaveValue(labels[0]!);
    await expect(second).toHaveValue(labels[1]!);
    await fullyShown();
    const narrowHeight = (await first.boundingBox())!.height;
    await page
      .locator('[data-cc-section=examples]')
      .evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await page.screenshot({ path: `.test-artifacts/usage-meaning-${width}.png` });
    await page.setViewportSize({ width: 700, height: 900 });
    await fullyShown();
    expect((await first.boundingBox())!.height).toBeLessThan(narrowHeight);
    const edited = labels[0] + '\n' + 'Averylongunbrokentext'.repeat(10);
    await first.fill(edited);
    await fullyShown();
    await page.evaluate(() => (window as any).contextCardsPreview.view.render());
    await expect(first).toHaveValue(edited);
    await fullyShown();
    await first.fill('Energy');
    await fullyShown();
    expect((await first.boundingBox())!.height).toBeLessThan(narrowHeight);
    await first.fill(labels[0]!);
    await page.getByRole('tab', { name: 'Preview cards', exact: true }).click();
    await page.getByRole('button', { name: 'Flip card', exact: true }).click();
    const card = page.frameLocator('iframe');
    await card.getByText('Usage examples', { exact: true }).click();
    await expect(card.getByText(labels[0]!, { exact: true })).toBeVisible();
    await page.getByRole('tab', { name: 'Edit draft', exact: true }).click();
    await page.evaluate(() => {
      const { draft, view } = (window as any).contextCardsPreview;
      draft.phase = 'saved';
      draft.noteId = 99;
      view.render();
    });
    await expect(first).toBeDisabled();
    await fullyShown();
  });
}

test('disabled fields disappear from editor and preview while recall keeps its gap', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => {
    const { host, view } = (window as any).contextCardsPreview;
    host.settings.fields = {
      ...host.settings.fields,
      grammar: false,
      ipa: 'off',
      meaningSentences: 0,
      generalMeaningSentences: 0,
      wordFormation: false,
      context: false,
      explanationSentences: 0,
      examples: false,
    };
    view.render();
  });
  for (const name of [
    'Grammar',
    'American IPA',
    'Meaning in this context',
    'General meaning',
    'Word formation',
    'Context from your book',
    'Explanation',
    'Usage example 1',
  ])
    await expect(page.getByLabel(name, { exact: true })).toBeHidden();
  await expect(page.getByLabel('Usage notes', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Preview cards', exact: true }).click();
  const card = page.frameLocator('iframe');
  await expect(card.getByText('Show context', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await expect(card.locator('.cc-gap')).toHaveCount(1);
  await expect(card.getByText('Show definition', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Flip card', exact: true }).click();
  await expect(card.getByText('Explanation', { exact: true })).toHaveCount(0);
  await expect(card.getByText('Usage examples', { exact: true })).toHaveCount(0);
  await expect(card.getByText('Book excerpt', { exact: true })).toHaveCount(0);
});

for (const width of [390, 740]) {
  test(`explanation and usage notes are directly editable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 });
    await page.goto('/');
    const explanation = page.getByRole('textbox', { name: 'Explanation', exact: true });
    const notes = page.getByRole('textbox', { name: 'Usage notes', exact: true });
    const example = page.getByRole('textbox', { name: 'Usage example 1', exact: true });
    await expect(explanation).toBeVisible();
    await expect(notes).toBeVisible();
    await explanation.press('Tab');
    await expect(notes).toBeFocused();
    await notes.fill('brush off a warning\nbrush off a suggestion');
    await page.getByRole('tab', { name: 'Preview cards', exact: true }).click();
    await page.getByRole('tab', { name: 'Edit draft', exact: true }).click();
    await expect(notes).toHaveValue('brush off a warning\nbrush off a suggestion');
    await expect(example).toBeHidden();
    await notes.scrollIntoViewIfNeeded();
    await page
      .locator('#panel')
      .screenshot({ path: `.test-artifacts/draft-teaching-fields-${width}.png` });
    await page.locator('[data-cc-section=examples] > summary .cc-examples-title').click();
    await expect(example).toBeVisible();
    await expect(page.locator('.cc-destination-tools')).toHaveCSS('border-top-width', '0px');
  });
}
