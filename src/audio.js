// Listens to system audio and turns it into levels, beats and "rage" (how hard the track is going)
const BANDS = { kick: [30, 120], bass: [120, 350], syn: [500, 2000], clap: [2000, 7000] };

const sound = {
  kick: 0, clap: 0, bass: 0, syn: 0, master: 0,
  rage: 0, beat: 0, beats: 0, playing: false, mood: 'calm', drops: 0,
  low: 0, high: 0, mids: [0, 0, 0, 0],
  spectrum: new Array(32).fill(0), wave: new Float32Array(2048), waveGain: 1,
};

let ctxAudio, analyser, freq, wave;

async function start(demo) {
  ctxAudio = new AudioContext();
  analyser = ctxAudio.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.35;
  freq = new Float32Array(analyser.frequencyBinCount);
  wave = new Float32Array(analyser.fftSize);

  // a silent source keeps the analyser running when a captured app sends nothing
  const silence = ctxAudio.createConstantSource();
  silence.offset.value = 0;
  silence.connect(analyser);
  silence.start();
  if (demo) playDemo(ctxAudio, analyser);
  else window.app.pcm(feed);
  await ctxAudio.resume();
  setInterval(analyse, 16);
}

// plays captured samples into the analyser only (never to the speakers)
const playAt = []; // one queue per captured app, the analyser mixes them
function feed(id, rate, bytes) {
  const samples = new Float32Array(bytes.slice().buffer);
  const buffer = ctxAudio.createBuffer(1, samples.length, rate);
  buffer.copyToChannel(samples, 0);
  const source = ctxAudio.createBufferSource();
  source.buffer = buffer;
  source.connect(analyser);
  const now = ctxAudio.currentTime;
  let at = playAt[id] || 0;
  if (at < now || at > now + 0.2) at = now + 0.04; // underrun or drifted too far
  source.start(at);
  playAt[id] = at + buffer.duration;
}

const MIDS = [[300, 600], [600, 1200], [1200, 2400], [2400, 5000]];
const peaks = { kick: 1e-6, clap: 1e-6, bass: 1e-6, syn: 1e-6, low: 1e-6, high: 1e-6, mid: [1e-6, 1e-6, 1e-6, 1e-6] };
let specPeak = -30;
let wavePeak = 0.05;

// level of a band against its own recent peak (0..1)
function follow(store, key, range, audible) {
  const p = bandPower(range);
  store[key] = Math.max(p, store[key] * 0.997, 1e-5);
  return audible ? Math.pow(p / store[key], 0.8) : 0;
}

// 32 log-spaced bars for the analyser and the raw wave for the scope
function analyseShape(audible) {
  const step = ctxAudio.sampleRate / analyser.fftSize;
  let top = -90;
  for (let i = 0; i < 32; i++) {
    const from = 35 * Math.pow(400, i / 32);
    const to = 35 * Math.pow(400, (i + 1) / 32);
    let db = -120;
    for (let b = Math.floor(from / step); b <= Math.ceil(to / step); b++) db = Math.max(db, freq[b]);
    db += i * 0.45; // highs carry less energy, tilt them up
    top = Math.max(top, db);
    const v = audible ? Math.min(1, Math.max(0, (db - specPeak + 42) / 42)) : 0;
    sound.spectrum[i] = v > sound.spectrum[i] ? v : Math.max(v, sound.spectrum[i] - 0.035);
  }
  specPeak = Math.max(top, specPeak - 0.05, -55);
  sound.wave.set(wave);
  let amp = 0;
  for (const v of wave) amp = Math.max(amp, Math.abs(v));
  wavePeak = Math.max(amp, wavePeak * 0.995, 0.03);
  sound.waveGain = 1 / wavePeak;
}
let loudPeak = 0.02;
let shortLoud = 0;
const readMood = createMood();
let buildSince = 0;
let kickAvg = 0;
let lastBeat = 0;
let soundSince = 0;
let lastSound = 0;
let beatTimes = [];
let options = { showAfterSec: 1.2, hideAfterSec: 4 };
window.app.config().then((c) => { options = c; });

function bandPower([from, to]) {
  const step = ctxAudio.sampleRate / analyser.fftSize;
  const a = Math.max(1, Math.floor(from / step));
  const b = Math.ceil(to / step);
  let sum = 0;
  for (let i = a; i <= b; i++) sum += Math.pow(10, freq[i] / 10);
  return Math.sqrt(sum / (b - a + 1));
}

function energy(from, to) {
  const step = ctxAudio.sampleRate / analyser.fftSize;
  let sum = 0;
  for (let i = Math.max(1, Math.floor(from / step)); i <= Math.ceil(to / step); i++) sum += Math.pow(10, freq[i] / 10);
  return sum;
}

