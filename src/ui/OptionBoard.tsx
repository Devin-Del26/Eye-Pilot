import type { ChoiceOption } from '../communication/types';

interface Props {
  options: readonly ChoiceOption[];
}

const GLYPH: Record<ChoiceOption['tone'], string> = {
  affirm: '✓',
  negate: '✕',
  neutral: '•',
};

/** Large answer targets. Manual taps are a temporary test mechanism until gaze selection (Phase 7). */
export function OptionBoard({ options }: Props) {
  return (
    <div className="board" role="group" aria-label="Answer options">
      {options.map((option) => (
        <div key={option.id} className="target" data-tone={option.tone}>
          <span className="target-glyph" aria-hidden="true">{GLYPH[option.tone]}</span>
          <span className="target-label">{option.label}</span>
        </div>
      ))}
    </div>
  );
}
