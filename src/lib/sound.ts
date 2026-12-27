/**
 * Cheerful WebAudio sound effects — no audio files needed.
 * Sounds only ever play after the first user interaction (the first call
 * to any play* function is expected to come from a tap handler), and every
 * function is a no-op when muted or when WebAudio is unavailable.
 */

let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(value: boolean): void {
  muted = value;
}

function getCtx(): AudioContext | null {
  if (muted) return null;
  try {
    if (!ctx) {
      const AC =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(
  ac: AudioContext,
  freq: number,
  startAt: number,
  duration: number,
  type: OscillatorType = "sine",
  volume = 0.18,
): void {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.05);
}

function sweep(
  ac: AudioContext,
  from: number,
  to: number,
  startAt: number,
  duration: number,
  volume = 0.12,
): void {
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(from, startAt);
  osc.frequency.exponentialRampToValueAtTime(to, startAt + duration);
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(volume, startAt + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.05);
}

/** Happy rising chime for a correct answer. */
export function playCorrect(): void {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  tone(ac, 523.25, t, 0.16); // C5
  tone(ac, 659.25, t + 0.09, 0.16); // E5
  tone(ac, 783.99, t + 0.18, 0.28); // G5
}

/** Soft, kind "try again" boop — never harsh. */
export function playWrong(): void {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  sweep(ac, 320, 240, t, 0.22, 0.1);
}

/** Little upward "boing" for Kiki's hop. */
export function playHop(): void {
  const ac = getCtx();
  if (!ac) return;
  sweep(ac, 300, 620, ac.currentTime, 0.16, 0.08);
}

/** Coin cha-ching for a shop purchase. */
export function playBuy(): void {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  tone(ac, 987.77, t, 0.1, "square", 0.06); // B5
  tone(ac, 1318.51, t + 0.08, 0.3, "square", 0.06); // E6
}

/** Sparkly fanfare for levelling up. */
export function playLevelUp(): void {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  [523.25, 587.33, 659.25, 783.99, 1046.5].forEach((f, i) =>
    tone(ac, f, t + i * 0.08, 0.24, "triangle", 0.16),
  );
}

/** Tiny click for UI taps. */
export function playClick(): void {
  const ac = getCtx();
  if (!ac) return;
  tone(ac, 700, ac.currentTime, 0.06, "triangle", 0.06);
}

/** Sparkly blip when Kiki runs through a star. */
export function playStar(): void {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  tone(ac, 1567.98, t, 0.09, "sine", 0.07); // G6
  tone(ac, 2093.0, t + 0.04, 0.12, "sine", 0.05); // C7
}

/** Soft whoosh as Kiki leaves the ground. */
export function playJump(): void {
  const ac = getCtx();
  if (!ac) return;
  sweep(ac, 420, 880, ac.currentTime, 0.14, 0.05);
}

/** Woody crash + cheer when a question gate bursts open. */
export function playGateOpen(): void {
  const ac = getCtx();
  if (!ac) return;
  const t = ac.currentTime;
  sweep(ac, 180, 60, t, 0.18, 0.14); // low wooden thump
  tone(ac, 659.25, t + 0.1, 0.16, "triangle", 0.12); // E5
  tone(ac, 783.99, t + 0.18, 0.16, "triangle", 0.12); // G5
  tone(ac, 1046.5, t + 0.26, 0.3, "triangle", 0.12); // C6
}
