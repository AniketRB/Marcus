type RecognitionResult = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
};
type SpeechEngine = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: RecognitionResult) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};
type SpeechConstructor = new () => SpeechEngine;

export function speechAvailable(): boolean {
  const browser = window as Window & {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  return Boolean(browser.SpeechRecognition || browser.webkitSpeechRecognition);
}

export function startDictation(
  onText: (text: string) => void,
  onEnd: () => void,
  onError: (reason: string) => void,
): () => void {
  const browser = window as Window & {
    SpeechRecognition?: SpeechConstructor;
    webkitSpeechRecognition?: SpeechConstructor;
  };
  const Constructor =
    browser.SpeechRecognition || browser.webkitSpeechRecognition;
  if (!Constructor)
    throw new Error(
      "Speech recognition is unavailable in this browser. You can type your note instead.",
    );
  const recognition = new Constructor();
  recognition.lang = navigator.language || "en-US";
  recognition.interimResults = false;
  recognition.onresult = (event) => {
    const transcript = Array.from(event.results)
      .map((result) => result[0]?.transcript ?? "")
      .join(" ")
      .trim();
    if (transcript) onText(transcript);
  };
  recognition.onerror = (event) =>
    onError(
      event.error === "not-allowed"
        ? "Microphone access was denied. You can type your note instead."
        : `Dictation stopped: ${event.error}`,
    );
  recognition.onend = onEnd;
  recognition.start();
  return () => recognition.stop();
}
