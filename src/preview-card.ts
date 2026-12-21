export class PreviewCard {
  readonly element: HTMLElement;
  private readonly side: HTMLElement;
  private readonly button: HTMLButtonElement;
  private answer = false;
  private animation?: Animation;

  constructor(
    parent: HTMLElement,
    private readonly onFlip: (answer: boolean) => void,
    private readonly isReady = () => true,
  ) {
    this.element = parent.createDiv({ cls: 'cc-preview-card' });
    const header = this.element.createDiv({ cls: 'cc-preview-card-header' });
    this.side = header.createSpan({ cls: 'cc-preview-side', attr: { 'aria-live': 'polite' } });
    this.button = header.createEl('button', { type: 'button', text: 'Flip card' });
    this.button.addEventListener('click', () => void this.flip());
    this.showSide(false);
  }

  showSide(answer: boolean) {
    this.answer = answer;
    this.side.textContent = answer ? 'Answer' : 'Question';
    this.button.title = answer ? 'Show question' : 'Show answer';
  }

  cancelFlip() {
    this.animation?.cancel();
    this.animation = undefined;
  }

  private async flip() {
    if (this.animation) return;
    const card = this.element;
    const showOtherSide = () => {
      this.showSide(!this.answer);
      this.onFlip(this.answer);
    };
    if (
      !this.isReady() ||
      typeof card.animate !== 'function' ||
      card.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      showOtherSide();
      return;
    }

    const angle = this.answer ? 88 : -88;
    const face = {
      transform: 'perspective(1350px) rotateY(0deg) scale(1)',
      boxShadow: 'inset 0 0 0 0 transparent',
    };
    const edge = {
      transform: `perspective(1350px) rotateY(${angle}deg) scale(.97)`,
      boxShadow: 'inset 0 0 0 2px var(--cc-accent)',
    };
    const turnAway = card.animate([face, edge], {
      duration: 245,
      easing: 'cubic-bezier(.45, .05, .75, .55)',
      fill: 'forwards',
    });
    this.animation = turnAway;
    await turnAway.finished.catch(() => undefined);
    if (this.animation !== turnAway) return;

    showOtherSide();
    const turnBack = card.animate(
      [{ ...edge, transform: `perspective(1350px) rotateY(${-angle}deg) scale(.97)` }, face],
      { duration: 295, easing: 'cubic-bezier(.15, .55, .28, 1)', fill: 'both' },
    );
    this.animation = turnBack;
    turnAway.cancel();
    await turnBack.finished.catch(() => undefined);
    if (this.animation === turnBack) this.cancelFlip();
  }
}
