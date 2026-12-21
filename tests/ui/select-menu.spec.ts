import { test, expect } from '@playwright/test';

for (const mode of ['vocabulary', 'writing']) {
  test(`the ${mode} draft chooser expands in place and switches drafts from the keyboard`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 740, height: 620 });
    await page.goto(mode === 'writing' ? '/?writing=1' : '/');
    const picker = page.locator('.cc-draft-trigger');
    await expect(picker).toHaveCount(0);
    await expect(page.locator('.cc-draft-current')).toBeVisible();
    await page.evaluate((mode) => {
      if (mode === 'writing') {
        const { session, host, view } = (window as any).writingPreview;
        const second = structuredClone(session);
        second.id = 'second';
        second.capture.book = 'Second writing draft';
        session.capture.selected += ' More selected writing. '.repeat(60);
        host.writing.sessions.push(second);
        view.render();
      } else {
        const { draft, host, view } = (window as any).contextCardsPreview;
        host.drafts.push({ ...structuredClone(draft), id: 'second', expression: 'survival' });
        view.render();
      }
    }, mode);
    const list = page.getByRole('group', { name: 'Drafts', exact: true });
    const label = await picker.textContent();
    const following = page.locator(mode === 'writing' ? '.cc-writing-content' : '.cc-tabs');
    const closedPosition = (await following.boundingBox())!.y;
    for (let i = 0; i < 3; i++) {
      await picker.click();
      await expect(list).toBeVisible();
      await expect(picker).toHaveAttribute('aria-expanded', 'true');
      const listBounds = (await list.boundingBox())!;
      const pickerBounds = (await picker.boundingBox())!;
      const clearBounds = (await page.locator('.cc-clear-drafts').boundingBox())!;
      expect(listBounds.x).toBe(pickerBounds.x);
      expect(listBounds.x + listBounds.width).toBeCloseTo(clearBounds.x + clearBounds.width);
      expect((await following.boundingBox())!.y).toBeGreaterThan(closedPosition);
      await picker.click();
      await expect(list).toBeHidden();
      await expect(picker).toHaveAttribute('aria-expanded', 'false');
      await expect(picker).toBeFocused();
      await expect(picker).toHaveText(label!);
    }
    await picker.press('Enter');
    await expect(list).toBeVisible();
    await page.screenshot({ path: `.test-artifacts/draft-picker-${mode}-open.png` });
    const scroll = page.locator(mode === 'writing' ? '.cc-panel-body' : '.cc-panel');
    const footer = page.locator('.cc-footer');
    const barBefore = (await picker.boundingBox())!.y;
    const footerBefore = await footer.boundingBox();
    await scroll.evaluate((el) => (el.scrollTop = 90));
    expect((await picker.boundingBox())!.y).toBeLessThan(barBefore - 60);
    expect(await footer.boundingBox()).toEqual(footerBefore);
    await scroll.evaluate((el) => (el.scrollTop = 0));
    await page.keyboard.press('Escape');
    await expect(picker).toBeFocused();
    await expect(list).toBeHidden();
    await picker.press('ArrowDown');
    await expect(list.locator('[aria-pressed=true]')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(picker).toContainText(mode === 'writing' ? 'Second writing draft' : 'survival');
    await expect(picker).toBeFocused();
    await expect(list).toBeHidden();
    await picker.click();
    await list.getByRole('button').last().focus();
    await page.keyboard.press('Tab');
    await expect(list).toBeHidden();
    await expect(page.locator('.cc-clear-drafts')).toBeFocused();
    if (mode === 'vocabulary') {
      await picker.click();
      const preview = page.getByRole('tab', { name: 'Preview cards', exact: true });
      await preview.click();
      await expect(preview).toHaveAttribute('aria-selected', 'true');
      await expect(list).toBeHidden();
    }
  });
}

