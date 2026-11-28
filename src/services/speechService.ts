export type AccentVariant = 'en-US' | 'en-GB';

export function isSpeechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function speakEnglish(text: string, accent: AccentVariant = 'en-US'): boolean {
  if (!isSpeechSupported() || !text.trim()) {
    return false;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = 0.94;
    utterance.pitch = 1;

    const voices = synth.getVoices();
    const exactMatch =
      voices.find((v) => v.lang.toLowerCase() === accent.toLowerCase()) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(accent.toLowerCase().slice(0, 2)));

    if (exactMatch) {
      utterance.voice = exactMatch;
    }

    synth.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
