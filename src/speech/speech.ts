/** Thin wrapper over the Web Speech API with feature detection. */

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window
  );
}

export interface SpeakOptions {
  rate?: number;
  lang?: string;
}

/**
 * Speaks text, replacing anything still queued so a response can never be
 * spoken twice in a row. Returns false when speech is unavailable or fails.
 */
export function speak(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSupported() || text.trim() === '') return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = options.rate ?? 0.95;
    if (options.lang) utterance.lang = options.lang;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function cancelSpeech(): void {
  if (isSpeechSupported()) window.speechSynthesis.cancel();
}
