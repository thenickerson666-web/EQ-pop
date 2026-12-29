// Draws the mixer on a 360x640 canvas
const screenCtx = document.getElementById('c').getContext('2d');
screenCtx.imageSmoothingEnabled = false;

const C = {
  bg: '#2a5fe8', lane: '#2554d4', bar: '#0d1a52', edge: '#2f57c9', ink: '#08081a',
  white: '#fffdf2', light: '#dbe6ff', yellow: '#ffd052', gold: '#c9932f',
  orange: '#ff5f36', red: '#b51d14', dark: '#7a0f1f', green: '#2fc46e', purple: '#2f2154', night: '#160d24',
};

let cfg = { artist: 'EQ', title: 'OVERDRIVE' };
let theme = {};
Promise.all([window.app.config(), window.app.theme()]).then(([c, t]) => {
  theme = t || {};
  cfg = theme.title ? { ...c, title: theme.title } : c;
  Object.assign(C, theme.colors);
  dancer.lights = theme.lights;
});

// devil horns: # outline, o skin, b wristband, w stud, k sleeve
const HORNS = [
  '..##........##..', '.#oo#......#oo#.', '.#oo#......#oo#.', '.#oo#......#oo#.', '.#oo#......#oo#.',
  '.#oo#......#oo#.', '.#oo#.####.#oo#.', '.#oo##oooo##oo#.', '.#oooo#oo#oooo#.', '.#oooo#oo#oooo#.',
  '.#ooo######ooo#.', '.#oo#oooooo#oo#.', '.#ooo######ooo#.', '..#oooooooooo#..', '...#oooooooo#...',
  '...##########...', '...#bbwbbwbb#...', '...#bbbbbbbb#...', '...##########...', '...#kkkkkkkk#...',
  '...#kkkkkkkk#...', '...#kkkkkkkk#...',
];
const SKIN = { '#': '#08081a', o: '#f0b58c', b: '#1a1a20', w: '#dfe2ee', k: '#101014' };
let hornsUp = 0; // 0 hidden .. 1 fully raised

function horns() {
  hornsUp += ((theme.horns && sound.mood === 'drop' ? 1 : 0) - hornsUp) * 0.25;
  if (hornsUp < 0.02) return;
  const size = 6;
  const y = 640 - hornsUp * (HORNS.length * size - 6) - sound.beat * 24;
  [6, 258].forEach((x, side) => {
    HORNS.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const ch = row[side ? row.length - 1 - c : c];
        if (ch !== '.') rect(x + c * size, y + r * size, size, size, SKIN[ch]);
      }
    });
  });
}

// pixel hearts floating up both sides during a drop: # outline, p pink, w shine
const HEART = ['.##...##.', '#pp#.#pp#', '#pwpp#pp#', '#pwppppp#', '#ppppppp#', '.#ppppp#.', '..#ppp#..', '...#p#...', '....#....'];
const PINK = { '#': '#1d0c2e', p: '#ff3f9e', w: '#fffafd' };
let heartsUp = 0;

function hearts(now) {
  heartsUp += ((theme.hearts && sound.mood === 'drop' ? 1 : 0) - heartsUp) * 0.1;
  if (heartsUp < 0.02) return;
  screenCtx.globalAlpha = Math.min(1, heartsUp);
  for (let i = 0; i < 8; i++) {
    const size = 3 + (i % 3) + (sound.beat > 0.6 ? 1 : 0); // they swell on the kick
    const rise = (now / (2600 + i * 230) + i * 0.37) % 1;
    const x = (i % 2 ? 300 : 26) + Math.sin(now / 400 + i * 2) * 14;
    const y = 610 - rise * 520;
    HEART.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] !== '.') rect(x + c * size, y + r * size, size, size, PINK[row[c]]);
      }
    });
  }
  screenCtx.globalAlpha = 1;
}

