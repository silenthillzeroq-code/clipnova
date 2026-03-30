/**
 * ClipNova synthesized notification sounds — brutalist/terminal aesthetic.
 * Uses Web Audio API oscillators. Zero external files.
 */

let ctx: AudioContext | null = null;

function getCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
  }
  return ctx;
}

let globalEnabled = false;
let globalVolume = 0.5;

export function setSoundEnabled(enabled: boolean): void {
  globalEnabled = enabled;
}

export function setSoundVolume(volume: number): void {
  globalVolume = Math.max(0, Math.min(1, volume));
}

export function isSoundEnabled(): boolean {
  return globalEnabled;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'square',
  volume?: number,
): void {
  if (!globalEnabled) return;
  const ac = getCtx();
  const vol = volume ?? globalVolume;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  gain.gain.setValueAtTime(vol * 0.15, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(ac.currentTime);
  osc.stop(ac.currentTime + duration);
}

function playSweep(
  startFreq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType = 'square',
  volume?: number,
): void {
  if (!globalEnabled) return;
  const ac = getCtx();
  const vol = volume ?? globalVolume;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, ac.currentTime);
  osc.frequency.linearRampToValueAtTime(endFreq, ac.currentTime + duration);
  gain.gain.setValueAtTime(vol * 0.15, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(ac.currentTime);
  osc.stop(ac.currentTime + duration);
}

/** Short digital click — 5ms square pulse at 1200Hz */
export function playClickSound(volume?: number): void {
  playTone(1200, 0.005, 'square', volume);
}

/** Copy sound — dual tone 880Hz→1320Hz, 60ms terminal beep */
export function playCopySound(volume?: number): void {
  playSweep(880, 1320, 0.06, 'square', volume);
}

/** Paste sound — descending sweep 1320Hz→660Hz, 50ms */
export function playPasteSound(volume?: number): void {
  playSweep(1320, 660, 0.05, 'square', volume);
}

/** Error buzz — low 220Hz, 80ms */
export function playErrorSound(volume?: number): void {
  playTone(220, 0.08, 'sawtooth', volume);
}

/** Success chirp — ascending 440→880Hz, 70ms */
export function playSuccessSound(volume?: number): void {
  playSweep(440, 880, 0.07, 'square', volume);
}

/** Preview: plays the copy sound at the given volume regardless of global enabled state */
export function previewCopySound(volume: number): void {
  const ac = getCtx();
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(880, ac.currentTime);
  osc.frequency.linearRampToValueAtTime(1320, ac.currentTime + 0.06);
  gain.gain.setValueAtTime(volume * 0.15, ac.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + 0.06);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(ac.currentTime);
  osc.stop(ac.currentTime + 0.06);
}
