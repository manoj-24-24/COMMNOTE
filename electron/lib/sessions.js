'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const storage = require('./storage');
const { markdownForSession, generateNotesForSession } = require('./notes');
const { redactSensitive } = require('./capture');

const DEFAULT_COLLECTIONS = [
  { id: 'docker-basics', name: 'Docker Basics', icon: 'docker', color: '#2496ed', builtin: true },
  { id: 'git-commands', name: 'Git Commands', icon: 'git', color: '#f05032', builtin: true },
  { id: 'linux-basics', name: 'Linux Basics', icon: 'linux', color: '#f6c445', builtin: true },
  { id: 'python-practice', name: 'Python Practice', icon: 'python', color: '#3776ab', builtin: true },
  { id: 'windows-cmd', name: 'Windows CMD', icon: 'windows', color: '#00a4ef', builtin: true },
  { id: 'powershell', name: 'PowerShell', icon: 'powershell', color: '#5391fe', builtin: true },
  { id: 'sql-commands', name: 'SQL Commands', icon: 'sql', color: '#e38c00', builtin: true },
  { id: 'networking', name: 'Networking', icon: 'network', color: '#10b981', builtin: true },
];

const ID_RE = /^[A-Za-z0-9_-]{4,80}$/;

function assertId(id) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('Invalid identifier');
  return id;
}

function nowIso() {
  return new Date().toISOString();
}

function sessionFile(id) {
  return storage.sub('sessions', `${assertId(id)}.json`);
}

function notesFile(id) {
  return storage.sub('notes', `${assertId(id)}.md`);
}

function ensure() {
  storage.ensureLayout();
}

function readJson(file, fallback) {
  return storage.safeReadJson(file, fallback);
}

function sortByUpdated(list) {
  return list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function listSessions() {
  ensure();
  const out = [];
  for (const file of storage.listJsonFiles(storage.sub('sessions'))) {
    const session = readJson(file, null);
    if (!session || !session.id) continue;
    out.push(summarize(session));
  }
  return sortByUpdated(out);
}

function summarize(session) {
  const commands = Array.isArray(session.commands) ? session.commands : [];
  const notes = Array.isArray(session.notes) ? session.notes : [];
  return {
    id: session.id,
    name: session.name,
    topic: session.topic,
    os: session.os,
    shell: session.shell,
    status: session.status,
    recording: session.recording,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    endedAt: session.endedAt || null,
    commandCount: commands.length,
    noteCount: notes.length,
    failedCount: commands.filter((c) => typeof c.exitCode === 'number' && c.exitCode !== 0).length,
    durationMs: session.endedAt ? new Date(session.endedAt) - new Date(session.createdAt) : Date.now() - new Date(session.createdAt),
    redactedCount: commands.filter((c) => c.redacted).length,
  };
}

function getSession(id) {
  return readJson(sessionFile(id), null);
}

function saveSession(session) {
  if (!session || !session.id) throw new Error('Session is missing an id');
  assertId(session.id);
  ensure();
  session.updatedAt = nowIso();
  storage.writeJsonAtomicSync(sessionFile(session.id), session);
  try {
    fs.writeFileSync(notesFile(session.id), markdownForSession(session), 'utf8');
  } catch {
    /* notes markdown is a convenience copy; JSON remains the source of truth */
  }
  maybeAutoBackup();
  return session;
}

function createSession({ name, topic, shell }) {
  ensure();
  const id = crypto.randomUUID();
  const session = {
    id,
    name: (name || 'Untitled practice').slice(0, 120),
    topic: (topic || 'General').slice(0, 80),
    os: process.platform,
    shell: shell || null,
    status: 'active',
    recording: 'recording',
    startedAt: nowIso(),
    createdAt: nowIso(),
    updatedAt: nowIso(),
    endedAt: null,
    cwd: '',
    transcript: [],
    commands: [],
    notes: [],
  };
  saveSession(session);
  return session;
}

function deleteSession(id) {
  const file = sessionFile(id);
  const md = notesFile(id);
  try {
    if (fs.existsSync(file)) fs.unlinkSync(file);
    if (fs.existsSync(md)) fs.unlinkSync(md);
    return true;
  } catch (error) {
    throw new Error(`Could not delete session: ${error.message}`);
  }
}

function finishSession(id, status = 'finished') {
  const session = getSession(id);
  if (!session) throw new Error('Session not found');
  session.status = status;
  if (status === 'finished') session.endedAt = nowIso();
  session.recording = 'stopped';
  saveSession(session);
  return session;
}

function refreshNotes(session) {
  session.notes = generateNotesForSession(session);
  return session.notes;
}

/* ------------------------------- collections ------------------------------ */

function collectionsFile() {
  return storage.sub('collections', 'collections.json');
}

function listCollections() {
  ensure();
  let stored = readJson(collectionsFile(), null);
  if (!Array.isArray(stored)) {
    stored = DEFAULT_COLLECTIONS.map((c) => ({ ...c }));
    storage.writeJsonAtomicSync(collectionsFile(), stored);
  }
  const sessions = listSessions();
  const notes = allNotes({ sessions });
  return stored.map((collection) => ({
    ...collection,
    sessionCount: sessions.filter((s) => s.topic === collection.name).length,
    noteCount: notes.filter((n) => n.category === collection.name).length,
  }));
}

function saveCollections(list) {
  storage.writeJsonAtomicSync(collectionsFile(), list);
  return list;
}

function createCollection({ name, color, icon }) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Collection name is required');
  if (clean.length > 60) throw new Error('Collection name is too long');
  const existing = readJson(collectionsFile(), DEFAULT_COLLECTIONS.slice());
  if (existing.some((c) => c.name.toLowerCase() === clean.toLowerCase())) {
    throw new Error('A collection with that name already exists');
  }
  const collection = {
    id: `col-${crypto.randomUUID()}`,
    name: clean,
    color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#2563eb',
    icon: typeof icon === 'string' ? icon.slice(0, 20) : 'folder',
    builtin: false,
    createdAt: nowIso(),
  };
  saveCollections([...existing, collection]);
  return collection;
}