// idol concert penlights along the bottom: they come up on a drop and swing from side to side on the beat
const PENLIGHTS = ['#ff5a6e', '#7fe8ff', '#fff08a', '#ffffff'];
let penUp = 0;
let penSwing = 0;

function penlights() {
  penUp += ((theme.penlights && sound.mood === 'drop' ? 1 : 0) - penUp) * 0.15;
  if (penUp < 0.02) return;
  penSwing += ((sound.beats % 2 ? 1 : -1) - penSwing) * 0.2;
  [20, 62, 104, 256, 298, 340].forEach((x, i) => {
    const y = 640 + (1 - penUp) * 100 - (i % 2) * 14;
    const angle = penSwing * 0.45;
    const color = PENLIGHTS[i % PENLIGHTS.length];
    for (let d = 0; d < 84; d += 4) {
      const px = x + Math.sin(angle) * d;
      const py = y - Math.cos(angle) * d;
      if (d < 28) rect(px - 3, py - 2, 7, 6, C.ink); // the handle
      else {
        screenCtx.globalAlpha = 0.3;
        rect(px - 7, py - 3, 15, 8, color); // glow
        screenCtx.globalAlpha = 1;
        rect(px - 3, py - 2, 7, 6, color);
      }
    }
  });
}

// tracksuit stripes running up both edges during a drop, faster with every kick
let stripesUp = 0;
let stripesRun = 0;

function stripes() {
  stripesUp += ((theme.stripes && sound.mood === 'drop' ? 1 : 0) - stripesUp) * 0.15;
  if (stripesUp < 0.02) return;
  stripesRun = (stripesRun + 3 + sound.beat * 14) % 40;
  const shift = (1 - stripesUp) * 40;
  [4, 18, 330, 344].forEach((x) => {
    const at = x < 180 ? x - shift : x + shift;
    for (let y = 615 - stripesRun; y > 50; y -= 40) rect(at, y, 9, 30, C.white);
  });
}

document.getElementById('close').onclick = () => window.app.dismiss();
addEventListener('keydown', (e) => { if (e.key === 'Escape') window.app.dismiss(); });

const particles = [];
let step = 0;
let pos = 0; // frame position, fractional
let lastFrameAt = 0;
let lastBeats = 0;
let lastDrops = 0;
let flash = 0;
let interval = 460;
let lastBeatAt = 0;

