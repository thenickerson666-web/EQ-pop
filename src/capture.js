// Runs the native loopback helper (compiling it on first use) and hands its samples to the window
const { spawn, execFileSync } = require('child_process');
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const { listenTab } = require('./tab');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'native', 'loopback.cs');
// the installer ships the helper ready-made next to the app; from sources it is compiled on first use
const EXE = app.isPackaged ? path.join(process.resourcesPath, 'loopback.exe') : path.join(ROOT, 'bin', 'loopback.exe');
const CSC = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');

function build() {
  if (app.isPackaged) return;
  if (fs.existsSync(EXE) && fs.statSync(EXE).mtimeMs >= fs.statSync(SOURCE).mtimeMs) return;
  fs.mkdirSync(path.dirname(EXE), { recursive: true });
  execFileSync(CSC, ['/nologo', '/optimize', `/out:${EXE}`, SOURCE], { stdio: 'pipe' });
}

function listApps() {
  try {
    build();
    return execFileSync(EXE, ['--list'], { encoding: 'utf8', windowsHide: true, timeout: 3000 })
      .split(/\r?\n/).filter(Boolean);
  } catch (e) {
    console.error('Не получил список приложений:', e.message);
    return [];
  }
}

// source: { mode: 'all' | 'except' | 'only' | 'tab', apps: ['Discord.exe', ...] }
function startCapture(source, onChunk) {
  if (source.mode === 'tab') return listenTab(47811, onChunk, console.log);
  const children = new Set();
  const timers = new Set();
  let stopped = false;
  try {
    build();
  } catch (e) {
    console.error('Не собрался захватчик звука:', String(e.stdout || e.message));
    return () => {};
  }
  const run = (args, id) => {
    let rate = 0;
    let rest = Buffer.alloc(0);
    const child = spawn(EXE, args, { windowsHide: true });
    children.add(child);
    child.stdout.on('data', (data) => {
      if (stopped) return;
      rest = Buffer.concat([rest, data]);
      if (!rate) {
        if (rest.length < 4) return;
        rate = rest.readInt32LE(0);
        rest = rest.subarray(4);
        console.log(`звук захвачен (${args.join(' ') || 'весь'}), ${rate} Гц`);
      }
      const whole = rest.length - (rest.length % 4);
      if (!whole) return;
      onChunk(id, rate, new Uint8Array(rest.subarray(0, whole)));
      rest = rest.subarray(whole);
    });
    child.stderr.on('data', (d) => console.error('захват звука:', String(d).trim()));
    child.on('exit', () => {
      children.delete(child);
      if (stopped) return;
      const timer = setTimeout(() => { timers.delete(timer); run(args, id); }, 1000);
      timers.add(timer);
    });
  };
  if (source.mode === 'only') source.apps.forEach((app, i) => run(['--only', app], i));
  else if (source.mode === 'except' && source.apps.length) run(['--except', source.apps[0]], 0);
  else run([], 0);
  return () => {
    stopped = true;
    timers.forEach(clearTimeout);
    children.forEach((c) => c.kill());
  };
}

module.exports = { startCapture, listApps };
