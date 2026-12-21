import { test, expect } from '@playwright/test';

for (const width of [340, 1000]) {
  for (const dark of [false, true]) {
    test(`preview controls stay clear at ${width}px in ${dark ? 'dark' : 'light'} mode`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 850 });
      await page.goto('/');
      if (dark) {
        await page.evaluate(() => {
          document.body.classList.add('theme-dark');
          for (const [key, value] of Object.entries({
            '--background-primary': '#202020',
            '--background-secondary': '#292929',
            '--background-modifier-border': '#414141',
            '--text-normal': '#e5e9df',
            '--text-muted': '#a1aa98',
          }))
            document.documentElement.style.setProperty(key, value);
        });
        await page.addStyleTag({
          content: `
          body.theme-dark, body.theme-dark #panel { background: var(--background-primary); }
          body.theme-dark button, body.theme-dark select, body.theme-dark input {
            background: var(--background-secondary); border-color: var(--background-modifier-border);
          }
        `,
        });
      }
      const views = page.getByRole('tablist', { name: 'Draft view' });
      const edit = views.getByRole('tab', { name: 'Edit draft', exact: true });
      const preview = views.getByRole('tab', { name: 'Preview cards', exact: true });
      const tabPanel = page.getByRole('tabpanel');
      const frameColor = await tabPanel.evaluate((el) => getComputedStyle(el).borderTopColor);
      await expect(edit).toHaveAttribute('aria-selected', 'true');
      await expect(preview).toHaveAttribute('aria-selected', 'false');
      await expect(preview).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(tabPanel).toHaveCSS('border-top-style', 'solid');
      await expect(edit).toHaveCSS('border-top-color', frameColor);
      await expect(preview).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
      const activeBackground = await edit.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(activeBackground).not.toBe('rgba(0, 0, 0, 0)');
      for (const control of [edit, preview]) {
        const bounds = (await control.boundingBox())!;
        expect(bounds.height).toBeGreaterThanOrEqual(40);
        expect(bounds.width).toBeGreaterThan(100);
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
        expect(bounds.y + bounds.height).toBeCloseTo((await tabPanel.boundingBox())!.y);
      }
      expect((await edit.boundingBox())!.width).toBeCloseTo((await preview.boundingBox())!.width);
      await edit.focus();
      await page.keyboard.press('ArrowRight');
      await expect(preview).toHaveAttribute('aria-selected', 'true');
      await expect(edit).toHaveAttribute('aria-selected', 'false');
      await expect(preview).toHaveCSS('background-color', activeBackground);
      await expect(edit).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(preview).toBeFocused();
      await expect(page.getByRole('tabpanel', { name: 'Preview cards' })).toBeVisible();
      await expect(preview).toHaveCSS('border-top-color', frameColor);
      await expect(preview).toHaveCSS('border-left-color', frameColor);
      await expect(preview).toHaveCSS('border-right-color', frameColor);
      await expect(preview).toHaveCSS('border-bottom-width', '0px');
      await expect(edit).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
      expect(await preview.evaluate((el) => getComputedStyle(el, '::after').backgroundColor)).toBe(
        activeBackground,
      );
      await edit.click();
      await expect(edit).toBeFocused();
      await expect(edit).toHaveAttribute('aria-selected', 'true');
      await preview.click();
      const modes = page.getByRole('group', { name: 'Card type' });
      const recognition = modes.getByRole('button', { name: 'Recognition', exact: true });
      const recall = modes.getByRole('button', { name: 'Recall', exact: true });
      const card = page.locator('.cc-preview-card');
      const flip = card.getByRole('button', { name: 'Flip card', exact: true });
      const frame = page.frameLocator('iframe');
      await expect(recognition).toHaveAttribute('aria-pressed', 'true');
      await expect(recall).toHaveAttribute('aria-pressed', 'false');
      await expect(modes.getByRole('button')).toHaveCount(2);
      await expect(flip).toBeVisible();
      await expect(card.locator('.cc-preview-side')).toHaveText('Question');
      expect(await recognition.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
        await recall.evaluate((el) => getComputedStyle(el).backgroundColor),
      );
      expect(
        await recognition.evaluate((el) => getComputedStyle(el, '::before').content),
      ).toContain('✓');
      await recall.click();
      await expect(recall).toHaveAttribute('aria-pressed', 'true');
      await expect(recognition).toHaveAttribute('aria-pressed', 'false');
      await expect(frame.locator('.cc-gap')).toHaveCount(1);
      await expect(frame.getByRole('textbox', { name: 'Your answer' })).toBeVisible();
      await flip.focus();
      await page.keyboard.press('Enter');
      await expect(card.locator('.cc-preview-side')).toHaveText('Answer');
      await expect(frame.locator('.cc-expression')).toHaveText('brushed off');
      await expect(flip).toBeFocused();
      await expect(recall).toHaveAttribute('aria-pressed', 'true');
      await expect(frame.locator('.cc-meaning')).toBeVisible();
      await expect(frame.locator('.cc-meaning')).toHaveCSS('font-size', '17px');
      await expect(frame.locator('.cc-answer-section[open]')).toHaveCount(0);
      await expect(frame.locator('.cc-gap')).toHaveCount(0);
      await card.screenshot({
        path: `.test-artifacts/preview-answer-${width}-${dark ? 'dark' : 'light'}.png`,
      });
      await frame.getByText('Book excerpt', { exact: true }).click();
      await expect(frame.locator('.cc-context mark')).toHaveText('brushed off');
      await expect(frame.locator('.cc-context mark')).toBeVisible();
      await expect(frame.locator('.cc-context')).toHaveCSS('font-size', '16px');
      expect(
        await frame.locator('body').evaluate((body) => body.scrollWidth <= body.clientWidth),
      ).toBe(true);
      await recognition.click();
      await expect(card.locator('.cc-preview-side')).toHaveText('Question');
      await expect(recognition).toHaveAttribute('aria-pressed', 'true');
      await expect(frame.locator('.cc-expression')).toHaveText('brush off');
      const header = (await card.locator('.cc-preview-card-header').boundingBox())!;
      const button = (await flip.boundingBox())!;
      const iframe = (await card.locator('iframe').boundingBox())!;
      expect(button.y).toBeGreaterThanOrEqual(header.y);
      expect(button.y + button.height).toBeLessThanOrEqual(iframe.y + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({
        path: `.test-artifacts/preview-controls-${width}-${dark ? 'dark' : 'light'}.png`,
      });
    });
  }
}
