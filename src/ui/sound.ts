export type Sound = "pull" | "tack" | "snap" | "thud" | "snip";

/** Each sound is worked out from noise and a few tones, so there is nothing to load. */
const LENGTH: Record<Sound, number> = { pull: 0.7, tack: 0.16, snap: 0.22, thud: 1.3, snip: 0.3 };

function wave(name: Sound, rate: number): Float32Array {
  const out = new Float32Array(Math.ceil(LENGTH[name] * rate));
  let low = 0, band = 0, soft = 0;
  let state = 7;
  const noise = () => ((state = Math.imul(state, 48271) % 2147483647) / 2147483647);
  const at = (t: number, start: number, fall: number) => t < start ? 0 : Math.exp(-(t - start) / fall);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate;
    const n = noise();
    low += (n - low) * 0.06;
    band += (n - band) * 0.45;
    const high = n - band;
    soft += (band - low - soft) * 0.5;
    const tone = (from: number, to: number, fall: number) => { phase += (2 * Math.PI * (to + (from - to) * Math.exp(-t / fall))) / rate; return Math.sin(phase); };
    if (name === "pull") {
      // A small pop, then paper moving through the air.
      out[i] = tone(420, 140, 0.02) * at(t, 0, 0.022) * 0.5
        + soft * 0.42 * Math.min(1, t / 0.05) * at(t, 0.05, 0.2) * (0.55 + 0.45 * Math.sin(2 * Math.PI * (17 - 9 * t) * t));
    } else if (name === "tack") {
      out[i] = tone(260, 170, 0.015) * at(t, 0, 0.03) * 0.6 + high * at(t, 0, 0.004) * 0.35;
    } else if (name === "snap") {
      out[i] = tone(760, 310, 0.03) * at(t, 0, 0.045) * 0.3 + high * at(t, 0, 0.008) * 0.5;
    } else if (name === "snip") {
      const ring = (f: number) => Math.sin(2 * Math.PI * f * t);
      out[i] = high * (at(t, 0, 0.03) * 0.25 + at(t, 0.09, 0.016) * 0.7) + (ring(3150) + ring(4720) * 0.7) * at(t, 0.09, 0.05) * 0.1;
    } else {
      // A heavy enamel plate on wood: a low knock, grit, and the plate ringing.
      const ring = (f: number, fall: number) => Math.sin(2 * Math.PI * f * t) * at(t, 0, fall);
      out[i] = tone(118, 52, 0.06) * at(t, 0, 0.16) * 0.95 + low * at(t, 0, 0.09) * 1.5
        + (ring(287, 0.34) * 0.5 + ring(641, 0.27) * 0.3 + ring(1013, 0.2) * 0.2 + ring(1732, 0.12) * 0.12) * 0.32
        + high * at(t, 0, 0.01) * 0.25 + low * at(t, 0.17, 0.05) * 0.5;
    }
  }
  return out;
}

let context: AudioContext | null = null;
const ready = new Map<Sound, AudioBuffer>();
let quiet = localStorage.getItem("quiet") === "1";

export const isQuiet = () => quiet;
export function setQuiet(next: boolean): void { quiet = next; localStorage.setItem("quiet", next ? "1" : "0"); }

export function play(name: Sound, volume = 1): void {
  if (quiet || !navigator.userActivation?.hasBeenActive) return;
  context ??= new AudioContext();
  let buffer = ready.get(name);
  if (!buffer) {
    const data = wave(name, context.sampleRate);
    buffer = context.createBuffer(1, data.length, context.sampleRate);
    buffer.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
    ready.set(name, buffer);
  }
  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 0.94 + Math.random() * 0.12;
  gain.gain.value = 0.5 * volume;
  source.connect(gain).connect(context.destination);
  source.start();
}

export { wave };
