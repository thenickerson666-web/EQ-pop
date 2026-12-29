const { app, BrowserWindow, Tray, Menu, nativeImage, screen, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { startCapture, listApps } = require('./capture');

const ROOT = path.join(__dirname, '..');
// dancer sheets and config.json stay ordinary files the owner of the app can edit
const DATA = app.isPackaged ? process.resourcesPath : ROOT;
const DANCER_DIR = path.join(DATA, 'dancer');
const DEMO = process.argv.includes('--demo');
const SHOT = process.env.EQ_SHOT; // dev: save a screenshot here and quit

const config = {
  artist: 'EQ', title: 'OVERDRIVE', heightPercent: 72, corner: 'right',
  showAfterSec: 1.2, hideAfterSec: 4,
};
try {
  Object.assign(config, JSON.parse(fs.readFileSync(path.join(DATA, 'config.json'), 'utf8')));
} catch (e) {
  console.error('config.json не прочитан, беру значения по умолчанию:', e.message);
}

let win, tray, slideTimer;
let shown = false;
let stopCapture;
let pinned = DEMO;

function bounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const height = Math.round(area.height * config.heightPercent / 100);
  const width = Math.round(height * 9 / 16);
  const x = config.corner === 'left' ? area.x + 16 : area.x + area.width - width - 16;
  const y = area.y + area.height - height;
  return { x, y, width, height, hiddenY: area.y + area.height };
}

// Windows may leave a window shown without focus under the others despite its topmost flag
let raiseTimer;
function raise() {
  if (win.isDestroyed()) return;
  win.setAlwaysOnTop(true, 'screen-saver');
  win.moveTop();
}

function slide(show) {
  clearInterval(raiseTimer);
  if (show) {
    if (shown) raise();
    raiseTimer = setInterval(raise, 1000);
  }
  if (show === shown) return;
  shown = show;
  clearInterval(slideTimer);
  const b = bounds();
  const from = win.isVisible() ? win.getBounds().y : b.hiddenY;
  const to = show ? b.y : b.hiddenY;
  if (show && !win.isVisible()) {
    win.setBounds({ x: b.x, y: from, width: b.width, height: b.height });
    win.showInactive();
    raise();
  }
  const start = Date.now();
  slideTimer = setInterval(() => {
    const t = Math.min(1, (Date.now() - start) / 350);
    const k = 1 - Math.pow(1 - t, 3);
    win.setBounds({ x: b.x, y: Math.round(from + (to - from) * k), width: b.width, height: b.height });
    if (t === 1) {
      clearInterval(slideTimer);
      if (!show) win.hide();
    }
  }, 16);
}

const sourceFile = () => path.join(app.getPath('userData'), 'source.json');
let source = { mode: 'all', apps: [] };

function listen() {
  if (stopCapture) stopCapture();
  stopCapture = startCapture(source, (id, rate, bytes) => {
    if (!win.isDestroyed()) win.webContents.send('pcm', id, rate, bytes);
  });
}

function setSource(mode, apps) {
  source = { mode, apps };
  try {
    fs.writeFileSync(sourceFile(), JSON.stringify(source));
  } catch (e) {
    console.error('Выбор источника не сохранился:', e.message);
  }
  if (!DEMO) listen();
}

function sourceMenu() {
  // apps chosen earlier stay in the list even while they are closed
  const apps = [...new Set([...listApps(), ...source.apps])]
    .filter((name) => !/^(electron|loopback)\.exe$/i.test(name))
    .sort((a, b) => a.localeCompare(b));
  const title = (name) => name.replace(/\.exe$/i, '');
  const empty = [{ label: 'нет приложений со звуком', enabled: false }];
  const except = apps.map((name) => ({
    label: title(name), type: 'checkbox', checked: source.mode === 'except' && source.apps[0] === name,
    click: (item) => setSource(item.checked ? 'except' : 'all', item.checked ? [name] : []),
  }));
  const only = apps.map((name) => ({
    label: title(name), type: 'checkbox', checked: source.mode === 'only' && source.apps.includes(name),
    click: (item) => {
      const rest = (source.mode === 'only' ? source.apps : []).filter((a) => a !== name);
      if (item.checked) rest.push(name);
      setSource(rest.length ? 'only' : 'all', rest);
    },
  }));
  return [
    { label: 'Весь звук компьютера', type: 'checkbox', checked: source.mode === 'all', click: () => setSource('all', []) },
    { label: 'Всё, кроме…', submenu: except.length ? except : empty },
    { label: 'Только…', submenu: only.length ? only : empty },
    { label: 'Вкладка браузера (расширение)', type: 'checkbox', checked: source.mode === 'tab', click: () => setSource('tab', []) },
  ];
}

// sheets lying in dancer/ are the main character, every subfolder with pictures is one more
const characterFile = () => path.join(app.getPath('userData'), 'character.txt');

