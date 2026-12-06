'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');

let appDataDir = null;

function defaultRoot() {
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'CommandNotes');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'CommandNotes');
  }
  const xdg = process.env.XDG_DATA_HOME;
  return path.join(xdg && xdg.trim() ? xdg : path.join(os.homedir(), '.local', 'share'), 'CommandNotes');
}

function setAppDataDir(dir) {
  appDataDir = dir;
}

function rootDir() {
  return appDataDir || defaultRoot();
}

function configPath() {
  return path.join(rootDir(), 'config.json');
}

const DEFAULT_SETTINGS = {
  consent: false,
  onboardingComplete: false,
  defaultShellId: null,
  defaultCwd: '',
  fontFamily: '"JetBrains Mono", "Cascadia Code", Menlo, Consolas, monospace',
  fontSize: 14,
  terminalTheme: 'commandnotes-dark',
  storageDir: '',
  autoSave: true,
  autoBackup: true,
  backupFrequencyDays: 1,
  exportFormat: 'pdf',
  exportDir: '',
  redactSensitive: true,
  captureCommandText: true,
  theme: 'light',
  lastExportFolder: '',
  downloadDismissed: false,
};

function defaultSettings() {
  return { ...DEFAULT_SETTINGS, storageDir: defaultRoot() };
}

function safeReadJson(file, fallback) {
  try {
    const raw = fs.readFileSync(file, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function normalizeSettings(raw) {
  const out = { ...defaultSettings(), ...(raw && typeof raw === 'object' ? raw : {}) };
  if (typeof out.fontSize !== 'number' || !Number.isFinite(out.fontSize)) out.fontSize = 14;
  out.fontSize = Math.min(30, Math.max(9, Math.round(out.fontSize)));
  if (typeof out.storageDir !== 'string' || !out.storageDir.trim()) out.storageDir = defaultRoot();
  out.storageDir = path.resolve(out.storageDir.trim());
  for (const key of ['consent', 'onboardingComplete', 'autoSave', 'autoBackup', 'redactSensitive', 'captureCommandText', 'downloadDismissed']) {
    out[key] = Boolean(out[key]);
  }
  if (out.theme !== 'dark') out.theme = 'light';
  return out;
}

function getSettings() {
  return normalizeSettings(safeReadJson(configPath(), {}));
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

async function writeJsonAtomic(file, data) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  const body = JSON.stringify(data, null, 2);
  const handle = await fsp.open(tmp, 'w');
  try {
    await handle.writeFile(body, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await fsp.rename(tmp, file);
}

function writeJsonAtomicSync(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function saveSettings(patch) {
  const current = getSettings();
  const next = normalizeSettings({ ...current, ...(patch && typeof patch === 'object' ? patch : {}) });
  writeJsonAtomicSync(configPath(), next);
  return next;
}

function dataDir() {
  return getSettings().storageDir;
}

function sub(...parts) {
  return path.join(dataDir(), ...parts);
}

function ensureLayout() {
  for (const dir of ['sessions', 'notes', 'backups', 'temp', 'collections']) ensureDir(sub(dir));
}

function listJsonFiles(dir) {
  try {
    return fs
      .readdirSync(dir)
      .filter((name) => name.toLowerCase().endsWith('.json'))
      .map((name) => path.join(dir, name));
  } catch {
    return [];
  }
}

function dirSize(dir) {
  let total = 0;
  const walk = (current) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      try {
        if (entry.isDirectory()) walk(full);
        else if (entry.isFile()) total += fs.statSync(full).size;
      } catch {
        /* ignore */
      }
    }
  };
  walk(dir);
  return total;
}

module.exports = {
  DEFAULT_SETTINGS,
  defaultRoot,
  setAppDataDir,
  rootDir,
  configPath,
  defaultSettings,
  getSettings,
  saveSettings,
  normalizeSettings,
  dataDir,
  sub,
  ensureDir,
  ensureLayout,
  safeReadJson,
  writeJsonAtomic,
  writeJsonAtomicSync,
  listJsonFiles,
  dirSize,
};
