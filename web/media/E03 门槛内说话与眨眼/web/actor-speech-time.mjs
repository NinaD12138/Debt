export const duration = 3.8;

// Each entry is one syllable: onset, duration, stress. The gaps separate three phrases.
const syllables = [
  [0.25, 0.22, 0.60], [0.44, 0.36, 0.97],
  [1.06, 0.26, 0.69], [1.25, 0.21, 0.54], [1.42, 0.30, 0.94],
  [1.66, 0.20, 0.57], [1.80, 0.37, 1.00],
  [2.47, 0.28, 0.84], [2.68, 0.23, 0.63], [2.85, 0.23, 0.69], [3.01, 0.38, 0.91]
];

function clamp(value) { return Math.max(0, Math.min(1, value)); }
function smooth(value) { const x = clamp(value); return x * x * (3 - 2 * x); }

export function demoLevel(seconds) {
  let level = 0;
  for (const [onset, length, stress] of syllables) {
    const beat = (seconds-onset)/length;
    if (beat <= 0 || beat >= 1) continue;
    const attack = smooth(beat/0.24);
    const tail = 1-smooth((beat-0.38)/0.62);
    level = Math.max(level, stress * attack * tail);
  }
  return level;
}

export function createSpeechMeter(analyser) {
  analyser.fftSize = 1024;
  const samples = new Float32Array(analyser.fftSize);
  let level = 0, last = 0;
  return function readLevel() {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for(const sample of samples)sum += sample*sample;
    const rms = Math.sqrt(sum/samples.length);
    const target = clamp((rms-0.014)/0.14);
    const now = analyser.context.currentTime;
    const dt = last ? Math.min(0.25, Math.max(0,now-last)) : 1/60;
    last = now;
    const smoothing = target>level ? 0.022 : 0.052;
    level += (target-level)*(1-Math.exp(-dt/smoothing));
    if(level<0.012 && target===0)level=0;
    return level;
  };
}
