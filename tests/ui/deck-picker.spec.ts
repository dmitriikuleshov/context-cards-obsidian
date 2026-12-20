import { expect, test } from '@playwright/test';

for (const width of [320, 736]) {
  test(`vocabulary deck picker scrolls within the sidebar and keeps its controls visible (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 640 });
    await page.goto('/');
    await page.evaluate(() => {
      const { host, view } = (window as any).contextCardsPreview;
      host.deckNames = [
        'English',
        'English::Books',
        'English::Books::The Last Train',
        ...Array.from({ length: 28 }, (_, index) => `English::Books::Book ${index + 1}`),
        'Grammar',
      ];
      view.render();
    });
    const deck = page.getByRole('button', { name: 'Deck', exact: true });
    await deck.click();
    const menu = page.getByRole('group', { name: 'Choose an Anki deck', exact: true });
    const search = menu.getByRole('searchbox', { name: 'Search decks' });
    const results = menu.getByRole('group', { name: 'Anki decks', exact: true });
    await expect(search).toBeFocused();
    await expect(results.getByRole('button')).toHaveCount(32);
    await expect(menu.getByRole('button', { name: 'The Last Train', exact: true })).toHaveAttribute(
      'aria-current',
      'true',
    );
    const before = (await results.boundingBox())!;
    const searchBefore = await search.boundingBox();
    const deckBefore = await deck.boundingBox();
    expect(before.height).toBeLessThanOrEqual(206);
    const panel = (await page.locator('.cc-panel').boundingBox())!;
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(panel.x);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(bounds.y).toBeGreaterThanOrEqual(panel.y);
    await page.mouse.move(before.x + 15, before.y + 15);
    await page.mouse.wheel(0, -1600);
    await expect.poll(() => results.evaluate((el) => el.scrollTop)).toBe(0);
    expect(await search.boundingBox()).toEqual(searchBefore);
    expect(await deck.boundingBox()).toEqual(deckBefore);
    await page.screenshot({ path: `.test-artifacts/vocabulary-deck-picker-${width}.png` });
    await search.fill('books train');
    await expect(
      results.getByRole('button', { name: 'The Last Train English › Books' }),
    ).toBeVisible();
    await search.press('ArrowDown');
    await expect(
      results.getByRole('button', { name: 'The Last Train English › Books' }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(deck).toBeFocused();
    await deck.click();
    await search.press('ArrowUp');
    await expect(results.getByRole('button', { name: 'Grammar', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(deck).toHaveText('Grammar');
    await expect(menu).toBeHidden();
  });
}

test('refresh keeps the search open and a custom destination is committed explicitly', async ({
  page,
}) => {
  await page.goto('/');
  await page.evaluate(() => {
    const p = (window as any).contextCardsPreview;
    p.host.refreshDecks = async () => {
      await new Promise<void>((resolve) => {
        p.finishDeckRefresh = resolve;
      });
      p.host.deckNames.push('English::Books::New chapter');
    };
  });
  const deck = page.getByRole('button', { name: 'Deck', exact: true });
  await deck.click();
  const search = page.getByRole('searchbox', { name: 'Search decks' });
  await search.fill('New chapter');
  const refresh = page.getByRole('button', { name: 'Refresh decks', exact: true });
  await refresh.click();
  await expect(refresh).toHaveAttribute('aria-busy', 'true');
  await page.evaluate(() => (window as any).contextCardsPreview.finishDeckRefresh());
  await expect(search).toHaveValue('New chapter');
  await expect(
    page.getByRole('button', { name: 'New chapter English › Books', exact: true }),
  ).toBeVisible();
  await expect(deck).toContainText('The Last Train');
  await search.fill('English::Book');
  await expect(deck).toContainText('The Last Train');
  await page.getByRole('button', { name: 'Use as a new deck English › Book', exact: true }).click();
  await expect(deck).toHaveText('English › Book');
  expect(await page.evaluate(() => (window as any).contextCardsPreview.draft.deck)).toBe(
    'English::Book',
  );
  await deck.click();
  await deck.click();
  await expect(search).toBeHidden();
});
