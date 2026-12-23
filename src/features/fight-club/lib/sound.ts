/** Small fight sounds made on the spot, so there is nothing to download. */
let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(v: boolean) { muted = v; }

function audio(): AudioContext | null {
  if (muted || typeof AudioContext === 'undefined') return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'sine', delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + seconds);
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + seconds);
}

function noise(seconds: number, volume: number, pitch: number) {
  const a = audio();
  if (!a) return;
  const buffer = a.createBuffer(1, Math.ceil(a.sampleRate * seconds), a.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buffer;
  f.type = 'bandpass';
  f.frequency.value = pitch;
  g.gain.value = volume;
  s.connect(f).connect(g).connect(a.destination);
  s.start();
}

export const sound = {
  punch() { noise(0.09, 0.7, 900); tone(170, 60, 0.12, 0.35); },
  kick() { noise(0.16, 0.8, 500); tone(130, 38, 0.24, 0.55); },
  block() { tone(900, 520, 0.12, 0.13, 'square'); noise(0.06, 0.35, 2600); },
  dodge() { noise(0.18, 0.22, 1600); },
  bell() { tone(880, 870, 0.9, 0.16); tone(1320, 1310, 0.6, 0.07); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 0.12, 'triangle', i * 0.11)); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, f * 0.97, 0.3, 0.12, 'triangle', i * 0.16)); },
};
