"use client";

// A soft two-note chime for new drops, synthesised with Web Audio (no audio
// file). Browsers may block sound until the page has been clicked; the
// visual highlight is the primary signal, so failures are ignored.

const PREF_KEY = "r2-sound";
let ctx: AudioContext | null = null;

export function soundEnabled(): boolean {
  try {
    return window.localStorage.getItem(PREF_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean) {
  try {
    window.localStorage.setItem(PREF_KEY, on ? "on" : "off");
  } catch {
    /* private mode: ignore */
  }
}

export function playChime() {
  if (!soundEnabled()) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime;
    [
      [659.25, 0],
      [987.77, 0.14],
    ].forEach(([freq, delay]) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t + delay);
      gain.gain.linearRampToValueAtTime(0.08, t + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + delay + 0.6);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(t + delay);
      osc.stop(t + delay + 0.65);
    });
  } catch {
    /* sound is optional */
  }
}

// Subscription so a sound toggle can read the preference with useSyncExternalStore.
const SOUND_EVENT = "r2-sound-change";
export function subscribeSound(cb: () => void) {
  window.addEventListener(SOUND_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(SOUND_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
export function toggleSound() {
  setSoundEnabled(!soundEnabled());
  window.dispatchEvent(new Event(SOUND_EVENT));
}