function renameCollection(id, name) {
  const clean = String(name || '').trim();
  if (!clean) throw new Error('Collection name is required');
  const list = readJson(collectionsFile(), DEFAULT_COLLECTIONS.slice());
  const target = list.find((c) => c.id === id);
  if (!target) throw new Error('Collection not found');
  const oldName = target.name;
  target.name = clean.slice(0, 60);
  saveCollections(list);
  // keep sessions in sync with the renamed topic
  for (const summary of listSessions()) {
    if (summary.topic !== oldName) continue;
    const session = getSession(summary.id);
    if (!session) continue;
    session.topic = target.name;
    for (const note of session.notes || []) note.category = target.name;
    saveSession(session);
  }
  return target;
}

function deleteCollection(id) {
  const list = readJson(collectionsFile(), DEFAULT_COLLECTIONS.slice());
  const target = list.find((c) => c.id === id);
  if (!target) throw new Error('Collection not found');
  saveCollections(list.filter((c) => c.id !== id));
  return true;
}

/* ---------------------------------- notes --------------------------------- */

function allNotes({ sessions } = {}) {
  const list = sessions || listSessions();
  const notes = [];
  for (const summary of list) {
    const session = getSession(summary.id);
    if (!session) continue;
    for (const note of session.notes || []) {
      notes.push({
        ...note,
        sessionId: session.id,
        sessionName: session.name,
        shell: session.shell,
      });
    }
  }
  return notes.sort((a, b) => String(b.practiceDate || '').localeCompare(String(a.practiceDate || '')));
}

function updateNote(sessionId, noteId, patch) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const note = (session.notes || []).find((n) => n.id === noteId);
  if (!note) throw new Error('Note not found');
  if (typeof patch.personalNotes === 'string') note.personalNotes = patch.personalNotes.slice(0, 20000);
  if (typeof patch.explanation === 'string') {
    note.explanation = patch.explanation.slice(0, 4000);
    note.source = 'edited';
  }
  if (typeof patch.title === 'string' && patch.title.trim()) note.title = patch.title.trim().slice(0, 200);
  if (typeof patch.category === 'string' && patch.category.trim()) note.category = patch.category.trim().slice(0, 80);
  note.updatedAt = nowIso();
  saveSession(session);
  return note;
}

function deleteNote(sessionId, noteId) {
  const session = getSession(sessionId);
  if (!session) throw new Error('Session not found');
  const before = (session.notes || []).length;
  session.notes = (session.notes || []).filter((n) => n.id !== noteId);
  if (session.notes.length === before) throw new Error('Note not found');
  saveSession(session);
  return true;
}

/* -------------------------------- exports --------------------------------- */

function exportsFile() {
  return storage.sub('exports.json');
}

function listExports() {
  ensure();
  const list = readJson(exportsFile(), []);
  return Array.isArray(list) ? list.slice(0, 200) : [];
}

function addExport(entry) {
  const list = listExports();
  const record = {
    id: crypto.randomUUID(),
    createdAt: nowIso(),
    ...entry,
  };
  storage.writeJsonAtomicSync(exportsFile(), [record, ...list].slice(0, 200));
  return record;
}

function clearExports() {
  storage.writeJsonAtomicSync(exportsFile(), []);
  return true;
}

/* -------------------------------- backups --------------------------------- */

function backupDir() {
  return storage.sub('backups');
}

function backupSnapshots() {
  ensure();
  let files = [];
  try {
    files = fs
      .readdirSync(backupDir())
      .filter((name) => name.startsWith('backup-') && name.endsWith('.json'))
      .map((name) => path.join(backupDir(), name));
  } catch {
    return [];
  }
  return files
    .map((file) => {
      let size = 0;
      let mtime = 0;
      try {
        const stat = fs.statSync(file);
        size = stat.size;
        mtime = stat.mtimeMs;
      } catch {
        /* ignore */
      }
      return { file, name: path.basename(file), size, mtime, createdAt: new Date(mtime).toISOString() };
    })
    .sort((a, b) => b.mtime - a.mtime);
}

