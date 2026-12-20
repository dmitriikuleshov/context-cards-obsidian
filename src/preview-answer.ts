import { examplesHtml } from './templates';
import { contextHtml, htmlText } from './text';
import type { Draft } from './types';

export const PREVIEW_ANSWER_CSS = `
.cc-preview-answer {
  --cc-answer-line: #dce0d4;
  --cc-answer-muted: #58664f;
  --cc-answer-hover: #edf0e7;
  --cc-answer-quote: #f0f1e9;
  padding: 14px clamp(14px, 3.2vw, 22px) 18px;
  font-size: 15px;
  line-height: 1.55;
}
.cc-preview-answer.nightMode {
  --cc-answer-line: #424b40;
  --cc-answer-muted: #b0bda6;
  --cc-answer-hover: #2b3328;
  --cc-answer-quote: #262d25;
}
.cc-preview-answer .cc-expression {
  font-size: clamp(26px, 5vw, 34px);
  line-height: 1.15;
  margin: 0;
}
.cc-preview-answer .cc-notes {
  font-size: 13px;
  color: var(--cc-answer-muted);
  margin-top: 5px;
}
.cc-preview-answer .cc-answer-meaning { margin: 14px 0 0; }
.cc-preview-answer .cc-meaning {
  font-size: 17px;
  font-weight: 500;
  line-height: 1.52;
  margin: 4px 0 0;
}
.cc-preview-answer .cc-label {
  color: var(--cc-answer-muted);
  font: 600 12px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
  text-transform: none;
  letter-spacing: normal;
  margin: 0 0 3px;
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
  font-size: 16px;
  line-height: 1.55;
  background: var(--cc-answer-quote);
  border-inline-start: 2px solid var(--cc-answer-muted);
  border-radius: 0 6px 6px 0;
  margin: 3px 4px 12px;
  padding: 8px 11px;
}
.cc-answer-details > div + div { margin-top: 10px; }
.cc-preview-answer ul { margin: 4px 0 0; padding-inline-start: 18px; }
.cc-preview-answer ul + .cc-label { margin-top: 10px; }
.cc-preview-answer li + li { margin-top: 3px; }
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