function rect(x, y, w, h, color) {
  screenCtx.fillStyle = color;
  screenCtx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function box(x, y, w, h, fill, border = C.ink) {
  rect(x - 2, y - 2, w + 4, h + 4, border);
  rect(x, y, w, h, fill);
}

// segmented meter growing upwards from `bottom`
function meter(x, bottom, w, height, segment, hot) {
  for (let i = 0; i < Math.floor(height / segment); i++) {
    const y = bottom - (i + 1) * segment;
    const level = i * segment;
    const color = level > hot + 110 ? C.red : level > hot ? C.orange : i % 9 === 8 ? C.white : C.yellow;
    box(x, y + 2, w, segment - 3, color);
  }
}

function fader(x, label, value, rage) {
  const top = 135, bottom = 425;
  rect(x - 16, 84, 32, 531, C.lane);
  drawText(screenCtx, label, x - textWidth(label, 1) / 2, 94, 1, C.light);
  rect(x - 2, 106, 5, 5, value > 0.85 ? C.white : C.green);
  rect(x - 3, top, 6, bottom - top, C.ink);
  // cap stays low when calm and climbs as the track heats up
  const cap = bottom - 40 - rage * 170 - value * 40;
  meter(x - 9, bottom, 18, Math.max(0, (bottom - cap) * (0.25 + 0.75 * value) * Math.min(1, rage * 2 + value)), 14,
    190 - rage * 70);
  box(x - 12, cap - 4, 24, 9, value > 0.85 ? C.white : '#c9c9d2');
  rect(x - 8, cap, 16, 2, C.ink);
}

// rotary knob for one slice of the mids
function knob(x, y, value, label) {
  const angle = (0.75 + value * 1.5) * Math.PI;
  for (let i = 0; i <= 8; i++) {
    const a = (0.75 + i * 0.1875) * Math.PI;
    const lit = i / 8 <= value;
    rect(x + Math.cos(a) * 15 - 1, y + Math.sin(a) * 15 - 1, 3, 3, lit ? (i > 5 ? C.orange : C.yellow) : C.bar);
  }
  for (let r = -10; r < 10; r += 2) {
    const half = Math.round(Math.sqrt(100 - (r + 1) * (r + 1)) / 2) * 2;
    rect(x - half - 1, y + r + 1, half * 2 + 2, 2, C.ink);
    rect(x - half, y + r, half * 2, 2, r < -2 ? C.white : '#a7abc4');
  }
  for (let d = 2; d <= 9; d++) rect(x + Math.cos(angle) * d - 1, y + Math.sin(angle) * d - 1, 3, 3, C.ink);
  drawText(screenCtx, label, x - textWidth(label, 1) / 2, y + 21, 1, C.light);
}

function spectrum() {
  box(8, 6, 344, 42, C.night, C.edge);
  sound.spectrum.forEach((v, i) => {
    const x = 12 + i * 10.5;
    for (let s = 0; s < Math.round(v * 9); s++) {
      rect(x, 43 - s * 4, 9, 3, s > 6 ? C.orange : s > 4 ? C.white : C.yellow);
    }
  });
}

// oscilloscope, triggered on a rising zero crossing so the wave stands still
function scope(x, y, w, h) {
  box(x, y, w, h, C.night, C.edge);
  const data = sound.wave;
  let from = 1;
  while (from < 1000 && !(data[from - 1] < 0 && data[from] >= 0)) from++;
  let prev = y + h / 2;
  for (let i = 0; i < w; i += 2) {
    const v = Math.max(-1, Math.min(1, data[from + i * 8] * sound.waveGain));
    const py = y + h / 2 - v * (h / 2 - 3);
    rect(x + i, Math.min(prev, py), 2, Math.abs(py - prev) + 2, C.green);
    prev = py;
  }
}

// static CRT overlay: scanlines and darkened corners
const overlay = document.createElement('canvas');
overlay.width = 360;
overlay.height = 640;
{
  const o = overlay.getContext('2d');
  o.fillStyle = 'rgba(0,0,20,0.14)';
  for (let y = 0; y < 640; y += 3) o.fillRect(0, y, 360, 1);
  const g = o.createRadialGradient(180, 320, 180, 180, 320, 390);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(0,0,30,0.45)');
  o.fillStyle = g;
  o.fillRect(0, 0, 360, 640);
}

function topBar(playing) {
  rect(0, 52, 360, 32, C.bar);
  rect(0, 52, 360, 2, C.ink);
  [24, 52, 80].forEach((x) => box(x, 61, 20, 15, C.ink, C.edge));
  screenCtx.fillStyle = playing ? C.yellow : C.gold;
  screenCtx.beginPath();
  screenCtx.moveTo(31, 63); screenCtx.lineTo(40, 68.5); screenCtx.lineTo(31, 74);
  screenCtx.fill();
  rect(58, 65, 8, 8, C.light);
  rect(86, 65, 8, 8, C.orange);
  box(116, 61, 70, 15, C.ink, C.edge);
  const bar = String(Math.floor(sound.beats / 4) + 1).padStart(3, '0');
  drawText(screenCtx, `${bar}:${(sound.beats % 4) + 1}`, 122, 62, 2, C.yellow);
  const label = { calm: 'MIXER', build: 'BUILD', drop: 'DROP!' }[sound.mood];
  drawText(screenCtx, label, 198, 62, 2, { calm: '#4c7cf0', build: C.yellow, drop: C.orange }[sound.mood]);
  const artist = String(cfg.artist).slice(0, 7);
  drawText(screenCtx, artist, 350 - textWidth(artist, 2), 62, 2, C.light);
}

function bottomBar() {
  rect(0, 615, 360, 25, C.bar);
  rect(0, 615, 360, 2, C.edge);
  box(8, 621, 52, 14, C.bar, C.edge);
  rect(14, 623, 3, 11, C.yellow);
  rect(11, 626, 9, 3, C.yellow);
  drawText(screenCtx, 'START', 24, 625, 1, C.light);
  box(68, 621, 92, 14, C.bar, C.edge);
  drawText(screenCtx, `${String(cfg.title).replace(/ /g, '_').slice(0, 10)}.FLP`, 73, 625, 1, C.light);
  box(311, 621, 42, 14, C.bar, C.edge);
  const now = new Date();
  drawText(screenCtx, now.toTimeString().slice(0, 5), 317, 625, 1, C.light);
}

function dancerWindow(y, rage) {
  const x = 98, w = 164, h = 262;
  const hot = rage > 0.55;
  const flash = sound.beat > 0.75;
  rect(x + 6, y + 6, w, h, '#1d44ad');
  if (hot) box(x - 3, y - 3, w + 6, h + 6, C.orange, C.orange);
  box(x, y, w, h, C.night);
  const head = flash ? C.white : hot ? C.red : C.gold;
  rect(x + 3, y + 3, w - 6, 18, head);
  box(x + 8, y + 7, 10, 10, '#c9c9d2');
  drawText(screenCtx, 'X', x + 11, y + 9, 1, C.ink);
  const title = String(cfg.title).slice(0, 11);
  drawText(screenCtx, title, x + w - 10 - textWidth(title, 2), y + 5, 2, flash || !hot ? C.ink : C.white);

  screenCtx.save();
  screenCtx.beginPath();
  screenCtx.rect(x + 3, y + 23, w - 6, h - 26);
  screenCtx.clip();
  screenCtx.fillStyle = C.purple;
  screenCtx.beginPath();
  screenCtx.roundRect(x + 16, y + 40, w - 32, h, [66, 66, 0, 0]);
  screenCtx.fill();
  rect(x + 3, y + h - 17, w - 6, 14, '#4d3a80');
  rect(x + 40, y + h - 14, w - 80, 5, C.night);
  drawDancer(screenCtx, step, rage, x + w / 2, y + h - 11, 210, pos / dancer.perBeat);
  screenCtx.restore();
}

function frame(now) {
  requestAnimationFrame(frame);
  const { rage, beat } = sound;

  // dance frames run with the tempo and snap to the grid on every kick
  const dt = Math.min(100, now - lastFrameAt);
  lastFrameAt = now;
  const per = dancer.perBeat;
  // no kick to follow (a break, a quiet intro): a metronome keeps the last tempo and she taps along
  dancer.idle = !sound.playing || now - lastBeatAt > interval * 1.5;
  dancer.beat = (now - lastBeatAt) / interval;
  if (dancer.idle) dancer.idleBeats += dt / interval;
  else pos += dt * per / interval;
  if (sound.beats !== lastBeats) {
    if (now - lastBeatAt > 270 && now - lastBeatAt < 1000) interval = interval * 0.7 + (now - lastBeatAt) * 0.3;
    lastBeatAt = now;
    lastBeats = sound.beats;
    pos = Math.round(pos / per) * per;
    const count = Math.round(rage * rage * 22);
    for (let i = 0; i < count; i++) {
      particles.push({
        x: 180 + (Math.random() - 0.5) * 260, y: 240 + Math.random() * 180,
        vx: (Math.random() - 0.5) * 5, vy: -Math.random() * 4, life: 1,
        color: [C.white, C.yellow, C.orange][i % 3],
      });
    }
  }
  // eased inside each beat: the pose on the kick is held longer, the transition after it is quick
  const whole = Math.floor(pos / per);
  step = Math.floor((whole + Math.pow(pos / per - whole, 1.6)) * per);

  if (sound.drops !== lastDrops) {
    lastDrops = sound.drops;
    flash = 1;
    for (let i = 0; i < 70; i++) {
      particles.push({
        x: 180, y: 300, vx: (Math.random() - 0.5) * 14, vy: (Math.random() - 0.7) * 12, life: 1,
        color: [C.white, C.yellow, C.orange][i % 3],
      });
    }
  }

  screenCtx.setTransform(1, 0, 0, 1, 0, 0);
  rect(0, 0, 360, 640, C.bg);
  // shake comes from the low end only
  const shake = Math.pow(sound.low, 3) * rage * 9 + beat * rage * 4;
  screenCtx.translate(Math.round((Math.random() - 0.5) * shake), Math.round((Math.random() - 0.5) * shake));

  fader(44, 'KICK', sound.kick, rage);
  fader(76, 'CLAP', sound.clap, rage);
  fader(284, 'BASS', sound.bass, rage);
  fader(316, 'SYN', sound.syn, rage);
  [[44, '450'], [76, '900'], [284, '1K8'], [316, '3K5']].forEach(([x, label], i) => knob(x, 462, sound.mids[i], label));
  scope(226, 520, 124, 62);

  // CLIP lamp gets crushed by the window when the track peaks
  const clipping = rage > 0.6 && beat > 0.4;
  box(92, 88, 176, 38, clipping ? C.red : C.dark);
  rect(92, 124, 176, 2, clipping ? C.white : C.orange);
  drawText(screenCtx, 'CLIP', 180 - textWidth('CLIP', 3) / 2, 97, 3, clipping ? C.white : C.orange);

  const windowY = 215 - rage * 128 - sound.low * sound.low * 8 - beat * 8;
  rect(178, 128, 4, Math.max(0, windowY - 128), C.ink);
  meter(152, 615, 56, 615 - (windowY + 262) + 14 * sound.master, 13, 250 - rage * 120);
  dancerWindow(windowY, rage);

  const db = Math.round(-23 + rage * 50);
  const label = `${db > 0 ? '+' : ''}${db}`;
  const color = db > 0 ? C.orange : db > -12 ? C.white : C.yellow;
  drawText(screenCtx, label, 34, 548, 3, C.ink);
  drawText(screenCtx, label, 32, 546, 3, color);
  drawText(screenCtx, 'DB', 36 + textWidth(label, 3), 553, 2, color);

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx; p.y += p.vy; p.vy += 0.15; p.life -= 0.02;
    if (p.life <= 0) particles.splice(i, 1);
    else rect(p.x, p.y, 4, 4, p.color);
  }

  // sparks come from the highs
  if (sound.high > 0.55 && particles.length < 120) {
    particles.push({
      x: Math.random() * 360, y: 90 + Math.random() * 420, vx: 0, vy: -0.6,
      life: 0.35, color: Math.random() < 0.5 ? C.white : C.yellow,
    });
  }

  screenCtx.setTransform(1, 0, 0, 1, 0, 0);
  // hard low hits split the picture
  const split = Math.round(beat * Math.max(0, rage - 0.5) * 12);
  if (split > 0) {
    screenCtx.globalCompositeOperation = 'screen';
    screenCtx.globalAlpha = 0.22;
    screenCtx.drawImage(screenCtx.canvas, split, 0);
    screenCtx.drawImage(screenCtx.canvas, -split, 0);
    screenCtx.globalAlpha = 1;
    screenCtx.globalCompositeOperation = 'source-over';
  }
  rect(0, 0, 360, 52, C.bg);
  spectrum();
  topBar(sound.playing);
  horns();
  hearts(now);
  penlights();
  stripes();
  bottomBar();
  if (flash > 0.02) {
    screenCtx.globalAlpha = flash * 0.7;
    rect(0, 0, 360, 640, C.white);
    screenCtx.globalAlpha = 1;
    flash *= 0.85;
  }
  screenCtx.drawImage(overlay, 0, 0);
}

requestAnimationFrame(frame);
