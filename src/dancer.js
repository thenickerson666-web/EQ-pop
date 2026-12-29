// Cuts ChatGPT sprite sheets from dancer/ into frames: removes the flat background and aligns by the feet
const dancer = { calm: [], hard: [], ready: false, hot: false, perBeat: 2, idle: false, idleBeats: 0, beat: 0, tap: null };

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('картинка не читается'));
    img.src = url;
  });
}

function removeBackground(data) {
  if (data[3] < 20) return; // already transparent
  const [r, g, b] = data;
  for (let i = 0; i < data.length; i += 4) {
    const dist = Math.hypot(data[i] - r, data[i + 1] - g, data[i + 2] - b);
    const greenish = g > 180 && r < 100 && data[i + 1] > data[i] * 1.5 && data[i + 1] > data[i + 2] * 1.5;
    if (dist < 110 || greenish) data[i + 3] = 0;
  }
}

function cutCell(img, sx, sy, w, h, mayHavePole) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h);
  removeBackground(pixels.data);
  ctx.putImageData(pixels, 0, 0);

  let left = w, right = 0, top = h, bottom = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (pixels.data[(y * w + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  if (right <= left || bottom <= top) return null;

  // a pole must stand still: a column solid from the very top of the cell to the very bottom.
  // A tall figure can fill most of a column too, so touching both edges is required.
  const solidAt = (x, y) => pixels.data[(y * w + x) * 4 + 3] >= 128;
  const edge = Math.ceil(h * 0.015);
  let pole = -1, solid = h * 0.95;
  for (let x = left; mayHavePole && x <= right; x++) {
    let count = 0, atTop = false, atBottom = false;
    for (let y = 0; y < h; y++) {
      if (!solidAt(x, y)) continue;
      count++;
      if (y < edge) atTop = true;
      if (y >= h - edge) atBottom = true;
    }
    if (atTop && atBottom && count > solid) { solid = count; pole = x; }
  }
  if (pole >= 0) {
    return { canvas, left, top, width: right - left + 1, height: bottom - top + 1, anchor: pole - left, lift: 0, pole: true };
  }

  // centre on the body: the median of the waist and hips ignores hair, stretched arms and kicks
  const columns = new Array(w).fill(0);
  let total = 0;
  for (let y = Math.floor(top + (bottom - top) * 0.35); y <= top + (bottom - top) * 0.6; y++) {
    for (let x = left; x <= right; x++) {
      if (pixels.data[(y * w + x) * 4 + 3] >= 128) { columns[x]++; total++; }
    }
  }
  let middle = left;
  for (let seen = 0; middle < right && seen + columns[middle] < total / 2; middle++) seen += columns[middle];
  return { canvas, left, top, width: right - left + 1, height: bottom - top + 1, anchor: middle - left, lift: 0 };
}

async function loadDancer() {
  const mids = {}; // in-between frames by the name of the sheet they belong to
  const sheets = {};
  // a sheet drawn smaller or bigger than the rest is corrected in theme.json: "scale": { "hard_a": 1.25 }
  const scale = (await window.app.theme())?.scale || {};
  for (const { name, url } of await window.app.sheets()) {
    try {
      const img = await loadImage(url);
      const grid = name.match(/(\d+)x(\d+)\.\w+$/);
      const cols = grid ? Number(grid[1]) : 4;
      const rows = grid ? Number(grid[2]) : 2;
      const w = Math.floor(img.width / cols);
      const h = Math.floor(img.height / rows);
      const cut = (mayHavePole) => {
        const all = [];
        for (let row = 0; row < rows; row++) {
          const line = [];
          for (let col = 0; col < cols; col++) {
            const frame = cutCell(img, col * w, row * h, w, h, mayHavePole);
            if (frame) line.push(frame);
          }
          // one floor per row, so that jumps stay in the air
          const floor = Math.max(...line.map((f) => f.top + f.height));
          line.forEach((f) => { f.lift = floor - f.top - f.height; });
          all.push(...line);
        }
        return all;
      };
      let frames = cut(true);
      // a pole is in every frame of its sheet or it is not a pole
      if (!frames.every((f) => f.pole)) frames = cut(false);
      if (!frames.length) continue;
      const key = name.toLowerCase().replace(/(_\d+x\d+)?\.\w+$/, '');
      if (key.endsWith('_mid')) mids[key.slice(0, -4)] = frames;
      else if (key.startsWith('idle')) dancer.tap = frames; // foot tapping, one sheet lasts 4 beats
      else sheets[key] = frames;
    } catch (e) {
      console.error(`dancer/${name}: ${e.message}`);
    }
  }
  for (const [key, frames] of Object.entries(sheets)) {
    const mid = mids[key];
    const full = mid ? frames.flatMap((f, i) => (mid[i] ? [f, mid[i]] : [f])) : frames;
    full.key = key;
    full.forEach((f) => { f.scale = scale[key] || 1; });
    (key.startsWith('calm') ? dancer.calm : dancer.hard).push(full);
  }
  // one scale for every sheet, so she never changes size between poses
  dancer.tallest = Math.max(0, ...dancer.calm.concat(dancer.hard, dancer.tap ? [dancer.tap] : []).flat().map((f) => (f.height + f.lift) * (f.scale || 1)));
  dancer.ready = dancer.tallest > 0;
}

// order of moves in a drop: opens with the jump; sheets not listed here follow after
const CHOREO = ['hard_c', 'hard_a', 'hard_d', 'hard_b'];
const PHRASE = 8; // beats per move

const stage = { drops: -1, from: 0, trail: [], key: '' };

function tinted(f, color) {
  f.tints = f.tints || {};
  if (!f.tints[color]) {
    const c = document.createElement('canvas');
    c.width = f.canvas.width;
    c.height = f.canvas.height;
    const g = c.getContext('2d');
    g.drawImage(f.canvas, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, c.width, c.height);
    f.tints[color] = c;
  }
  return f.tints[color];
}

function spotlights(ctx, x, floor, height, time) {
  const colors = dancer.lights || (dancer.hot ? ['#ff2d6f', '#ffd052', '#4c7cf0'] : ['#4c7cf0', '#8a5cff']);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  colors.forEach((color, i) => {
    const swing = Math.sin(time / (dancer.hot ? 420 : 1400) + i * 2.1) * 70;
    ctx.globalAlpha = 0.08 + sound.beat * (dancer.hot ? 0.16 : 0.04);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + (i - (colors.length - 1) / 2) * 56, floor - height - 40);
    ctx.lineTo(x + swing - 32, floor);
    ctx.lineTo(x + swing + 32, floor);
    ctx.fill();
  });
  ctx.restore();
}

// beats = whole and fractional beats since the music started, drives all the body motion
function drawDancer(ctx, step, rage, x, floor, height, beats) {
  const time = performance.now();
  dancer.hot = sound.mood === 'drop'; // the hard set belongs to the drop
  spotlights(ctx, x, floor, height, time);
  if (!dancer.ready) { drawStandIn(ctx, step, rage, x, floor, height); return; }

  if (stage.drops !== sound.drops) { stage.drops = sound.drops; stage.from = sound.beats; }
  const set = dancer.hot ? dancer.hard : dancer.calm;
  const sheets = (set.length ? set : dancer.hard.concat(dancer.calm)).slice().sort((a, b) => {
    const rank = (s) => (CHOREO.indexOf(s.key) + 1) || CHOREO.length + 1;
    return rank(a) - rank(b);
  });
  // time without kicks counts too, so a long break does not loop one move
  const since = Math.max(0, sound.beats + Math.floor(dancer.idleBeats) - (dancer.hot ? stage.from : 0));
  const phrase = Math.floor(since / PHRASE);
  const all = sheets[phrase % sheets.length];
  const mirrored = Math.floor(phrase / sheets.length) % 2 === 1;
  if (all.key !== stage.key) { stage.key = all.key; stage.trail = []; }
  dancer.perBeat = all.length >= 16 ? 4 : 2;
  // tapping: its own sheet if there is one, otherwise two poses of the current move, one per beat
  const tapping = dancer.idle && sound.playing && !dancer.hot;
  const pose = Math.floor(dancer.beat);
  let f = all[step % all.length];
  if (tapping) {
    f = dancer.tap ? dancer.tap[Math.floor(dancer.beat * dancer.tap.length / 4) % dancer.tap.length]
      : all[(pose % 2) * (all.length >= 16 ? 2 : 1) % all.length];
  }

  // continuous motion between the drawn frames
  const wild = f.pole || tapping ? 0 : dancer.hot ? 1 : 0.35; // swaying would drag the pole along
  const hop = Math.abs(Math.sin(beats * Math.PI)) * 7 * wild;
  const sway = Math.sin(beats * Math.PI / 2) * 9 * wild;
  // the tap itself: a quick dip on the beat, the head nodding to one side and the other
  const tap = tapping ? Math.max(0, 1 - (dancer.beat % 1) * 3) : 0;
  const lean = Math.sin(beats * Math.PI / 2) * 0.06 * wild + (f.pole ? 0 : tap * (pose % 2 ? 0.025 : -0.025));
  const breath = dancer.idle ? Math.sin(time / 550) * 0.012 : 0;
  const squash = f.pole ? tap * 0.03 : sound.beat * 0.07 * (0.4 + wild) + tap * 0.05 + (tapping ? 0 : breath);

  // close-up on the last two beats of every other phrase
  const closeUp = !f.pole && dancer.hot && phrase % 2 === 1 && since % PHRASE >= PHRASE - 2;
  const zoom = closeUp ? 1.5 : 1 + sound.beat * 0.04 * wild;
  const unit = height / dancer.tallest * zoom;
  const k = unit * (f.scale || 1);
  const px = x + sway;
  const py = floor - hop + (closeUp ? height * 0.42 : 0);

  const paint = (image, frame, atX, atY, turn) => {
    const k = unit * (frame.scale || 1); // the echoes may come from another sheet
    ctx.save();
    ctx.translate(Math.round(atX), Math.round(atY));
    ctx.rotate(turn);
    ctx.scale((mirrored ? -1 : 1) * (1 + squash * 0.6), 1 - squash);
    ctx.drawImage(image, frame.left, frame.top, frame.width, frame.height,
      -frame.anchor * k, -(frame.height + frame.lift) * k, frame.width * k, frame.height * k);
    // the pole goes on up to the ceiling: stretch its topmost pixels
    if (frame.pole) {
      ctx.drawImage(image, frame.left + frame.anchor - 12, frame.top + 2, 24, 4,
        -12 * k, -frame.height * k - 80, 24 * k, 80 + 2 * k);
    }
    ctx.restore();
  };

  // shadow gets smaller while she is in the air
  const air = (f.lift * k + hop) / 60;
  ctx.fillStyle = 'rgba(8,8,26,0.6)';
  ctx.beginPath();
  ctx.ellipse(px, floor + 2, Math.max(12, 46 * (1 - air)), 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // coloured echoes of the previous poses
  if (dancer.hot) {
    stage.trail.forEach((t, i) => {
      if (t.f === f) return;
      ctx.globalAlpha = 0.14 + i * 0.1;
      const off = (stage.trail.length - i) * 7;
      paint(tinted(t.f, i % 2 ? '#4c7cf0' : '#ff2d6f'), t.f, t.x + (i % 2 ? off : -off), t.y, t.lean);
    });
    ctx.globalAlpha = 1;
  }
  paint(f.canvas, f, px, py, lean);

  if (!stage.trail.length || stage.trail[stage.trail.length - 1].f !== f) {
    stage.trail.push({ f, x: px, y: py, lean });
    if (stage.trail.length > 3) stage.trail.shift();
  }
}

// while dancer/ is empty the window holds a woofer that pumps with the low end
function drawStandIn(ctx, step, rage, x, floor, height) {
  const cy = floor - height / 2;
  const push = sound.low * sound.low * (8 + rage * 8);
  const disc = (r, color) => {
    ctx.fillStyle = color;
    // circle built from 3px rows to stay pixelated
    for (let y = -r; y < r; y += 3) {
      const half = Math.round(Math.sqrt(Math.max(0, r * r - (y + 1.5) * (y + 1.5))) / 3) * 3;
      ctx.fillRect(x - half, Math.round(cy + y), half * 2, 3);
    }
  };
  for (let i = 0; i < 3; i++) {
    const wave = (performance.now() / 500 + i / 3) % 1;
    ctx.globalAlpha = (1 - wave) * sound.low * 0.6;
    disc(72 + wave * 40, '#ff5f36');
    disc(72 + wave * 40 - 4, '#160d24');
  }
  ctx.globalAlpha = 1;
  disc(75, '#08081a');
  disc(72, '#8d93b8');
  disc(66, '#2b2f52');
  disc(58 + push * 0.4, rage > 0.55 ? '#b51d14' : '#2f57c9');
  disc(46 + push * 0.7, '#171a36');
  disc(20 + push, '#c9c9d2');
  disc(10 + push * 0.6, '#fffdf2');
}

loadDancer();