function analyse() {
  const now = performance.now();
  analyser.getFloatFrequencyData(freq);
  analyser.getFloatTimeDomainData(wave);
  let sq = 0;
  for (const v of wave) sq += v * v;
  const rms = Math.sqrt(sq / wave.length);
  const audible = rms > 0.0005; // quiet players are still music

  // show after sustained sound (so a notification ping does not pop the window), hide after silence
  if (audible) {
    if (!soundSince || now - lastSound > 600) soundSince = now;
    lastSound = now;
  }
  const playing = sound.playing
    ? now - lastSound < options.hideAfterSec * 1000
    : audible && now - soundSince > options.showAfterSec * 1000;
  if (playing !== sound.playing) {
    sound.playing = playing;
    window.app.sound(playing);
    console.log(playing ? 'музыка играет' : 'тишина');
    if (!playing) { sound.beats = 0; beatTimes = []; loudPeak = 0.02; }
  }

  // every band is measured against its own recent peak, so any volume looks the same
  for (const name of Object.keys(BANDS)) {
    const v = follow(peaks, name, BANDS[name], audible);
    sound[name] = v > sound[name] ? v : sound[name] * 0.88;
  }

  const low = follow(peaks, 'low', [30, 150], audible);
  sound.low = low > sound.low ? low : sound.low * 0.85;
  const high = follow(peaks, 'high', [5000, 14000], audible);
  sound.high = high > sound.high ? high : sound.high * 0.82;
  MIDS.forEach((range, i) => {
    const v = follow(peaks.mid, i, range, audible);
    sound.mids[i] += (v - sound.mids[i]) * (v > sound.mids[i] ? 0.4 : 0.1);
  });
  analyseShape(audible);

  const kickNow = audible ? bandPower(BANDS.kick) : 0;
  const kick = kickNow > kickAvg * 1.45 && kickNow > peaks.kick * 0.35 && now - lastBeat > 260;
  if (kick) {
    lastBeat = now;
    sound.beat = 1;
    sound.beats++;
    beatTimes.push(now);
  }
  kickAvg = kickAvg * 0.9 + kickNow * 0.1;
  sound.beat *= 0.9;
  beatTimes = beatTimes.filter((t) => now - t < 4000);

  // loudness of the last ~half second against the loudest such stretch heard recently
  shortLoud = shortLoud * 0.99 + rms * 0.01;
  loudPeak = Math.max(shortLoud, loudPeak * 0.9996, 0.02);
  const loudness = Math.min(1, Math.max(0, (shortLoud / loudPeak - 0.35) / 0.45));
  const density = Math.min(1, beatTimes.length / 8); // 8 kicks in 4 s = 120 BPM
  const mood = readMood({
    now, kick, kicks: beatTimes.length, audible: now - lastSound < 300,
    low: energy(30, 150), mid: energy(150, 2000), high: energy(2000, 12000), all: energy(30, 14000),
  });
  if (mood !== sound.mood) {
    if (mood === 'drop') { sound.drops++; sound.rage = Math.max(sound.rage, 0.78); }
    if (mood === 'build') buildSince = now;
    sound.mood = mood;
    console.log(`настроение: ${mood}`);
  }
  // how hard everything goes: the part of the track decides the range, loudness moves inside it
  let target = Math.min(0.4, loudness * (0.2 + 0.25 * density));
  if (mood === 'build') target = Math.min(0.65, 0.3 + (now - buildSince) / 8000 * 0.35);
  if (mood === 'drop') target = 0.75 + 0.25 * loudness;
  sound.rage += (target - sound.rage) * (target < sound.rage - 0.35 ? 0.03 : 0.012);
  sound.master = Math.max(Math.min(1, rms / (loudPeak * 2)), sound.master * 0.92);
}

// --demo: a synthetic track with an intro, a build-up, a drop and a break
function playDemo(ac, out) {
  const gain = ac.createGain();
  gain.gain.value = 0.4;
  gain.connect(out);
  const noise = ac.createBuffer(1, ac.sampleRate / 5, ac.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);

  const hit = (t, type, from, to, len, vol) => {
    const osc = ac.createOscillator();
    const env = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + len);
    env.gain.setValueAtTime(vol, t);
    env.gain.exponentialRampToValueAtTime(0.001, t + len);
    osc.connect(env).connect(gain);
    osc.start(t);
    osc.stop(t + len);
  };
  const snare = (t, vol) => {
    const src = ac.createBufferSource();
    const env = ac.createGain();
    env.gain.value = vol;
    src.buffer = noise;
    src.connect(env).connect(gain);
    src.start(t);
  };
  const beat = 60 / 130;
  let next = ac.currentTime + 0.1;
  let n = 0;
  setInterval(() => {
    while (next < ac.currentTime + 0.3) {
      const k = n % 64; // 0-15 intro, 16-31 build, 32-55 drop, 56-63 break
      if (k < 16 || k >= 56) {
        hit(next, 'triangle', 440 + (k % 4) * 55, 430, 0.4, 0.3);
      } else if (k < 32) {
        const rise = (k - 16) / 16;
        for (let i = 0; i < 4; i++) snare(next + i * beat / 4, 0.1 + rise * 0.5);
        hit(next, 'sawtooth', 500 + rise * 2500, 600 + rise * 2500, beat, 0.15);
      } else {
        hit(next, 'sine', 120, 45, 0.3, 1);
        hit(next + beat / 2, 'sine', 55, 50, 0.22, 0.8);
        hit(next + beat / 4, 'square', 900 + (n % 4) * 150, 880, 0.1, 0.08);
        if (n % 2) snare(next, 0.25);
      }
      next += beat;
      n++;
    }
  }, 50);
}
