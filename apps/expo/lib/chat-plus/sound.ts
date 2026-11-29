// Plays the chat notification tones from CHAT_SOUNDS (in-app, while the app is open).
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { CHAT_SOUNDS } from './catalog';

let player: AudioPlayer | null = null;
let modeSet = false;

/** Returns false for the system tone (nothing custom to play). */
export function playChatSound(id: string): boolean {
  const sound = CHAT_SOUNDS.find((s) => s.id === id);
  if (!sound?.source) return false;
  try {
    if (!modeSet) {
      modeSet = true;
      // Respect the silent switch: notification tones should not break through it.
      setAudioModeAsync({ playsInSilentMode: false }).catch(() => {});
    }
    player?.remove();
    player = createAudioPlayer(sound.source);
    player.play();
    return true;
  } catch {
    return false;
  }
}
