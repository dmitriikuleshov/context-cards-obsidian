import { expect, test } from '@playwright/test';

for (const { width, height } of [
  { width: 360, height: 1000 },
  { width: 700, height: 1000 },
  { width: 360, height: 560 },
]) {
  for (const obsidianHost of [false, true]) {
    test(`vocabulary footer stays at the bottom through example edits (${width}x${height}, host=${obsidianHost})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/');
      if (obsidianHost)
        await page.addStyleTag({ content: '.cc-panel { height: 100%; overflow-y: auto; }' });
      await page.evaluate(() => {
        const { host, draft, view } = (window as any).contextCardsPreview;
        Object.assign(host.settings.fields, {
          grammar: false,
          ipa: 'off',
          meaningSentences: 0,
          generalMeaningSentences: 0,
          explanationSentences: 0,
          context: false,
          wordFormation: false,
        });
        draft.exampleGroups = Array.from({ length: 5 }, (_, i) => ({
          meaning: `Usage ${i + 1}`,
          examples: ['First example sentence. '.repeat(5), 'Second example sentence. '.repeat(5)],
        }));
        draft.examples = draft.exampleGroups.flatMap((g: any) => g.examples);
        view.render();
      });
      const footer = page.locator('.cc-footer');
      const atBottom = async () => {
        const box = (await footer.boundingBox())!;
        expect(Math.abs(box.y + box.height - height)).toBeLessThanOrEqual(0.5);
        await expect(
          footer.getByRole('button', { name: 'Add to Anki', exact: true }),
        ).toBeInViewport();
      };
      await atBottom();
      const section = page.locator('.cc-examples');
      await page.evaluate(() => {
        const panel = (window as any).contextCardsPreview.view.contentEl;
        panel.scrollTop = panel.scrollHeight;
      });
      await atBottom();
      await section.getByRole('button', { name: 'Add usage', exact: true }).click();
      await atBottom();
      await expect(section.getByLabel('Meaning / usage 6', { exact: true })).toBeFocused();
      for (let i = 0; i < 6; i++) {
        await section.getByRole('button', { name: 'Delete usage 1', exact: true }).click();
        await atBottom();
      }
      await atBottom();
      for (let i = 0; i < 6; i++)
        await section.getByRole('button', { name: 'Undo', exact: true }).click();
      await atBottom();
      await page.screenshot({
        path: `.test-artifacts/examples-footer-${width}-${height}-${obsidianHost}.png`,
      });
    });
  }
}

test('the full editor scrolls inside the vocabulary panel without leaving a gap below its footer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 736, height: 980 });
  await page.goto('/');
  await page.evaluate(() => {
    const { draft, view } = (window as any).contextCardsPreview;
    draft.exampleGroups = Array.from({ length: 5 }, (_, i) => ({
      meaning: `Usage ${i + 1}`,
      examples: [
        'A sufficiently long example sentence. '.repeat(5),
        'Another example. '.repeat(10),
      ],
    }));
    draft.examples = draft.exampleGroups.flatMap((g: any) => g.examples);
    view.render();
  });
  const section = page.locator('.cc-examples');
  await section.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  const pinned = async () => {
    const box = (await page.locator('.cc-footer').boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(980, 0);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  };
  await pinned();
  await section.getByRole('button', { name: 'Add usage', exact: true }).click();
  await pinned();
});

test('Examples has a static heading and shows the editor immediately', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 1200 });
  await page.goto('/');
  await page.evaluate(() => {
    const { host, view } = (window as any).contextCardsPreview;
    Object.assign(host.settings.fields, {
      grammar: false,
      ipa: 'off',
      meaningSentences: 0,
      generalMeaningSentences: 0,
      explanationSentences: 0,
      context: false,
      wordFormation: false,
    });
    view.render();
  });
  const section = page.locator('.cc-examples');
  const position = (await section.boundingBox())!.y;
  const heading = section.getByRole('heading', { name: 'Examples', exact: true });
  const addUsage = section.getByRole('button', { name: 'Add usage', exact: true });
  await expect(heading).toBeVisible();
  await expect(section.locator('summary')).toHaveCount(0);
  await expect(addUsage).toBeVisible();
  await heading.click();
  await expect(addUsage).toBeVisible();
  expect((await section.boundingBox())!.y).toBeCloseTo(position, 0);
  await expect(section.getByRole('button', { name: 'Clear examples', exact: true })).toHaveCount(0);
  await section.getByRole('button', { name: 'Delete usage 1', exact: true }).click();
  await expect(section.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await expect(heading).toBeVisible();
});
