// Guesses the part of the track from the shape of the spectrum, not from loudness:
//   calm  - intro, verse, break
//   build - the low end is gone and the highs are rising
//   drop  - heavy sub bass with a kick is back
// Feed it about every 16 ms. low/high/all are band energies (sums of power).
const MOOD = {
  subShare: 0.3,      // part of all energy that sits below 150 Hz in a drop
  subLevel: 0.5,      // low end against its own recent maximum
  thinShare: 0.18,    // less than this = no real bass
  thinLevel: 0.3,
  breakMs: 1200,      // this long without bass is a break
  stopRatio: 0.12,    // low+mid falls below this part of its average: a short stop
  stopMs: 180,
  riseDb: 0.8,        // the part after a stop is this much denser than before it: drop
  fallDb: 2,          // and this much thinner: the drop is over
  introMs: 15000,     // no drop this early in a track
};

// caution on top of the guess: a false hard dance is worse than a missed drop
const CAUTION = {
  confirmMs: 0,     // 0: a drop hits the moment it is detected
  minMs: 0,         // once started, no flickering
  maxMs: 20000,     // one burst of hard dancing
  restMs: 8000,     // pause before the next one
};

function createMood() {
  const guess = createGuess();
  let since = 0, on = 0, restUntil = 0, spent = false, held = 'calm';

  return function update(input) {
    const raw = guess(input);
    const { now, audible } = input;
    if (on && audible && now - on < CAUTION.minMs) return 'drop';
    if (raw !== 'drop') {
      if (on) restUntil = now + CAUTION.restMs;
      since = on = 0;
      spent = false;
      held = raw;
      return raw;
    }
    if (!since) since = now;
    if (on && now - on > CAUTION.maxMs) {
      on = 0;
      spent = true;
      restUntil = now + CAUTION.restMs;
    }
    // one detected drop gives one burst
    if (!on && !spent && now >= restUntil && now - since >= CAUTION.confirmMs) on = now;
    return on ? 'drop' : held; // while confirming, keep showing what was there
  };
}

function createGuess() {
  let env = 0, peak = 1e-9, lowAvg = 0, allAvg = 0, highFast = 0, highSlow = 0;
  let thinSince = 0, heavyLast = 0, brokeAt = -1e9, buildUntil = 0, heardSince = 0;
  let mood = 'calm';
  // the track is cut into sections at the short stops; each keeps its average mid energy
  let fast = 0, slow = 0, stopSince = 0, stopped = false;
  let sum = 0, count = 0, prevDb = null, judged = true;
  let recent = 0, dropRef = 0, weakSince = 0, soundAt = 0;
  const db = (v) => 10 * Math.log10(v + 1e-12);

  return function update({ now, low, mid, high, all, kick, audible }) {
    // short dropouts are part of a track, only a long silence starts a new one
    if (audible) {
      if (!heardSince || now - soundAt > 4000) heardSince = now;
      soundAt = now;
    } else if (now - soundAt > 4000) heardSince = 0;
    const amp = audible ? Math.sqrt(low) : 0;
    env = Math.max(amp, env * 0.97);
    peak = Math.max(env, peak * 0.9997, 1e-9);
    const level = env / peak;
    lowAvg += (low - lowAvg) * 0.03;
    allAvg += (all - allAvg) * 0.03;
    const share = audible ? lowAvg / (allAvg + 1e-12) : 0;
    highFast += (Math.sqrt(high) - highFast) * 0.02;
    highSlow += (Math.sqrt(high) - highSlow) * 0.003;
    if (!heardSince || now - heardSince < 3000) highSlow = highFast; // warm-up

    const thin = level < MOOD.thinLevel || share < MOOD.thinShare;
    if (!thin) thinSince = 0;
    else if (!thinSince) thinSince = now;
    const broken = thinSince > 0 && now - thinSince > MOOD.breakMs;
    if (broken) brokeAt = now;

    fast += (low + mid - fast) * 0.15;
    if (audible) slow += (low + mid - slow) * 0.004;
    const gap = fast < slow * MOOD.stopRatio;
    if (!gap) stopSince = 0;
    else if (!stopSince) stopSince = now;
    if (gap && now - stopSince > MOOD.stopMs && !stopped) {
      stopped = true;
      if (count > 90) prevDb = db(sum / count); // sections under 1.5 s are not a reference
      sum = 0;
      count = 0;
      judged = false;
    }
    if (!gap) stopped = false;
    if (!gap && audible) { sum += mid; count++; }
    // a long silence means another track
    if (!audible && now - heavyLast > 4000) { prevDb = null; judged = true; sum = 0; count = 0; }
    const young = !heardSince || now - heardSince < MOOD.introMs;
    let rise = 0;
    if (!judged && prevDb !== null && count > 90) {
      rise = db(sum / count) - prevDb;
      if (count > 320) judged = true; // five seconds is enough to decide
    }

    // the drop is over when the middle stays thinner than it has been during this drop
    if (audible && !gap) recent += (mid - recent) * 0.012;
    let faded = false;
    if (mood === 'drop') {
      dropRef = Math.max(recent, dropRef * 0.9998);
      if (db(recent) > db(dropRef) - MOOD.fallDb) weakSince = 0;
      else if (!weakSince) weakSince = now;
      faded = weakSince > 0 && now - weakSince > 1500;
    } else {
      dropRef = 0;
      weakSince = 0;
    }

    const heavy = level > MOOD.subLevel && share > MOOD.subShare;
    if (heavy) {
      heavyLast = now;
    }

    if (mood === 'drop') {
      if (broken || !audible && now - heavyLast > MOOD.breakMs || rise < -MOOD.fallDb || faded) mood = 'calm';
      return mood;
    }
    // right after a break the very first heavy kick starts the drop
    const returned = now - brokeAt < 1500 && kick && level > 0.6 && low / (all + 1e-12) > MOOD.subShare;
    const denser = !young && heavy && rise > MOOD.riseDb;
    if (!young && returned || denser) {
      mood = 'drop';
      return mood;
    }
    // the first seconds after silence only fill the averages, they are not a build-up
    if (heardSince && now - heardSince > 5000 && now - brokeAt < 300 && highFast > highSlow * 1.12) buildUntil = now + 1500;
    mood = now < buildUntil ? 'build' : 'calm';
    return mood;
  };
}

if (typeof module !== 'undefined') module.exports = { createMood };
