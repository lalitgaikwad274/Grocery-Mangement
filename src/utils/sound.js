import { NativeModules, Vibration } from 'react-native';

/**
 * Plays a short POS confirmation beep when an item is scanned or manually added.
 */
export const playBeepSound = () => {
  try {
    const soundModule = NativeModules.SoundModule;
    if (soundModule && typeof soundModule.playBeep === 'function') {
      soundModule.playBeep();
      return;
    }
  } catch (err) {
    console.warn('Beep playback failed:', err);
  }

  // Subtle haptic fallback if native SoundModule is not yet built into binary
  try {
    Vibration.vibrate(40);
  } catch (_) {}
};

