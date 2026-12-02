/**
 * Optional browser Read-Aloud helper for younger players and TV big-screen mode.
 */
export function speakText(text: string, enabled = true) {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.95;
    utter.pitch = 1.05;
    window.speechSynthesis.speak(utter);
  } catch {
    // speech synthesis not supported or blocked
  }
}
