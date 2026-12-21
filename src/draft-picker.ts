interface DraftChoice {
  id: string;
  title: string;
  description: string;
}

/** Keep the draft list in the panel's layout so it moves the editor down when opened. */
export function renderDraftPicker(
  row: HTMLElement,
  label: string,
  drafts: DraftChoice[],
  activeId: string,
  select: (id: string) => void,
): () => void {
  const active = drafts.find((draft) => draft.id === activeId)!;
  const picker = row.createDiv({ cls: 'cc-draft-picker' });
  const value = (parent: HTMLElement) => {
    const text = parent.createSpan({ cls: 'cc-draft-value' });
    text.createSpan({ cls: 'cc-draft-title', text: active.title });
    text.appendText(' ');
    text.createSpan({ cls: 'cc-draft-source', text: `(${active.description})` });
    return text;
  };
  if (drafts.length === 1) {
    value(
      picker.createDiv({ cls: 'cc-draft-current', attr: { role: 'group', 'aria-label': label } }),
    );
    return () => {};
  }

  const panel = row.closest('.cc-panel');
  const document = row.ownerDocument;
  const listId = `cc-drafts-${crypto.randomUUID()}`;
  const trigger = picker.createEl('button', {
    cls: 'cc-draft-current cc-draft-trigger',
    attr: {
      type: 'button',
      'aria-label': label,
      'aria-expanded': 'false',
      'aria-controls': listId,
      'aria-describedby': `${listId}-value`,
    },
  });
  trigger.dataset.ccField = 'draft-switcher';
  value(trigger).id = `${listId}-value`;
  trigger.createSpan({ cls: 'cc-select-chevron', attr: { 'aria-hidden': 'true' } });
  const list = row.createDiv({
    cls: 'cc-draft-options',
    attr: { id: listId, role: 'group', 'aria-label': 'Drafts' },
  });
  list.hidden = true;

  const outside = (event: Event) => {
    const target = event.target as Node;
    if (!picker.contains(target) && !list.contains(target)) setOpen(false);
  };
  function setOpen(open: boolean) {
    list.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) document.addEventListener('click', outside, true);
    else {
      document.removeEventListener('click', outside, true);
      document.removeEventListener('focusin', outside);
    }
  }
  const buttons = drafts.map((draft) => {
    const option = list.createEl('button', {
      cls: 'cc-draft-option',
      attr: { type: 'button', 'aria-pressed': String(draft.id === activeId) },
    });
    const text = option.createSpan({ cls: 'cc-draft-option-text' });
    text.createSpan({ cls: 'cc-draft-title', text: draft.title });
    text.appendText(' ');
    text.createSpan({ cls: 'cc-draft-source', text: draft.description });
    option.createSpan({ cls: 'cc-draft-check', text: '✓', attr: { 'aria-hidden': 'true' } });
    option.addEventListener('click', () => {
      setOpen(false);
      if (draft.id !== activeId) select(draft.id);
      panel?.querySelector<HTMLButtonElement>('.cc-draft-trigger')?.focus({ preventScroll: true });
    });
    return option;
  });

  trigger.addEventListener('click', () => setOpen(list.hidden));
  const keydown = (event: KeyboardEvent) => {
    if (event.key === 'Tab' && !list.hidden)
      document.addEventListener('focusin', outside, { once: true });
    if (event.key === 'Escape' && !list.hidden) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.focus({ preventScroll: true });
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(true);
      const current = buttons.findIndex((button) => button === document.activeElement);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next =
        current === -1
          ? drafts.findIndex((draft) => draft.id === activeId)
          : (current + step + buttons.length) % buttons.length;
      buttons[next]?.focus();
    }
  };
  picker.addEventListener('keydown', keydown);
  list.addEventListener('keydown', keydown);
  return () => setOpen(false);
}
