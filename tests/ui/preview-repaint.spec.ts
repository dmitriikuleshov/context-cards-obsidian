import { test, expect } from '@playwright/test';

for (const width of [340, 740]) {
  test(`retrying a failed vocabulary export keeps the editor and footer still (${width}px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto('/');
    await page.evaluate(() => {
      const p = (window as any).contextCardsPreview;
      p.draft.error = 'Cannot connect to 127.0.0.1:8765. Start the local server and try again.';
      p.host.approve = async (d: any) => {
        if (d.phase === 'sending') return;
        d.phase = 'sending';
        p.view.render();
        await new Promise<void>((resolve) => {
          p.finishRetry = resolve;
        });
        d.phase = 'editing';
        p.view.render();
      };
      p.view.render();
    });
    await page.getByText('Technical details', { exact: true }).click();
    const approve = page.locator('.cc-footer-actions > .mod-cta');
    await approve.scrollIntoViewIfNeeded();
    const geometry = () =>
      page.evaluate(() => {
        const bounds = (selector: string) => {
          const r = document.querySelector(selector)!.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height];
        };
        return [
          '.cc-warning',
          '.cc-word',
          '.cc-footer',
          '.cc-footer-actions > .mod-cta',
          '.cc-discard',
        ].map(bounds);
      });
    const initial = await geometry();
    for (let attempt = 0; attempt < 3; attempt++) {
      await approve.click();
      await expect(approve).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Discard draft', exact: true })).toBeDisabled();
      await expect(page.locator('.cc-error-details')).toHaveAttribute('open', '');
      expect(await geometry()).toEqual(initial);
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      expect(await geometry()).toEqual(initial);
      await page.evaluate(() => (window as any).contextCardsPreview.finishRetry());
      await expect(approve).toBeEnabled();
      await expect(page.getByRole('button', { name: 'Discard draft', exact: true })).toBeEnabled();
      expect(await geometry()).toEqual(initial);
    }
    await page.screenshot({ path: `.test-artifacts/anki-retry-stable-${width}.png` });
  });
}

for (const dark of [true, false]) {
  test(`preview changes do not reload the visible frame or expose a blank ${dark ? 'dark' : 'light'} canvas`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 850 });
    await page.goto('/');
    await page.evaluate((dark) => {
      document.body.classList.toggle('theme-dark', dark);
      const probe = { visible: 0, hidden: 0, bad: [] as string[], running: true };
      (window as any).previewPaintProbe = probe;
      const inspect = () => {
        const frame = document.querySelector<HTMLIFrameElement>('.cc-preview-frame');
        if (!frame) return;
        if (getComputedStyle(frame).visibility === 'hidden') {
          probe.hidden++;
          return;
        }
        probe.visible++;
        const doc = frame.contentDocument;
        const background =
          doc?.documentElement &&
          doc.defaultView?.getComputedStyle(doc.documentElement).backgroundColor;
        if (
          !frame.classList.contains('is-ready') ||
          !doc?.querySelector('.cc-card') ||
          background !== (dark ? 'rgb(32, 36, 32)' : 'rgb(250, 249, 246)')
        )
          probe.bad.push(`${frame.className}: ${background}`);
      };
      new MutationObserver(inspect).observe(document.getElementById('panel')!, {
        childList: true,
        subtree: true,
        attributes: true,
      });
      const tick = () => {
        inspect();
        if (probe.running) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, dark);
    await page.getByRole('button', { name: 'Preview cards', exact: true }).click();
    await expect(page.locator('iframe.is-ready')).toBeVisible();
    await page.evaluate(() => {
      const frame = document.querySelector<HTMLIFrameElement>('iframe')!;
      (window as any).originalCardDocument = frame.contentDocument;
      (window as any).originalCardRoot = frame.contentDocument!.querySelector('.cc-card');
    });
    const frame = page.frameLocator('iframe');
    for (let i = 0; i < 3; i++) {
      await page.getByRole('button', { name: 'Flip card', exact: true }).click();
      await expect(page.locator('.cc-preview-side')).toHaveText(
        i % 2 === 0 ? 'Answer' : 'Question',
      );
      expect(
        await page.evaluate(() => {
          const doc = document.querySelector<HTMLIFrameElement>('iframe')!.contentDocument;
          return (
            doc === (window as any).originalCardDocument &&
            doc!.querySelector('.cc-card') === (window as any).originalCardRoot
          );
        }),
      ).toBe(true);
    }
    await page.getByRole('button', { name: 'Recall', exact: true }).click();
    await expect(frame.getByRole('textbox', { name: 'Your answer' })).toBeVisible();
    await expect(frame.locator('.cc-expression')).toHaveCount(0);
    await page.getByRole('button', { name: 'Flip card', exact: true }).click();
    await expect(frame.locator('.cc-expression')).toHaveText('brushed off');
    await page.getByRole('button', { name: 'Flip card', exact: true }).click();
    await expect(frame.locator('.cc-expression')).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          document.querySelector<HTMLIFrameElement>('iframe')!.contentDocument ===
          (window as any).originalCardDocument,
      ),
    ).toBe(true);
    await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-same-origin');
    await expect(frame.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
      'content',
      /default-src 'none'/,
    );
    for (let i = 0; i < 4; i++) {
      await page.getByRole('button', { name: 'Edit draft', exact: true }).click();
      await page.getByRole('button', { name: 'Preview cards', exact: true }).click();
      await expect(page.locator('iframe.is-ready')).toBeVisible();
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
    }
    const probe = await page.evaluate(() => {
      const probe = (window as any).previewPaintProbe;
      probe.running = false;
      return probe;
    });
    expect(probe.visible).toBeGreaterThan(0);
    expect(probe.hidden).toBeGreaterThan(0);
    expect(probe.bad).toEqual([]);
  });
}

test('a keyboard flip swaps sides at the turn and ignores extra clicks during it', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Preview cards', exact: true }).click();
  await expect(page.locator('iframe.is-ready')).toBeVisible();
  const card = page.locator('.cc-preview-card');
  const side = card.locator('.cc-preview-side');
  const flip = card.getByRole('button', { name: 'Flip card', exact: true });
  const width = (await card.boundingBox())!.width;
  await flip.focus();
  await page.keyboard.press('Enter');
  await card.evaluate((element) => {
    const turn = element.getAnimations()[0]!;
    turn.pause();
    turn.currentTime = 120;
    const flip = element.querySelector('button')!;
    flip.click();
    flip.click();
  });
  await expect(side).toHaveText('Question');
  expect((await card.boundingBox())!.width).toBeLessThan(width);
  await card.evaluate((element) => element.getAnimations()[0]!.finish());
  await expect(side).toHaveText('Answer');
  await expect(flip).toBeFocused();
  await expect.poll(() => card.evaluate((element) => element.getAnimations().length)).toBe(0);

  await card.evaluate((element) => {
    element.querySelector('button')!.click();
    element.getAnimations()[0]!.pause();
  });
  await page.getByRole('button', { name: 'Recall', exact: true }).click();
  await expect(side).toHaveText('Question');
  await expect(
    page.frameLocator('iframe').getByRole('textbox', { name: 'Your answer' }),
  ).toBeVisible();
  expect(await card.evaluate((element) => element.getAnimations().length)).toBe(0);
});

test('a preview flip switches sides immediately with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Preview cards', exact: true }).click();
  await expect(page.locator('iframe.is-ready')).toBeVisible();
  const result = await page.locator('.cc-preview-card').evaluate((card) => {
    card.querySelector('button')!.click();
    return {
      side: card.querySelector('.cc-preview-side')!.textContent,
      animations: card.getAnimations().length,
    };
  });
  expect(result).toEqual({ side: 'Answer', animations: 0 });
});
