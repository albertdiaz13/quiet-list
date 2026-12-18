// Haptics: the small knocks a phone gives with a gesture. Every one in the app is asked for here, by name.
//
// Rules this module keeps:
//  - A knock answers a gesture reaching a point (a threshold, a new slot, an armed tier) or an outcome (a task
//    done, a sweep, a deletion, a refusal). Plain taps and scrolling get none: the screen answers those.
//  - It is a per-device choice, separate from Quiet mode: Quiet mode silences sound, not touch.
//  - A native shell (store/ios) can stand in for the browser: when `window.QuietNative.haptic(name)` is there it
//    is asked by name, and the phone's own engine decides how each name feels. Otherwise Android browsers get a
//    vibration pattern; iPhone browsers have no vibration at all, so nothing happens there.

// Milliseconds of vibration (or on, off, on… for a pattern) for each name. Kept short: a knock, never a buzz.
const HAPTIC_PATTERNS = {
  tick: 6,                          // a swipe crossing a stop, a reorder's new slot, a pull reaching its point
  arm: 10,                          // a destructive tier arms: letting go now deletes
  success: 12,                      // a task (or a step, or a Focus session) done
  sweep: 22,                        // done tasks swept away: one brush
  warn: [8, 40, 8],                 // something deleted, or something that cannot be done: a double knock
  cleansweep: [14, 70, 14, 70, 34], // a sweep that leaves nothing open: its own pattern, with its chord
  unlock: [12, 60, 24],             // a reward reached
};
export const HAPTIC_NAMES = Object.keys(HAPTIC_PATTERNS);

export function createHaptics({ enabled = true } = {}) {
  let on = enabled;
  const native = () => (typeof window.QuietNative?.haptic === 'function' ? window.QuietNative : null);
  // Whether there is anything to switch: a native shell, or a browser that can vibrate on a touch-first device
  // (desktop Chrome has navigator.vibrate too, with nothing to shake).
  const available = () => !!native() || ('vibrate' in navigator && matchMedia('(pointer: coarse)').matches);
  return {
    get enabled() { return on; },
    get available() { return available(); },
    setEnabled(value) { on = !!value; },
    play(name) {
      if (!on || !(name in HAPTIC_PATTERNS)) return;
      try {
        const shell = native();
        if (shell) shell.haptic(name); else navigator.vibrate?.(HAPTIC_PATTERNS[name]);
      } catch { /* a refused or missing engine must never break the gesture it answers */ }
    },
  };
}
