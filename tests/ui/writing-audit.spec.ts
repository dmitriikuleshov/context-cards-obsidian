import { test, expect } from '@playwright/test';

for (const width of [320, 740]) {
  test(`writing and vocabulary share the bottom bar controls at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const styles = [];
    for (const writing of [false, true]) {
      await page.goto(writing ? '/?writing=1' : '/');
      const footer = page.locator('.cc-footer');
      const deck = footer.getByRole('button', { name: 'Deck', exact: true });
      const action = footer.locator('.cc-footer-actions > .mod-cta');
      await expect(deck).toBeVisible();
      await expect(action).toBeVisible();
      const measure = (el: Element) => {
        const { backgroundColor, borderRadius, fontSize, minHeight, padding } =
          getComputedStyle(el);
        return { backgroundColor, borderRadius, fontSize, minHeight, padding };
      };
      styles.push([await deck.evaluate(measure), await action.evaluate(measure)]);
      await expect(action).toBeInViewport();
    }
    expect(styles[1]).toEqual(styles[0]);
  });
}

for (const height of [520, 720, 900]) {
  test(`writing footer stays at the pane bottom with short and long content at ${height}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height });
    await page.goto('/?writing=1');
    // Simulate a pane shorter than the window, as in Obsidian's split layout.
    await page.locator('#panel').evaluate((el, height) => {
      (el as HTMLElement).style.height = `${height - 60}px`;
    }, height);
    const footer = page.locator('.cc-footer'),
      body = page.locator('.cc-writing-workflow > .cc-panel-body');
    const pinned = async () => {
      const panelRect = (await page.locator('#panel').boundingBox())!,
        footerRect = (await footer.boundingBox())!;
      expect(
        Math.abs(footerRect.y + footerRect.height - panelRect.y - panelRect.height),
      ).toBeLessThan(1);
      const bodyRect = (await body.boundingBox())!;
      expect(bodyRect.y + bodyRect.height).toBeLessThanOrEqual(footerRect.y + 1);
    };
    await page.evaluate(() => {
      const p = (window as any).writingPreview;
      p.session.findings = [];
      p.view.render();
    });
    await pinned();
    await footer.getByRole('button', { name: 'Deck', exact: true }).click();
    const search = page.getByRole('searchbox', { name: 'Search decks' });
    await expect(search).toBeVisible();
    await pinned();
    await search.press('Escape');
    await expect(search).toBeHidden();
    await page.evaluate(() => {
      const p = (window as any).writingPreview;
      p.session.capture.selected = 'A long passage to review. '.repeat(200);
      p.view.render();
    });
    await pinned();
    await body.evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await pinned();
    const scroll = await body.evaluate((el) => el.scrollTop);
    await page.evaluate(() => (window as any).writingPreview.view.render());
    expect(await body.evaluate((el) => el.scrollTop)).toBe(scroll);
    await pinned();
    if (height === 720)
      await page.screenshot({ path: '.test-artifacts/writing-footer-pinned.png' });
  });
}
test('background redraw preserves unsaved edits, focus and caret', async ({ page }) => {
  await page.goto('/?writing=1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const input = page.getByLabel('Correction', { exact: true });
  await input.fill('written twice');
  await input.evaluate((el: HTMLInputElement) => el.setSelectionRange(3, 3));
  await page.evaluate(() => (window as any).writingPreview.view.render());
  await expect(input).toHaveValue('written twice');
  await expect(input).toBeFocused();
  expect(await input.evaluate((el: HTMLInputElement) => el.selectionStart)).toBe(3);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(() => (window as any).writingPreview.session.findings[0].after)).toBe(
    'written',
  );
});
test('advanced choices survive redraws, cancel stays safe and scrolling styles are cleaned up', async ({
  page,
}) => {
  await page.goto('/?writing=1');
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('[data-writing-section=edit-details]>summary').click();
  await page.getByLabel('Exercise type', { exact: true }).click();
  await page
    .getByRole('menuitemcheckbox', { name: 'Fill in the missing word', exact: true })
    .click();
  await page.evaluate(() => (window as any).writingPreview.view.render());
  await expect(page.getByLabel('Exercise type', { exact: true })).toHaveText(
    'Fill in the missing word',
  );
  await expect(page.locator('[data-writing-section=edit-details]')).toHaveAttribute('open', '');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(await page.evaluate(() => (window as any).writingPreview.session.findings[0].format)).toBe(
    'correction',
  );
  await page.evaluate(() => (window as any).writingPreview.view.onClose());
  expect(
    await page.locator('#panel').evaluate((el) => (el as HTMLElement).style.scrollPaddingBottom),
  ).toBe('');
});
test('keyboard word navigation and the checkbox retain focus after redraws', async ({ page }) => {
  await page.goto('/?writing=1');
  const word = page.locator('.cc-writing-word').filter({ hasText: 'wrote' });
  await word.focus();
  await word.press('Enter');
  await expect(word).toBeFocused();
  const checkbox = page.getByRole('checkbox', { name: 'Create an Anki card', exact: true });
  await checkbox.focus();
  await checkbox.press('Space');
  await expect(checkbox).not.toBeChecked();
  await expect(checkbox).toBeFocused();
  await checkbox.press('Space');
  await expect(checkbox).toBeChecked();
});
test('a long preview opens at the top and returns to the corrections editor', async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 560 });
  await page.goto('/?writing=1');
  await page.evaluate(() => {
    const p = (window as any).writingPreview;
    p.session.findings = Array.from({ length: 6 }, (_, i) => ({
      ...structuredClone(p.session.findings[0]),
      id: 'long-' + i,
      selected: true,
      explanation: 'A detailed explanation that wraps across several lines. '.repeat(12),
    }));
    p.view.render();
  });
  await page.getByRole('button', { name: 'Review 6 cards', exact: true }).click();
  const previewHeading = page.getByRole('heading', { name: 'Review your cards', exact: true });
  const content = page.locator('.cc-writing-panel > .cc-panel-body');
  const review = content.locator('.cc-writing-content');
  await expect
    .poll(async () => {
      const box = await previewHeading.boundingBox();
      const body = await content.boundingBox();
      const section = await review.boundingBox();
      return (
        !!box &&
        !!body &&
        !!section &&
        (await content.evaluate((el) => el.scrollTop === 0)) &&
        box.y >= section.y &&
        box.y < section.y + 110 &&
        box.y + box.height <= body.y + body.height
      );
    })
    .toBe(true);
  await page
    .getByRole('button', { name: 'Flip card', exact: true })
    .last()
    .scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: '← Corrections', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Edit correction', exact: true });
  await expect
    .poll(async () => {
      const box = await heading.boundingBox();
      const body = await content.boundingBox();
      const section = await review.boundingBox();
      return (
        !!box &&
        !!body &&
        !!section &&
        (await content.evaluate((el) => el.scrollTop === 0)) &&
        box.y >= section.y &&
        box.y < section.y + 110 &&
        box.y + box.height <= body.y + body.height
      );
    })
    .toBe(true);
  await expect(page.getByLabel('Correction', { exact: true })).toBeVisible();
});
test('saved card feedback appears on the answer without another preparation step', async ({
  page,
}) => {
  await page.goto('/?writing=1');
  await page.getByRole('button', { name: 'Review 2 cards', exact: true }).click();
  await page.getByRole('button', { name: '← Corrections', exact: true }).click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.locator('[data-writing-section=edit-details]>summary').click();
  await page.locator('[data-writing-section=card-fields]>summary').click();
  await page.getByLabel('Card explanation', { exact: true }).fill('My saved explanation.');
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.evaluate(() => ((window as any).writingPreview.controls.failGenerate = true));
  await page.getByRole('button', { name: 'Review 2 cards', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review your cards', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Flip card', exact: true }).first().click();
  await expect(page.getByText('My saved explanation.', { exact: true })).toBeVisible();
});
for (const size of [
  { width: 320, height: 520 },
  { width: 390, height: 720 },
]) {
  test(`writing destination works like vocabulary at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/?writing=1');
    await page.getByRole('button', { name: 'Review 2 cards', exact: true }).click();
    const footer = page.locator('.cc-footer'),
      deck = footer.getByRole('button', { name: 'Deck', exact: true }),
      recheck = footer.getByRole('button', { name: 'Recheck selection', exact: true }),
      add = footer.getByRole('button', { name: 'Add 2 cards to Anki', exact: true });
    await expect(deck).toBeVisible();
    await expect(recheck).toBeEnabled();
    await expect(add).toBeEnabled();
    await expect(footer.getByText('Options', { exact: true })).toHaveCount(0);
    await expect(footer.getByText('2 cards selected', { exact: true })).toHaveCount(0);
    const deckRect = (await deck.boundingBox())!,
      recheckRect = (await recheck.boundingBox())!,
      addRect = (await add.boundingBox())!;
    expect(deckRect.y + deckRect.height).toBeLessThanOrEqual(recheckRect.y);
    expect(recheckRect.x + recheckRect.width).toBeLessThanOrEqual(addRect.x);
    expect(recheckRect.y).toBeCloseTo(addRect.y);
    expect(recheckRect.width).toBeCloseTo(addRect.width, 0);
    expect(deckRect.x + deckRect.width).toBeCloseTo(addRect.x + addRect.width, 0);
    if (size.width === 390)
      await page.screenshot({ path: '.test-artifacts/writing-recheck-footer.png' });
    await deck.click();
    await page.getByRole('searchbox', { name: 'Search decks' }).fill('English::My new deck');
    await page.getByRole('button', { name: /^Use as a new deck/ }).click();
    await expect(deck).toHaveText('English › My new deck');
    await expect(add).toBeInViewport();
    await page.evaluate(() => (window as any).writingPreview.view.render());
    await expect(deck).toHaveText('English › My new deck');
    await expect(recheck).toBeVisible();
  });
}
for (const size of [
  { width: 320, height: 520 },
  { width: 390, height: 720 },
  { width: 600, height: 900 },
]) {
  test(`vocabulary actions remain reachable at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    for (const name of ['Regenerate', 'Add to Anki']) {
      const action = page.getByRole('button', { name, exact: true });
      await action.scrollIntoViewIfNeeded();
      expect(
        await action.evaluate((el) => {
          const r = el.getBoundingClientRect(),
            hit = el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return (
            r.x >= 0 &&
            r.right <= innerWidth &&
            r.y >= 0 &&
            r.bottom <= innerHeight &&
            !!hit &&
            (el === hit || el.contains(hit))
          );
        }),
      ).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
  test(`controls stay reachable with long content at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/?writing=1');
    await page.evaluate(() => {
      const p = (window as any).writingPreview;
      p.session.capture.book = 'A long source title with a lot of words '.repeat(3);
      p.session.deck = 'English::Writing::' + 'Long deck name::'.repeat(15);
      p.session.findings[0].after = 'written'.repeat(20);
      p.view.render();
    });
    const reachable = async (locator: any) => {
      await locator.evaluate((el: HTMLElement) => el.scrollIntoView({ block: 'nearest' }));
      const result = await locator.evaluate((el: HTMLElement) => {
        const r = el.getBoundingClientRect(),
          hit = el.ownerDocument.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const ok =
          r.x >= 0 &&
          r.right <= innerWidth &&
          r.y >= 0 &&
          r.bottom <= innerHeight &&
          !!hit &&
          (el === hit || el.contains(hit));
        return { ok, rect: r.toJSON(), text: el.textContent, hit: hit?.outerHTML.slice(0, 180) };
      });
      if (!result.ok) await page.screenshot({ path: '.test-artifacts/ui-obstruction.png' });
      expect(result.ok, JSON.stringify(result)).toBe(true);
    };
    await expect(page.getByRole('button', { name: 'Open source', exact: true })).toHaveCount(0);
    await reachable(page.getByRole('button', { name: 'Edit', exact: true }));
    await reachable(page.locator('[data-writing-card-toggle]'));
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Correction', { exact: true }).fill('wrote');
    await page.getByRole('button', { name: 'Save changes', exact: true }).click();
    await expect(page.getByRole('alert').last()).toContainText('must change');
    await reachable(page.getByRole('alert').last());
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await reachable(page.getByRole('button', { name: 'Deck', exact: true }));
    await reachable(page.getByRole('button', { name: 'Recheck selection', exact: true }));
    await page.getByRole('button', { name: 'Review 2 cards', exact: true }).click();
    for (const flip of await page.getByRole('button', { name: 'Flip card', exact: true }).all())
      await reachable(flip);
    await reachable(page.getByRole('button', { name: 'Add 2 cards to Anki', exact: true }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (size.width === 390) {
      await page.evaluate(() => {
        document.body.classList.add('theme-dark');
        document.documentElement.style.cssText +=
          ';--background-primary:#1e1e1e;--background-secondary:#252525;--background-primary-alt:#292929;--background-modifier-border:#414141;--text-normal:#ddd;--text-muted:#aaa;';
      });
      await page.addStyleTag({
        content: '#panel{background:var(--background-primary);color:var(--text-normal)}',
      });
      await reachable(page.getByRole('button', { name: 'Add 2 cards to Anki', exact: true }));
      await page.screenshot({
        path: '.test-artifacts/writing-preview-audit-dark.png',
        fullPage: true,
      });
    }
  });
}