test('clicking another dropdown switches the menu and redraw removes the old gesture listeners', async ({
  page,
}) => {
  await page.goto('/?writing=1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('[data-writing-section=edit-details]>summary').click();
  const category = page.getByLabel('Finding category', { exact: true });
  const format = page.getByLabel('Exercise type', { exact: true });
  await category.click();
  await format.click();
  await expect(page.getByRole('menu')).toHaveCount(1);
  await expect(category).toHaveAttribute('aria-expanded', 'false');
  await expect(format).toHaveAttribute('aria-expanded', 'true');
  await page.evaluate(() => (window as any).writingPreview.view.render());
  await expect(page.getByRole('menu')).toHaveCount(0);
  await format.click();
  await format.click();
  await expect(page.getByRole('menu')).toHaveCount(0);
});
for (const width of [390, 1000]) {
  test(`settings show one control per DropdownComponent, excluding measurement selects (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    await page.addStyleTag({
      content: `
      .cc-settings-fixture{padding:16px}
      .cc-settings-fixture .setting-item{display:flex;align-items:center;gap:12px;margin-bottom:12px;padding:12px;border:1px solid var(--background-modifier-border);border-radius:10px}
      .cc-settings-fixture .setting-item-name{flex:1;min-width:0}
      .cc-settings-fixture .setting-item-control{display:flex;min-width:0;max-width:65%}
      .cc-settings-fixture select.is-measuring{position:absolute;visibility:hidden;pointer-events:none}
    `,
    });
    await page.evaluate(async () => {
      const { view, enhanceSelects } = (window as any).contextCardsPreview;
      await view.onClose();
      const root = document.createElement('section');
      root.className = 'cc-settings-fixture';
      document.querySelector('#panel')!.replaceChildren(root);
      const state = { changes: 0, measureChanges: 0 };
      (window as any).dropdownFixtureState = state;
      for (const [name, choices] of [
        ['Context length', ['Balanced', 'Long']],
        ['IPA', ['American', 'British', 'Off']],
        ['Explanation · sentences', ['2', '3']],
      ] as Array<[string, string[]]>) {
        const row = document.createElement('div');
        row.className = 'setting-item';
        const label = document.createElement('div');
        label.className = 'setting-item-name';
        label.textContent = name;
        const control = document.createElement('div');
        control.className = 'setting-item-control';
        const select = document.createElement('select');
        select.className = 'dropdown';
        for (const choice of choices) select.add(new Option(choice, choice));
        const measure = document.createElement('select');
        measure.className = 'dropdown is-measuring';
        measure.setAttribute('aria-hidden', 'true');
        measure.tabIndex = -1;
        measure.add(new Option(choices[0], choices[0]));
        select.addEventListener('change', () => {
          state.changes++;
          measure.options[0]!.textContent = select.selectedOptions[0]!.textContent;
        });
        measure.addEventListener('change', () => state.measureChanges++);
        control.append(select, measure);
        row.append(label, control);
        root.append(row);
      }
      enhanceSelects(root);
      enhanceSelects(root);
    });
    const rows = page.locator('.cc-settings-fixture .setting-item');
    await expect(rows).toHaveCount(3);
    for (const row of await rows.all()) {
      await expect(row.locator('button.cc-select-button')).toHaveCount(1);
      await expect(row.locator('select.is-measuring')).toHaveCount(1);
      await expect(row.locator('select:visible')).toHaveCount(0);
    }
    const context = page.getByRole('button', { name: 'Context length', exact: true });
    await context.click();
    await expect(page.getByRole('menuitemcheckbox')).toHaveCount(2);
    await page.getByRole('menuitemcheckbox', { name: 'Long', exact: true }).click();
    await expect(context).toHaveText('Long');
    expect(await page.evaluate(() => (window as any).dropdownFixtureState)).toEqual({
      changes: 1,
      measureChanges: 0,
    });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: `.test-artifacts/settings-single-selects-${width}.png` });
  });
}
for (const dark of [false, true]) {
  test(`themed dropdowns fit narrow panes and support the keyboard (${dark ? 'dark' : 'light'})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 340, height: 620 });
    await page.goto('/?writing=1');
    if (dark) {
      await page.addStyleTag({
        content:
          ':root{--background-primary:#1e1e1e;--background-secondary:#252525;--background-primary-alt:#292929;--background-modifier-border:#414141;--text-normal:#ddd;--text-muted:#aaa}#panel{background:var(--background-primary);color:var(--text-normal)}',
      });
    }
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('[data-writing-section=edit-details]>summary').click();
    const category = page.getByLabel('Finding category', { exact: true });
    await category.click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(
      page.getByRole('menuitemcheckbox', { name: 'grammar', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(340);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(620);
    await page.screenshot({ path: `.test-artifacts/dropdown-${dark ? 'dark' : 'light'}.png` });
    await page.keyboard.press('Escape');
    await expect(category).toBeFocused();
    await category.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(category).toHaveText('vocabulary');
    await expect(menu).toHaveCount(0);
    await page.evaluate(() => (window as any).writingPreview.view.render());
    await expect(category).toHaveText('vocabulary');
    await expect(category).toBeFocused();
    await category.click();
    await page.getByRole('heading', { name: 'Edit correction', exact: true }).click();
    await expect(menu).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
test('long writing draft titles fit within the one-line chooser', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 });
  await page.goto('/?writing=1');
  await page.evaluate(() => {
    const p = (window as any).writingPreview;
    const next = structuredClone(p.session);
    next.id = 'second';
    next.capture.book = 'A very long book title with many words '.repeat(7);
    p.host.writing.sessions.push(next);
    p.view.render();
  });
  await page.getByLabel('Writing review', { exact: true }).click();
  const list = page.getByRole('group', { name: 'Drafts', exact: true });
  const options = list.getByRole('button');
  await expect(options).toHaveCount(2);
  const bounds = (await list.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
  await expect(options.last().locator('.cc-draft-title')).toHaveCSS('text-overflow', 'ellipsis');
  await expect(options.last()).toHaveAccessibleName(/A very long book title/);
  await page.screenshot({ path: '.test-artifacts/draft-picker-writing-narrow.png' });
  await options.last().click();
  await expect(page.getByLabel('Writing review', { exact: true })).toContainText(
    'A very long book title',
  );
  await expect(list).toBeHidden();
});
test('the writing deck picker refreshes existing decks and saves new names', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto('/?writing=1');
  await page.evaluate(() => {
    const p = (window as any).writingPreview;
    p.host.refreshDecks = async () => {
      p.host.deckNames.push('English::Books::New book');
    };
  });
  const deck = page.getByRole('button', { name: 'Deck', exact: true });
  const picker = page.getByRole('group', { name: 'Choose an Anki deck', exact: true });
  const search = picker.getByRole('searchbox', { name: 'Search decks' });
  await deck.click();
  await expect(search).toBeFocused();
  await search.fill('New book');
  const option = picker.getByRole('button', { name: 'New book English › Books', exact: true });
  await expect(option).toHaveCount(0);
  await picker.getByRole('button', { name: 'Refresh decks', exact: true }).click();
  await option.click();
  await expect(deck).toBeFocused();
  await expect(deck).toHaveText('English › Books › New book');
  await expect(picker).toBeHidden();
  await deck.click();
  await search.fill('English::A brand new deck');
  await expect(deck).toHaveText('English › Books › New book');
  await search.press('Enter');
  await expect(picker).toBeHidden();
  await expect(deck).toHaveText('English › A brand new deck');
  expect(await page.evaluate(() => (window as any).writingPreview.session.deck)).toBe(
    'English::A brand new deck',
  );
});