function collectBackupPayload() {
  const sessions = [];
  for (const summary of listSessions()) {
    const session = getSession(summary.id);
    if (session) sessions.push(session);
  }
  return {
    app: 'CommandNotes',
    version: 1,
    createdAt: nowIso(),
    platform: process.platform,
    settings: storage.getSettings(),
    collections: readJson(collectionsFile(), DEFAULT_COLLECTIONS),
    exports: listExports(),
    sessions,
  };
}

let lastBackupAt = 0;
function maybeAutoBackup(force = false) {
  const settings = storage.getSettings();
  if (!settings.autoBackup) return null;
  const interval = Math.max(1, settings.backupFrequencyDays) * 24 * 60 * 60 * 1000;
  if (!force && Date.now() - lastBackupAt < interval) return null;
  const existing = backupSnapshots();
  if (!force && existing.length && Date.now() - existing[0].mtime < interval) {
    lastBackupAt = Date.now();
    return null;
  }
  return writeBackupSnapshot();
}

function writeBackupSnapshot() {
  ensure();
  const payload = collectBackupPayload();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const file = path.join(backupDir(), `backup-${stamp}.json`);
  storage.writeJsonAtomicSync(file, payload);
  lastBackupAt = Date.now();
  const snapshots = backupSnapshots();
  const settings = storage.getSettings();
  const keep = Math.max(3, Math.min(50, Number(settings.backupKeep) || 10));
  for (const old of snapshots.slice(keep)) {
    try {
      fs.unlinkSync(old.file);
    } catch {
      /* ignore */
    }
  }
  return { file, name: path.basename(file), size: fs.statSync(file).size, createdAt: payload.createdAt, sessions: payload.sessions.length };
}

function mergeSessions(incoming) {
  if (!Array.isArray(incoming)) throw new Error('Backup does not contain sessions');
  let imported = 0;
  for (const raw of incoming) {
    if (!raw || typeof raw !== 'object') continue;
    if (raw.id && getSession(raw.id)) {
      const copy = { ...raw, id: crypto.randomUUID(), name: `${raw.name || 'Imported session'} (imported)` };
      copy.notes = (copy.notes || []).map((note) => ({ ...note, id: `note-${crypto.randomUUID()}` }));
      saveSession(copy);
      imported += 1;
    } else if (raw.id && ID_RE.test(raw.id)) {
      saveSession(raw);
      imported += 1;
    }
  }
  return imported;
}

function restoreBackupPayload(payload, { merge = false } = {}) {
  if (!payload || payload.app !== 'CommandNotes' || !Array.isArray(payload.sessions)) {
    throw new Error('This file is not a CommandNotes backup');
  }
  if (!merge) {
    for (const file of storage.listJsonFiles(storage.sub('sessions'))) {
      try {
        fs.unlinkSync(file);
      } catch {
        /* ignore */
      }
    }
  }
  const imported = mergeSessions(payload.sessions);
  if (Array.isArray(payload.collections) && !merge) {
    storage.writeJsonAtomicSync(collectionsFile(), payload.collections);
  }
  if (Array.isArray(payload.exports) && !merge) {
    storage.writeJsonAtomicSync(exportsFile(), payload.exports);
  }
  return { imported, merged: merge };
}

function exportBackup(destination) {
  ensure();
  const payload = collectBackupPayload();
  const settings = storage.getSettings();
  const redacted = settings.redactSensitive;
  if (redacted) {
    for (const session of payload.sessions) {
      for (const command of session.commands || []) {
        command.command = redactSensitive(command.command, true).text;
        command.output = redactSensitive(command.output, true).text;
      }
      for (const note of session.notes || []) {
        note.command = redactSensitive(note.command, true).text;
        note.output = redactSensitive(note.output, true).text;
      }
    }
  }
  storage.writeJsonAtomicSync(destination, payload);
  return { file: destination, sessions: payload.sessions.length };
}

function importBackupFile(file) {
  const payload = readJson(file, null);
  if (!payload) throw new Error('Could not read that backup file');
  return restoreBackupPayload(payload, { merge: true });
}

module.exports = {
  DEFAULT_COLLECTIONS,
  ensure,
  listSessions,
  getSession,
  createSession,
  saveSession,
  deleteSession,
  finishSession,
  summarize,
  refreshNotes,
  listCollections,
  createCollection,
  renameCollection,
  deleteCollection,
  allNotes,
  updateNote,
  deleteNote,
  listExports,
  addExport,
  clearExports,
  backupSnapshots,
  writeBackupSnapshot,
  maybeAutoBackup,
  exportBackup,
  importBackupFile,
  restoreBackupPayload,
  collectBackupPayload,
  assertId,
};
