let context: AudioContext | undefined;

/** Called from an explicit teacher gesture; no sound on Student or Display. */
export function armTimerSound() {
  if (typeof window === "undefined" || !window.AudioContext) return;
  context ??= new window.AudioContext();
  void context.resume().catch(() => undefined);
}

export function playTimerSound() {
  if (!context || context.state !== "running") return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = 660;
  gain.gain.setValueAtTime(0.06, context.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.12);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start();
  oscillator.stop(context.currentTime + 0.12);
  oscillator.onended = () => {
    oscillator.disconnect();
    gain.disconnect();
  };
}
