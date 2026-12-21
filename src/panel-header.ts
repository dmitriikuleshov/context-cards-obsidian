import { setIcon } from 'obsidian';

/** Both modes share the brand and settings control. */
export function renderPanelHeader(root: HTMLElement, openSettings: () => void) {
  const header = root.createDiv({ cls: 'cc-panel-header' });
  const brand = header.createDiv({ cls: 'cc-brand' });
  setIcon(brand.createSpan(), 'book-open-check');
  brand.createSpan({ text: 'Context Cards' });
  const settings = header.createEl('button', {
    cls: 'clickable-icon',
    attr: { type: 'button', 'aria-label': 'Open Context Cards settings' },
  });
  setIcon(settings, 'settings-2');
  settings.addEventListener('click', openSettings);
}
