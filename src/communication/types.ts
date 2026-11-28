/**
 * Generic communication types. The selection engine (Phase 7) will work with
 * any list of ChoiceOption, so YES/NO, caregiver questions and phrase boards
 * all share one mechanism.
 */
export type OptionTone = 'affirm' | 'negate' | 'neutral';

export interface ChoiceOption {
  id: string;
  /** Text shown on the target. */
  label: string;
  /** Text spoken when confirmed. */
  speech: string;
  tone: OptionTone;
}

export type SelectionSource = 'manual' | 'gaze';

export interface ConfirmedResponse {
  option: ChoiceOption;
  /** Epoch milliseconds. */
  at: number;
  source: SelectionSource;
}

export const YES_NO_OPTIONS: readonly [ChoiceOption, ChoiceOption] = [
  { id: 'yes', label: 'YES', speech: 'Yes', tone: 'affirm' },
  { id: 'no', label: 'NO', speech: 'No', tone: 'negate' },
];
