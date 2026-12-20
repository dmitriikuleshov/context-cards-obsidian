import { parseTags } from './text';

export class TagEditorState {
  private readonly tags: string[];
  private pending = '';

  constructor(value: string) {
    this.tags = parseTags(value);
  }

  get value() {
    // Keep a trailing tag exportable even if the user goes straight to Add to Anki.
    const pending = this.pending.trim();
    return (pending && !this.has(pending) ? [...this.tags, pending] : this.tags).join(' ');
  }

  private has(tag: string) {
    return this.tags.some((item) => item.toLowerCase() === tag.toLowerCase());
  }

  private add(value: string) {
    const added = [];
    for (const tag of parseTags(value)) {
      if (this.has(tag)) continue;
      this.tags.push(tag);
      added.push(tag);
    }
    return added;
  }

  private remove(index: number) {
    return this.tags.splice(index, 1)[0]!;
  }

  render(parent: HTMLElement, onChange: (value: string) => void, disabled: boolean) {
    const field = parent.createDiv({ cls: 'cc-field cc-tag-editor' });
    const id = `cc-tags-${crypto.randomUUID()}`;
    field.createEl('label', { text: 'Tags', attr: { for: id } });
    const row = field.createDiv({ cls: 'cc-tag-row' });
    const chips = row.createDiv({ cls: 'cc-tag-chips', attr: { role: 'list' } });
    const input = row.createEl('input', {
      type: 'text',
      placeholder: 'Add a tag…',
      attr: { id, autocomplete: 'off', spellcheck: 'false', 'aria-describedby': `${id}-hint` },
    });
    input.dataset.ccField = 'Tags';
    input.disabled = disabled;
    input.value = this.pending;
    field.createDiv({
      cls: 'cc-tag-hint',
      text: 'Space or Enter adds a tag',
      attr: { id: `${id}-hint` },
    });
    const status = field.createDiv({ cls: 'cc-sr-only', attr: { role: 'status' } });
    const showInput = () => {
      row.scrollLeft = row.scrollWidth;
    };
    const renderChips = () => {
      chips.replaceChildren();
      this.tags.forEach((tag, index) => {
        const chip = chips.createDiv({ cls: 'cc-tag-chip', attr: { role: 'listitem' } });
        chip.createSpan({ text: tag });
        const remove = chip.createEl('button', {
          type: 'button',
          attr: { 'aria-label': `Remove ${tag}` },
        });
        remove.disabled = disabled;
        remove.addEventListener('click', () => {
          const removed = this.remove(index);
          renderChips();
          status.textContent = `Removed ${removed}`;
          input.focus({ preventScroll: true });
          showInput();
          onChange(this.value);
        });
      });
    };
    const accept = (completed: string, pending: string) => {
      const added = this.add(completed);
      this.pending = pending;
      input.value = pending;
      if (added.length) {
        renderChips();
        status.textContent = `Added ${added.join(', ')}`;
      }
      showInput();
      onChange(this.value);
    };
    const readInput = () => {
      if (/\s/u.test(input.value)) {
        const parts = input.value.split(/\s+/u);
        const pending = parts.pop() ?? '';
        accept(parts.join(' '), pending);
      } else {
        this.pending = input.value;
        onChange(this.value);
      }
    };
    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      event.stopPropagation();
      if (!input.value.trim()) return;
      accept(input.value, '');
    });
    input.addEventListener('input', (event) => {
      if (!(event as InputEvent).isComposing) readInput();
    });
    input.addEventListener('compositionend', readInput);
    input.addEventListener('focus', showInput);
    renderChips();
  }
}
