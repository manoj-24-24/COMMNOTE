'use strict';

const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
  protocol,
  net,
  clipboard,
  nativeTheme,
  Menu,
} = require('electron');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');

const storage = require('./lib/storage');
const { TerminalManager } = require('./lib/terminals');
const sessionsApi = require('./lib/sessions');
const exportsApi = require('./lib/exports');
const { generateNotesForSession, markdownForSession, buildNote } = require('./lib/notes');
const { redactSensitive } = require('./lib/capture');

const isDev = Boolean(process.env.VITE_DEV_SERVER_URL);
let mainWindow = null;
let terminals = null;

protocol.registerSchemesAsPrivileged([
  { scheme: 'commandnotes-pdf', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

app.setName('CommandNotes');

storage.setAppDataDir(path.join(app.getPath('appData'), 'CommandNotes'));
storage.ensureLayout();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

/* ------------------------------- validation ------------------------------- */

function str(value, { name = 'value', max = 500, required = true } = {}) {
  if (typeof value !== 'string') {
    if (!required) return '';
    throw new Error(`${name} must be text`);
  }
  const trimmed = value.length > max ? value.slice(0, max) : value;
  if (required && !trimmed.trim()) throw new Error(`${name} is required`);
  return trimmed;
}

function id(value) {
  return sessionsApi.assertId(value);
}

function num(value, { min = 0, max = 1000000, fallback = 0 } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function emit(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function requireConsent() {
  if (!storage.getSettings().consent) throw new Error('Terminal access has not been granted yet.');
}

/* -------------------------------- dashboard ------------------------------- */

function buildDashboard() {
  const sessions = sessionsApi.listSessions();
  const collections = sessionsApi.listCollections();
  const exportsList = sessionsApi.listExports();
  const notes = sessionsApi.allNotes({ sessions });
  const commandCount = sessions.reduce((total, item) => total + item.commandCount, 0);
  const recent = sessions.slice(0, 5);
  const unfinished = sessions.filter((session) => session.status === 'active');
  const recentNotes = notes.slice(0, 4);
  const settings = storage.getSettings();

  return {
    stats: {
      sessions: sessions.length,
      commands: commandCount,
      notes: notes.length,
      collections: collections.length,
      exports: exportsList.length,
      unfinished: unfinished.length,
      failedCommands: sessions.reduce((total, item) => total + item.failedCount, 0),
    },
    recent,
    unfinished,
    recentNotes,
    collections: collections.slice(0, 6),
    exports: exportsList.slice(0, 3),
    shells: terminals.listShells().map(({ id: shellId, label, integration, platform }) => ({ id: shellId, label, integration, platform })),
    platform: process.platform,
    settings: {
      consent: settings.consent,
      onboardingComplete: settings.onboardingComplete,
      defaultShellId: settings.defaultShellId,
      defaultCwd: settings.defaultCwd,
      theme: settings.theme,
      redactSensitive: settings.redactSensitive,
    },
    openSessions: terminals.list().map((term) => term.sessionId).filter(Boolean),
  };
}

/* --------------------------------- exports -------------------------------- */

function defaultExportName({ type, id: refId, format }) {
  const fmt = String(format || 'pdf').toLowerCase();
  let base = 'commandnotes-notes';
  try {
    const doc = exportsApi.resolveDocuments({ type, id: refId });
    base = `${exportsApi.safeFileName(doc.title)}-${new Date().toISOString().slice(0, 10)}`;
  } catch {
    base = `commandnotes-${new Date().toISOString().slice(0, 10)}`;
  }
  return `${base}.${fmt}`;
}

async function chooseExportPath({ type, id: refId, format, suggestedName }) {
  const settings = storage.getSettings();
  const dir = settings.exportDir || settings.lastExportFolder || app.getPath('documents');
  const result = await dialog.showSaveDialog(mainWindow, {
    title: 'Export CommandNotes document',
    defaultPath: path.join(dir, exportsApi.safeFileName(suggestedName || defaultExportName({ type, id: refId, format }))),
    filters: [
      { name: 'PDF document', extensions: ['pdf'] },
      { name: 'Plain text', extensions: ['txt'] },
      { name: 'Markdown', extensions: ['md'] },
      { name: 'JSON data', extensions: ['json'] },
    ],
    buttonLabel: 'Export',
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  return { canceled: false, file: result.filePath };
}

/* ------------------------------- storage info ----------------------------- */

function storageInfo() {
  const settings = storage.getSettings();
  const dir = settings.storageDir;
  const parts = ['sessions', 'notes', 'backups', 'temp', 'shell-integration'].map((name) => ({
    name,
    bytes: storage.dirSize(path.join(dir, name)),
  }));
  const total = storage.dirSize(dir);
  return {
    dir,
    defaultDir: storage.defaultRoot(),
    totalBytes: total,
    parts,
    sessions: sessionsApi.listSessions().length,
    exports: sessionsApi.listExports().length,
    backups: sessionsApi.backupSnapshots().length,
    configFile: storage.configPath(),
  };
}

/* ------------------------------- download info ---------------------------- */

function downloadInfo() {
  const releaseDirs = [path.join(app.getAppPath(), 'release'), path.join(process.cwd(), 'release')];
  const artifacts = [];
  for (const dir of releaseDirs) {
    try {
      for (const name of fs.readdirSync(dir)) {
        if (!/\.(exe|dmg|AppImage|deb|msi|zip)$/i.test(name)) continue;
        if (artifacts.some((item) => item.name === name)) continue;
        const full = path.join(dir, name);
        const stat = fs.statSync(full);
        if (!stat.isFile()) continue;
        artifacts.push({ name, file: full, bytes: stat.size });
      }
    } catch {
      /* no build output yet */
    }
  }
  return {
    platform: process.platform,
    arch: process.arch,
    artifacts,
    version: app.getVersion(),
  };
}

/* ---------------------------------- notes --------------------------------- */

function ensureSessionNotes(session) {
  if (!Array.isArray(session.notes)) session.notes = [];
  const existing = new Set(session.notes.map((note) => note.commandId));
  (session.commands || []).forEach((command, index) => {
    if (existing.has(command.id)) return;
    session.notes.push(buildNote(command, { session, index }));
  });
  return session.notes;
}

/* ----------------------------------- IPC ---------------------------------- */

function registerIpc() {
  ipcMain.handle('app:info', () => {
    const settings = storage.getSettings();
    return {
      name: 'CommandNotes',
      version: app.getVersion(),
      platform: process.platform,
      arch: process.arch,
      release: os.release(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      storageDir: settings.storageDir,
      defaultStorageDir: storage.defaultRoot(),
      isDev,
      consent: settings.consent,
      onboardingComplete: settings.onboardingComplete,
    };
  });

  ipcMain.handle('app:consent', (_event, payload) => {
    const allow = Boolean(payload && payload.allow);
    const settings = storage.saveSettings({ consent: allow, onboardingComplete: true });
    return settings;
  });

  ipcMain.handle('app:finish-onboarding', (_event, payload) => {
    const shellId = typeof payload?.shellId === 'string' ? payload.shellId : '';
    const settings = storage.saveSettings({ onboardingComplete: true, defaultShellId: shellId || null, consent: true });
    return settings;
  });

  ipcMain.handle('app:set-theme', (_event, payload) => {
    const theme = payload?.theme === 'dark' ? 'dark' : 'light';
    nativeTheme.themeSource = theme;
    return storage.saveSettings({ theme });
  });

  ipcMain.handle('shells:list', () => terminals.listShells());

  ipcMain.handle('settings:get', () => storage.getSettings());

  ipcMain.handle('settings:update', (_event, patch) => {
    const safe = {};
    if (patch && typeof patch === 'object') {
      const allowed = [
        'defaultShellId',
        'defaultCwd',
        'fontFamily',
        'fontSize',
        'terminalTheme',
        'autoSave',
        'autoBackup',
        'backupFrequencyDays',
        'exportFormat',
        'exportDir',
        'redactSensitive',
        'captureCommandText',
        'theme',
        'downloadDismissed',
      ];
      for (const key of allowed) {
        if (key in patch) safe[key] = patch[key];
      }
      if ('fontSize' in safe) safe.fontSize = num(safe.fontSize, { min: 9, max: 30, fallback: 14 });
      if ('backupFrequencyDays' in safe) safe.backupFrequencyDays = num(safe.backupFrequencyDays, { min: 1, max: 30, fallback: 1 });
      if ('fontFamily' in safe) safe.fontFamily = str(safe.fontFamily, { name: 'Font family', max: 200 });
      if ('defaultCwd' in safe && safe.defaultCwd) {
        const target = str(safe.defaultCwd, { name: 'Working directory', max: 1000 });
        if (!fs.existsSync(target)) throw new Error('That working directory does not exist');
        safe.defaultCwd = target;
      }
      if ('exportDir' in safe && safe.exportDir) {
        const target = str(safe.exportDir, { name: 'Export directory', max: 1000 });
        if (!fs.existsSync(target)) throw new Error('That export directory does not exist');
        safe.exportDir = target;
      }
      if ('theme' in safe) safe.theme = safe.theme === 'dark' ? 'dark' : 'light';
    }
    return storage.saveSettings(safe);
  });

  ipcMain.handle('settings:choose-directory', async (_event, payload) => {
    const kind = payload && payload.kind === 'export' ? 'export' : 'working';
    const result = await dialog.showOpenDialog(mainWindow, {
      title: kind === 'export' ? 'Choose an export folder' : 'Choose a working directory',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    return { canceled: false, dir: result.filePaths[0] };
  });

  ipcMain.handle('settings:choose-storage', async (_event, payload) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Choose a CommandNotes storage folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const target = path.resolve(result.filePaths[0]);
    const current = storage.getSettings().storageDir;
    if (path.resolve(current) === target) return { canceled: false, settings: storage.getSettings(), migrated: 0 };
    let migrated = 0;
    if (payload && payload.migrate) {
      await fsp.mkdir(target, { recursive: true });
      for (const name of ['sessions', 'notes', 'backups', 'collections']) {
        const from = path.join(current, name);
        const to = path.join(target, name);
        try {
          if (!fs.existsSync(from)) continue;
          await fsp.cp(from, to, { recursive: true });
          migrated += 1;
        } catch (error) {
          console.error('migration failed for', name, error);
        }
      }
      for (const name of ['exports.json']) {
        try {
          const from = path.join(current, name);
          if (fs.existsSync(from)) {
            await fsp.copyFile(from, path.join(target, name));
            migrated += 1;
          }
        } catch {
          /* ignore */
        }
      }
    }
    const settings = storage.saveSettings({ storageDir: target });
    storage.ensureLayout();
    return { canceled: false, settings, migrated };
  });

  ipcMain.handle('settings:reveal-storage', async () => {
    const dir = storage.getSettings().storageDir;
    await shell.openPath(dir);
    return dir;
  });

  ipcMain.handle('storage:info', () => storageInfo());

  /* ------------------------------- terminals ------------------------------ */

  ipcMain.handle('pty:list', () => {
    requireConsent();
    return terminals.list();
  });

  ipcMain.handle('pty:create', (_event, payload = {}) => {
    requireConsent();
    const settings = storage.getSettings();
    const sessionId = payload.sessionId ? id(payload.sessionId) : null;
    let shellId = typeof payload.shellId === 'string' ? payload.shellId.slice(0, 60) : settings.defaultShellId;
    const result = terminals.create({
      shellId,
      cols: num(payload.cols, { min: 20, max: 400, fallback: 100 }),
      rows: num(payload.rows, { min: 5, max: 200, fallback: 30 }),
      cwd: typeof payload.cwd === 'string' ? payload.cwd : settings.defaultCwd || undefined,
      sessionId,
    });
    return result;
  });

  ipcMain.handle('pty:history', (_event, payload = {}) => terminals.history({ id: str(payload.id, { name: 'terminal id', max: 80 }) }));

  ipcMain.handle('pty:write', (_event, payload = {}) => terminals.write({ id: str(payload.id, { name: 'terminal id', max: 80 }), data: payload.data }));

  ipcMain.handle('pty:resize', (_event, payload = {}) =>
    terminals.resize({
      id: str(payload.id, { name: 'terminal id', max: 80 }),
      cols: num(payload.cols, { min: 20, max: 400, fallback: 100 }),
      rows: num(payload.rows, { min: 5, max: 200, fallback: 30 }),
    })
  );

  ipcMain.handle('pty:line', (_event, payload = {}) =>
    terminals.submitLine({
      id: str(payload.id, { name: 'terminal id', max: 80 }),
      line: typeof payload.line === 'string' ? payload.line.slice(0, 4000) : '',
    })
  );

  ipcMain.handle('pty:kill', (_event, payload = {}) => terminals.kill({ id: str(payload.id, { name: 'terminal id', max: 80 }) }));

  ipcMain.handle('pty:attach-session', (_event, payload = {}) =>
    terminals.attachSession({ id: str(payload.id, { name: 'terminal id', max: 80 }), sessionId: id(payload.sessionId) })
  );

  ipcMain.handle('clipboard:read', () => clipboard.readText());
  ipcMain.handle('clipboard:write', (_event, payload = {}) => {
    clipboard.writeText(str(payload.text, { name: 'clipboard text', max: 200000, required: false }));
    return true;
  });

  /* -------------------------------- sessions ------------------------------ */

  ipcMain.handle('sessions:list', () => sessionsApi.listSessions());

  ipcMain.handle('sessions:get', (_event, payload = {}) => {
    const session = sessionsApi.getSession(id(payload.id));
    if (!session) throw new Error('Session not found');
    return session;
  });

  ipcMain.handle('sessions:create', (_event, payload = {}) => {
    requireConsent();
    const shells = terminals.listShells();
    const settings = storage.getSettings();
    const shell = shells.find((item) => item.id === (payload.shellId || settings.defaultShellId)) || shells[0];
    if (!shell) throw new Error('No shell available');
    return sessionsApi.createSession({
      name: str(payload.name || 'Untitled practice', { name: 'Session name', max: 120 }),
      topic: str(payload.topic || 'General', { name: 'Topic', max: 80 }),
      shell: { id: shell.id, label: shell.label, path: shell.path, kind: shell.integration || 'plain' },
    });
  });

  ipcMain.handle('sessions:update', (_event, payload = {}) => {
    const sessionId = id(payload.id);
    terminals.flushSession(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    if (typeof payload.patch !== 'object' || payload.patch === null) throw new Error('Invalid update');
    if (typeof payload.patch.name === 'string') session.name = str(payload.patch.name, { name: 'Session name', max: 120 });
    if (typeof payload.patch.topic === 'string') session.topic = str(payload.patch.topic, { name: 'Topic', max: 80 });
    for (const note of session.notes || []) {
      if (typeof payload.patch.topic === 'string') note.category = session.topic;
    }
    terminals.invalidateSession(session.id);
    return sessionsApi.saveSession(session);
  });

  ipcMain.handle('sessions:delete', (_event, payload = {}) => {
    const sessionId = id(payload.id);
    for (const term of terminals.list()) {
      if (term.sessionId === sessionId) terminals.attachSession({ id: term.id, sessionId: null });
    }
    terminals.invalidateSession(sessionId);
    return sessionsApi.deleteSession(sessionId);
  });

  ipcMain.handle('sessions:search', (_event, payload = {}) => {
    const query = String(payload.query || '').trim().toLowerCase();
    const sessions = sessionsApi.listSessions();
    if (!query) return sessions;
    const results = [];
    for (const summary of sessions) {
      const haystackSummary = `${summary.name} ${summary.topic} ${(summary.shell && summary.shell.label) || ''}`.toLowerCase();
      let matches = haystackSummary.includes(query);
      if (!matches) {
        const session = sessionsApi.getSession(summary.id);
        if (session) {
          matches =
            (session.commands || []).some((command) => String(command.command || '').toLowerCase().includes(query)) ||
            (session.notes || []).some((note) => `${note.title} ${note.explanation} ${note.personalNotes || ''}`.toLowerCase().includes(query)) ||
            (session.transcript || []).some((entry) => String(entry.text || '').toLowerCase().includes(query));
        }
      }
      if (matches) results.push(summary);
    }
    return results;
  });

  ipcMain.handle('sessions:finish', (_event, payload = {}) => {
    const sessionId = id(payload.id);
    terminals.flushSession(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    ensureSessionNotes(session);
    session.recording = 'stopped';
    session.status = 'finished';
    session.endedAt = new Date().toISOString();
    terminals.setRecordingForSession(sessionId, 'stopped');
    terminals.invalidateSession(sessionId);
    sessionsApi.saveSession(session);
    return session;
  });

  ipcMain.handle('recording:set', (_event, payload = {}) => {
    const sessionId = id(payload.sessionId);
    const mode = ['recording', 'paused', 'stopped'].includes(payload.mode) ? payload.mode : 'stopped';
    terminals.flushSession(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    session.recording = mode;
    if (mode === 'recording' && session.status === 'paused') session.status = 'active';
    if (mode === 'paused') session.status = 'paused';
    sessionsApi.saveSession(session);
    terminals.setRecordingForSession(sessionId, mode);
    terminals.invalidateSession(sessionId);
    return session;
  });

  ipcMain.handle('sessions:save', (_event, payload = {}) => {
    const sessionId = id(payload.id);
    terminals.flushSession(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    ensureSessionNotes(session);
    if (session.status === 'active') session.status = 'paused';
    terminals.invalidateSession(session.id);
    sessionsApi.saveSession(session);
    return session;
  });

  ipcMain.handle('sessions:new-note', (_event, payload = {}) => {
    const sessionId = id(payload.sessionId);
    terminals.flushSession(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const { buildNote: make } = require('./lib/notes');
    const custom = make(
      {
        id: undefined,
        command: typeof payload.command === 'string' ? payload.command.slice(0, 4000) : '',
        output: '',
        exitCode: null,
        startedAt: Date.now(),
      },
      { session, index: (session.notes || []).length }
    );
    custom.title = (payload.title || 'Custom note').slice(0, 200);
    session.notes = [...(session.notes || []), custom];
    sessionsApi.saveSession(session);
    return custom;
  });

  /* --------------------------------- notes -------------------------------- */

  ipcMain.handle('notes:list', () => sessionsApi.allNotes());

  ipcMain.handle('notes:update', (_event, payload = {}) => {
    const sessionId = id(payload.sessionId);
    terminals.flushSession(sessionId);
    terminals.invalidateSession(sessionId);
    return sessionsApi.updateNote(sessionId, str(payload.noteId, { name: 'note id', max: 100 }), payload.patch || {});
  });

  ipcMain.handle('notes:delete', (_event, payload = {}) => sessionsApi.deleteNote(id(payload.sessionId), str(payload.noteId, { name: 'note id', max: 100 })));

  ipcMain.handle('notes:regenerate', (_event, payload = {}) => {
    const sessionId = id(payload.sessionId);
    terminals.flushSession(sessionId);
    terminals.invalidateSession(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const preserved = new Map((session.notes || []).map((note) => [note.commandId, note.personalNotes]));
    session.notes = generateNotesForSession(session).map((note) => ({
      ...note,
      personalNotes: preserved.get(note.commandId) || note.personalNotes || '',
    }));
    sessionsApi.saveSession(session);
    return session.notes;
  });

  /* ------------------------------ collections ------------------------------ */

  ipcMain.handle('collections:list', () => sessionsApi.listCollections());
  ipcMain.handle('collections:create', (_event, payload = {}) => sessionsApi.createCollection(payload));
  ipcMain.handle('collections:rename', (_event, payload = {}) =>
    sessionsApi.renameCollection(str(payload.id, { name: 'collection id', max: 100 }), payload.name)
  );
  ipcMain.handle('collections:delete', (_event, payload = {}) =>
    sessionsApi.deleteCollection(str(payload.id, { name: 'collection id', max: 100 }))
  );

  /* -------------------------------- exports ------------------------------- */

  ipcMain.handle('exports:list', () => sessionsApi.listExports());
  ipcMain.handle('exports:clear', () => sessionsApi.clearExports());
  ipcMain.handle('exports:choose-path', (_event, payload = {}) =>
    chooseExportPath({
      type: payload.scope || 'session',
      id: payload.id,
      format: payload.format || 'pdf',
      suggestedName: payload.suggestedName,
    })
  );

  ipcMain.handle('exports:preview', (_event, payload = {}) => {
    const scope = ['command', 'session', 'collection', 'all'].includes(payload.scope) ? payload.scope : 'session';
    if (scope === 'all') return exportsApi.createPreview({ type: 'all', id: 'all' });
    return exportsApi.createPreview({ type: scope, id: id(payload.id) });
  });

  ipcMain.handle('exports:preview-html', (_event, payload = {}) => {
    const scope = ['command', 'session', 'collection', 'all'].includes(payload.scope) ? payload.scope : 'session';
    if (scope === 'all') return exportsApi.previewHtml({ type: 'all', id: 'all' });
    return exportsApi.previewHtml({ type: scope, id: id(payload.id) });
  });

  ipcMain.handle('exports:run', async (_event, payload = {}) => {
    const scope = ['command', 'session', 'collection', 'all'].includes(payload.scope) ? payload.scope : 'session';
    const format = ['pdf', 'txt', 'md', 'json'].includes(payload.format) ? payload.format : 'pdf';
    const target = {
      type: scope === 'command' ? 'command' : scope,
      id: scope === 'all' ? 'all' : id(payload.id),
    };
    if (!payload.destination) throw new Error('Choose a destination first');
    const destination = str(payload.destination, { name: 'destination', max: 2000 });
    const result = await exportsApi.exportDocument({ ...target, format, destination });
    emit('export:completed', result.record);
    return result;
  });

  ipcMain.handle('exports:open-file', async (_event, payload = {}) => {
    const file = str(payload.file, { name: 'file', max: 2000 });
    if (!fs.existsSync(file)) throw new Error('File not found');
    await shell.openPath(file);
    return true;
  });

  ipcMain.handle('exports:show-file', (_event, payload = {}) => {
    const file = str(payload.file, { name: 'file', max: 2000 });
    if (!fs.existsSync(file)) throw new Error('File not found');
    shell.showItemInFolder(file);
    return true;
  });

  /* -------------------------------- backups ------------------------------- */

  ipcMain.handle('backup:list', () => sessionsApi.backupSnapshots().map(({ name, size, createdAt, file }) => ({ name, size, createdAt, file })));

  ipcMain.handle('backup:create', () => sessionsApi.writeBackupSnapshot());

  ipcMain.handle('backup:export', async () => {
    const settings = storage.getSettings();
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Export CommandNotes backup',
      defaultPath: path.join(
        settings.exportDir || app.getPath('documents'),
        `commandnotes-backup-${new Date().toISOString().slice(0, 10)}.json`
      ),
      filters: [{ name: 'CommandNotes backup', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePath) return { canceled: true };
    return { canceled: false, ...sessionsApi.exportBackup(result.filePath) };
  });

  ipcMain.handle('backup:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Restore a CommandNotes backup',
      properties: ['openFile'],
      filters: [{ name: 'CommandNotes backup', extensions: ['json'] }],
    });
    if (result.canceled || !result.filePaths[0]) return { canceled: true };
    const summary = sessionsApi.importBackupFile(result.filePaths[0]);
    return { canceled: false, ...summary };
  });

  ipcMain.handle('backup:restore-snapshot', (_event, payload = {}) => {
    const name = str(payload.name, { name: 'backup name', max: 200 });
    const match = sessionsApi.backupSnapshots().find((snapshot) => snapshot.name === name);
    if (!match) throw new Error('Backup not found');
    const data = storage.safeReadJson(match.file, null);
    if (!data) throw new Error('Backup file could not be read');
    const summary = sessionsApi.restoreBackupPayload(data, { merge: false });
    return summary;
  });

  /* --------------------------- exports / downloads ------------------------ */

  ipcMain.handle('downloads:info', () => downloadInfo());
  ipcMain.handle('downloads:reveal', () => {
    const info = downloadInfo();
    if (info.artifacts.length) {
      shell.showItemInFolder(info.artifacts[0].file);
      return true;
    }
    shell.openPath(path.join(app.getAppPath(), 'release'));
    return false;
  });

  /* ------------------------------ dashboard ------------------------------- */

  ipcMain.handle('dashboard:data', () => buildDashboard());

  ipcMain.handle('window:minimize', () => mainWindow && mainWindow.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return false;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.handle('window:close', () => mainWindow && mainWindow.close());
  ipcMain.handle('window:state', () => ({ maximized: Boolean(mainWindow && mainWindow.isMaximized()) }));

  ipcMain.handle('app:open-storage-file', async (_event, payload = {}) => {
    const relative = str(payload.relative, { name: 'file name', max: 200 });
    const base = storage.dataDir();
    const file = path.resolve(base, relative);
    if (!file.startsWith(path.resolve(base) + path.sep)) throw new Error('Invalid path');
    if (!fs.existsSync(file)) throw new Error('File not found');
    await shell.openPath(file);
    return true;
  });
}

/* --------------------------------- window --------------------------------- */

function applyCsp() {
  const session = require('electron').session.defaultSession;
  session.webRequest.onHeadersReceived((details, callback) => {
    const csp = [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self' ws://localhost:* http://localhost:*",
      "worker-src 'self' blob:",
      "media-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
    ].join('; ');
    callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } });
  });
}

function createWindow() {
  const settings = storage.getSettings();
  nativeTheme.themeSource = settings.theme;
  const isMac = process.platform === 'darwin';

  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    // macOS keeps its native traffic lights inset into our custom title bar;
    // every other platform uses the frameless window with drawn controls.
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 15, y: 14 } } : { frame: false }),
    backgroundColor: settings.theme === 'dark' ? '#0b1220' : '#f4f8ff',
    title: 'CommandNotes',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webviewTag: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const target = new URL(url);
    if (target.origin !== new URL(mainWindow.webContents.getURL() || 'file://local').origin) {
      event.preventDefault();
    }
  });

  mainWindow.on('maximize', () => emit('window:maximized', true));
  mainWindow.on('unmaximize', () => emit('window:maximized', false));

  mainWindow.on('close', () => {
    if (terminals) terminals.disposeAll();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  if (isDev) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    const index = path.join(__dirname, '..', 'dist', 'index.html');
    if (!fs.existsSync(index)) {
      mainWindow.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(
          `<body style="font-family:Segoe UI,sans-serif;padding:40px;background:#f4f8ff;color:#0f172a"><h2>CommandNotes UI is not built</h2><p>Run <code>npm run build</code> and start the app again.</p></body>`
        )}`
      );
    } else {
      mainWindow.loadFile(index);
    }
  }
}

function buildApplicationMenu() {
  if (process.platform !== 'darwin') {
    // Windows and Linux use the in-window title bar controls.
    Menu.setApplicationMenu(null);
    return;
  }
  // macOS needs the standard Edit roles for Cmd+C/V in text fields, plus the
  // app menu for Cmd+Q, hide and About.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'fileMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' },
    ])
  );
}

function registerPdfProtocol() {
  protocol.handle('commandnotes-pdf', async (request) => {
    try {
      const url = new URL(request.url);
      const name = path.basename(decodeURIComponent(url.pathname));
      if (!/^preview-[A-Za-z0-9-]+\.pdf$/.test(name)) return new Response('Not found', { status: 404 });
      const file = path.join(storage.sub('temp'), name);
      if (!fs.existsSync(file)) return new Response('Not found', { status: 404 });
      const response = await net.fetch(pathToFileURL(file).toString());
      return new Response(response.body, {
        status: 200,
        headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline' },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}

if (gotLock) {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    buildApplicationMenu();
    terminals = new TerminalManager(emit);
    terminals.refreshShells();
    storage.ensureLayout();
    applyCsp();
    registerPdfProtocol();
    registerIpc();
    createWindow();
    sessionsApi.maybeAutoBackup();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on('before-quit', () => {
    try {
      if (terminals) terminals.disposeAll();
    } catch {
      /* ignore */
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
