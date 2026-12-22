import { expect, test } from '@playwright/test';

for (const width of [340, 900]) {
  test(`dark sidebar keeps its palette across host themes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/');
    await page.addStyleTag({
      content: `
        body {
          --background-primary: #262626;
          --background-secondary: #303030;
          --background-modifier-border: #525252;
          --interactive-normal: #383838;
          --text-normal: #f0f0f0;
          --font-interface: monospace;
        }
        body.custom-theme {
          --background-primary: #20243f;
          --background-secondary: #35446a;
          --background-modifier-border: #546da7;
          --interactive-normal: #1e3863;
          --text-normal: #ddecff;
          --font-interface: Georgia, serif;
        }
        .book { background: var(--background-primary); }
        button { background: var(--interactive-normal); }
      `,
    });
    const panel = page.locator('.cc-panel');
    const word = page.getByLabel('Word or expression', { exact: true });
    const meaning = page.getByLabel('Meaning in this context', { exact: true });
    const footer = panel.locator('.cc-footer');
    const regenerate = footer.getByRole('button', { name: 'Regenerate', exact: true });
    const add = footer.getByRole('button', { name: 'Add to Anki', exact: true });
    const deck = footer.getByRole('button', { name: 'Deck', exact: true });
    const outside = page.locator('.book');
    await page.evaluate(() => document.body.classList.add('theme-dark'));
    for (const custom of [false, true]) {
      await page.evaluate((custom) => document.body.classList.toggle('custom-theme', custom), custom);
      await expect(panel).toHaveCSS('background-color', 'rgb(31, 31, 31)');
      await expect(word).toHaveCSS('background-color', 'rgb(40, 40, 40)');
      await expect(word).toHaveCSS('color', 'rgb(198, 198, 198)');
      await expect(word).toHaveCSS('font-family', 'Inter, "Segoe UI", sans-serif');
      await expect(meaning).toHaveCSS('background-color', 'rgb(27, 27, 27)');
      await expect(meaning).toHaveCSS('border-top-color', 'rgb(52, 52, 52)');
      await expect(footer).toHaveCSS('background-color', 'rgb(21, 21, 21)');
      await expect(deck).toHaveCSS('background-color', 'rgb(21, 21, 21)');
      await expect(regenerate).toHaveCSS('background-color', 'rgb(43, 43, 43)');
      await expect(add).toHaveCSS('background-color', 'rgb(101, 123, 80)');
      if (width === 900)
        await expect(outside).toHaveCSS(
          'background-color',
          custom ? 'rgb(32, 36, 63)' : 'rgb(38, 38, 38)',
        );
    }
    await page.screenshot({ path: `.test-artifacts/dark-theme-sidebar-${width}.png` });
    await page.evaluate(() => document.body.classList.remove('theme-dark'));
    await expect(meaning).toHaveCSS('background-color', 'rgb(32, 36, 63)');
    await expect(meaning).toHaveCSS('font-family', 'Georgia, serif');
    await expect(footer).toHaveCSS('background-color', 'rgb(53, 68, 106)');
  });
}

test('writing and its detached dropdown share the dark palette', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?writing=1');
  await page.addStyleTag({
    content: 'body.theme-dark { --background-primary: #20243f; --text-normal: #ddecff; }',
  });
  await page.evaluate(() => document.body.classList.add('theme-dark'));
  await expect(page.locator('.cc-panel')).toHaveCSS('background-color', 'rgb(31, 31, 31)');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('[data-writing-section=edit-details] > summary').click();
  await page.getByLabel('Finding category', { exact: true }).click();
  const menu = page.getByRole('menu');
  await expect(menu).toHaveCSS('background-color', 'rgb(27, 27, 27)');
  await expect(menu.getByText('grammar', { exact: true })).toHaveCSS('color', 'rgb(198, 198, 198)');
});
