import { COMPACT_ANSWER_CSS, examplesHtml } from './templates';
import { contextHtml, htmlText } from './text';
import type { Draft } from './types';

export const PREVIEW_ANSWER_CSS = `${COMPACT_ANSWER_CSS}
.cc-preview-answer {
  padding: 14px clamp(14px, 3.2vw, 22px) 18px;
}
.cc-answer-disclosures { margin-top: 16px; }
.cc-answer-section { border-top: 1px solid var(--cc-answer-line); }
.cc-answer-section summary {
  color: var(--cc-answer-muted);
  font-size: 13px;
  font-weight: 600;
  padding: 9px 5px;
  border-radius: 5px;
  cursor: pointer;
}
.cc-answer-section summary:hover { background: var(--cc-answer-hover); }
.cc-answer-section summary::marker { color: var(--cc-answer-muted); }
.cc-answer-section > div { padding: 3px 4px 12px; }
.cc-answer-section .cc-context {
  margin: 3px 4px 12px;
}
.cc-answer-details > div + div { margin-top: 10px; }
`;

export function previewAnswer(draft: Draft, expression: string): string {
  const metadata = [draft.partOfSpeech, draft.americanIpa]
    .filter(Boolean)
    .map(htmlText)
    .join(' · ');
  const wordDetails = [
    ['General meaning', draft.generalMeaning],
    ['Word formation', draft.wordFormation],
    ['Explanation', draft.explanation],
  ]
    .map(([label, value]) =>
      value ? `<div><div class="cc-label">${label}</div><div>${htmlText(value)}</div></div>` : '',
    )
    .join('');
  const notes = draft.notes.filter((note) => note.trim());
  const usageNotes = notes.length
    ? `<div><div class="cc-label">Usage notes</div><ul>${notes.map((note) => `<li>${htmlText(note)}</li>`).join('')}</ul></div>`
    : '';
  const panels = [
    draft.context &&
      `<details class="cc-answer-section"><summary>Book excerpt</summary><div class="cc-context">${contextHtml(draft)}</div></details>`,
    (wordDetails || usageNotes) &&
      `<details class="cc-answer-section"><summary>Word details</summary><div class="cc-answer-details">${wordDetails}${usageNotes}</div></details>`,
    draft.examples.length &&
      `<details class="cc-answer-section"><summary>Usage examples</summary><div>${examplesHtml(draft)}</div></details>`,
  ].filter(Boolean);

  return `<h2 class="cc-expression">${htmlText(expression)}</h2>${metadata ? `<div class="cc-notes">${metadata}</div>` : ''}
${draft.meaning ? `<section class="cc-answer-meaning"><h3 class="cc-label">Meaning in this context</h3><div class="cc-meaning">${htmlText(draft.meaning)}</div></section>` : ''}
${panels.length ? `<div class="cc-answer-disclosures">${panels.join('')}</div>` : ''}`;
}