function characters() {
  if (!fs.existsSync(DANCER_DIR)) return [];
  return fs.readdirSync(DANCER_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.readdirSync(path.join(DANCER_DIR, e.name)).some((f) => /\.(png|webp)$|^theme\.json$/i.test(f)))
    .map((e) => e.name);
}

function character() {
  try {
    const name = fs.readFileSync(characterFile(), 'utf8');
    return characters().includes(name) ? name : '';
  } catch {
    return ''; // nothing chosen yet
  }
}

function characterMenu() {
  const current = character();
  return ['', ...characters()].map((name) => ({
    label: name || 'Основной', type: 'radio', checked: current === name,
    click: () => {
      fs.writeFileSync(characterFile(), name);
      win.reload();
    },
  }));
}

function trayIcon() {
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  const heights = [6, 11, 15, 9];
  for (let x = 0; x < size; x++) {
    for (let y = 0; y < size; y++) {
      const on = x % 4 !== 3 && y >= size - heights[Math.floor(x / 4)];
      buf.set(on ? [80, 205, 255, 255] : [0, 0, 0, 0], (y * size + x) * 4); // BGRA
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

if (!app.requestSingleInstanceLock()) app.quit();

app.whenReady().then(() => {
  try {
    source = JSON.parse(fs.readFileSync(sourceFile(), 'utf8'));
  } catch {
    // first run: listen to everything
  }
  const b = bounds();
  win = new BrowserWindow({
    x: b.x, y: b.hiddenY, width: b.width, height: b.height,
    frame: false, resizable: false, show: false, skipTaskbar: true, alwaysOnTop: true,
    backgroundColor: '#2a5fe8',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.on('console-message', (e) => console.log('[окно]', e.message));
  win.webContents.on('did-finish-load', () => {
    win.webContents.executeJavaScript(`start(${DEMO})`);
    if (!DEMO && !stopCapture) listen();
    if (pinned) slide(true);
    if (SHOT) {
      setTimeout(async () => {
        const image = await win.webContents.capturePage();
        fs.writeFileSync(SHOT, image.toPNG());
        app.quit();
      }, Number(process.env.EQ_SHOT_DELAY || 9000));
    }
  });

  tray = new Tray(trayIcon());
  tray.setToolTip('EQ Pop');
  // the window stays hidden until music plays: say so once
  const welcomed = path.join(app.getPath('userData'), 'welcomed');
  if (app.isPackaged && !fs.existsSync(welcomed)) {
    tray.displayBalloon({ title: 'EQ Pop запущен', content: 'Включи музыку — окно выедет само. Настройки: значок у часов.' });
    fs.writeFileSync(welcomed, '');
  }
  // built on every click, so the list of apps is current
  const menu = () => Menu.buildFromTemplate([
    { label: 'Откуда брать звук', submenu: sourceMenu() },
    { label: 'Персонаж', submenu: characterMenu() },
    {
      label: 'Держать на экране', type: 'checkbox', checked: pinned,
      click: (item) => { pinned = item.checked; if (pinned) slide(true); },
    },
    { label: 'Папка танцовщицы', click: () => shell.openPath(DANCER_DIR) },
    { label: 'Папка расширения для браузера', click: () => shell.openPath(path.join(DATA, 'browser-extension')) },
    { label: 'Перезагрузить', click: () => win.reload() },
    { type: 'separator' },
    { label: 'Выход', click: () => app.quit() },
  ]);
  tray.on('click', () => tray.popUpContextMenu(menu()));
  tray.on('right-click', () => tray.popUpContextMenu(menu()));

  let dismissed = false; // closed by hand: stay hidden until the music stops
  let playing = false;
  ipcMain.on('sound', (_e, now) => {
    playing = now;
    if (!playing) dismissed = false;
    if (pinned || (playing && dismissed)) return;
    slide(playing);
  });
  ipcMain.on('dismiss', () => { dismissed = true; pinned = false; slide(false); });
  // starting the app again while it runs: show the window instead of doing nothing
  app.on('second-instance', () => {
    dismissed = false;
    slide(true);
    setTimeout(() => { if (!pinned && !playing) slide(false); }, 8000);
  });
  ipcMain.handle('config', () => config);
  // a character may bring its own look: dancer/<name>/theme.json
  ipcMain.handle('theme', () => {
    try {
      return JSON.parse(fs.readFileSync(path.join(DANCER_DIR, character(), 'theme.json'), 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') console.error('theme.json не прочитан:', e.message);
      return null;
    }
  });
  ipcMain.handle('sheets', () => {
    const dir = path.join(DANCER_DIR, character());
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir)
      .filter((f) => /\.(png|webp)$/i.test(f))
      .sort()
      .map((name) => ({
        name,
        url: `data:image/${path.extname(name).slice(1).toLowerCase()};base64,` +
          fs.readFileSync(path.join(dir, name)).toString('base64'),
      }));
  });
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => stopCapture && stopCapture());
