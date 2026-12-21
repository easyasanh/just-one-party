// Lightweight Web Audio API sound effects (no external files required)

let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration, type = 'sine', gainVal = 0.09, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playCluePop() {
  playTone(587.33, 0.11, 'triangle', 0.07, 0);
  playTone(880, 0.12, 'sine', 0.06, 0.05);
}

export function playRevealFlip() {
  playTone(440, 0.12, 'triangle', 0.08, 0);
  playTone(554.37, 0.12, 'triangle', 0.08, 0.07);
  playTone(659.25, 0.18, 'sine', 0.09, 0.14);
}

export function playCorrect() {
  playTone(523.25, 0.14, 'triangle', 0.1, 0);
  playTone(659.25, 0.14, 'triangle', 0.1, 0.09);
  playTone(783.99, 0.16, 'triangle', 0.1, 0.18);
  playTone(1046.5, 0.35, 'sine', 0.11, 0.27);
}

export function playPass() {
  playTone(440, 0.14, 'sine', 0.07, 0);
  playTone(392, 0.22, 'sine', 0.07, 0.1);
}

export function playWrong() {
  playTone(260, 0.18, 'sawtooth', 0.06, 0);
  playTone(196, 0.32, 'sawtooth', 0.06, 0.14);
}

export function playCancelStamp() {
  playTone(220, 0.09, 'square', 0.05, 0);
  playTone(165, 0.12, 'triangle', 0.06, 0.04);
}
