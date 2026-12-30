/**
 * Inside the Android app the screens run in the app's own window, not in a
 * browser. MainActivity.java offers this small object for the two things that
 * window cannot do by itself: read text aloud and save a file.
 */
interface AndroidBridge {
  speak(text: string, lang: string, rate: number): void;
  stopSpeaking(): void;
  /** True while a sentence is waiting or being read. */
  isSpeaking(): boolean;
  /** False when the phone has no working text-to-speech engine. */
  canSpeak(): boolean;
  saveFile(name: string, mimeType: string, base64: string): void;
}

declare global {
  interface Window {
    AndroidApp?: AndroidBridge;
  }
}

export const androidApp = (): AndroidBridge | undefined =>
  typeof window === 'undefined' ? undefined : window.AndroidApp;
