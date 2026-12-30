/** An English voice stored on the device. Others would send the words to a server. */
const localVoice = (): SpeechSynthesisVoice | undefined =>
  ('speechSynthesis' in window ? speechSynthesis.getVoices() : []).filter((v) => v.localService && v.lang.startsWith('en')).sort((a, b) => Number(b.default) - Number(a.default))[0];

/** Whether this device can speak. Some browsers need a moment to find out. */
export async function canSpeak(): Promise<boolean> {
  if (!('speechSynthesis' in window)) return false;
  if (localVoice()) return true;
  await new Promise((done) => {
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 700);
  });
  return !!localVoice();
}

export function speak(text: string, volume: number): void {
  const voice = localVoice();
  if (!voice || !volume) return;
  const words = new SpeechSynthesisUtterance(text);
  Object.assign(words, { voice, lang: voice.lang, volume, rate: 0.72, pitch: 0.85 });
  speechSynthesis.speak(words);
}

export const hush = (): void => { if ('speechSynthesis' in window) speechSynthesis.cancel(); };
