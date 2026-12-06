'use strict';

const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { detectShells, buildLaunchPlan } = require('./shells');
const { TerminalCapture, redactSensitive, looksLikeSensitivePrompt } = require('./capture');
const storage = require('./storage');
const sessionsApi = require('./sessions');
const { buildNote } = require('./notes');

let ptyModule = null;
function loadPty() {
  if (!ptyModule) {
    // Required lazily so a missing native module produces a readable error in the UI.
    ptyModule = require('node-pty');
  }
  return ptyModule;
}

const MAX_TERMINALS = 8;

class TerminalManager {
  constructor(emit) {
    this.emit = emit || (() => {});
    this.terminals = new Map();
    this.saveTimers = new Map();
    this.sessionCache = new Map();
    this.shells = [];
  }

  /**
   * One authoritative in-memory session object is shared by command and
   * transcript capture. Without this, a transcript save carrying an older
   * snapshot could overwrite freshly captured commands on disk.
   */
  _session(sessionId) {
    if (!sessionId) return null;
    if (this.sessionCache.has(sessionId)) return this.sessionCache.get(sessionId);
    const session = sessionsApi.getSession(sessionId);
    if (session) this.sessionCache.set(sessionId, session);
    return session;
  }

  invalidateSession(sessionId) {
    if (sessionId) this.sessionCache.delete(sessionId);
  }

  refreshShells() {
    this.shells = detectShells();
    return this.shells;
  }

  listShells() {
    if (!this.shells.length) this.refreshShells();
    return this.shells;
  }

  list() {
    return [...this.terminals.values()].map((term) => ({
      id: term.id,
      title: term.title,
      shell: term.shell,
      cwd: term.cwd,
      sessionId: term.sessionId,
      alive: term.alive,
      exitCode: term.exitCode,
      integrationMode: term.integrationMode,
      createdAt: term.createdAt,
    }));
  }

  create({ shellId, cols = 100, rows = 30, cwd, sessionId = null } = {}) {
    if (this.terminals.size >= MAX_TERMINALS) {
      throw new Error(`You can open at most ${MAX_TERMINALS} terminals at once. Close one first.`);
    }
    const shells = this.listShells();
    let shell = shells.find((item) => item.id === shellId);
    if (!shell) shell = shells[0];
    if (!shell) throw new Error('No compatible shell was found on this computer.');

    const plan = buildLaunchPlan(shell, storage.dataDir());
    let workingDir = cwd && typeof cwd === 'string' && cwd.trim() ? cwd.trim() : plan.cwd;
    try {
      if (!require('node:fs').existsSync(workingDir)) workingDir = os.homedir();
    } catch {
      workingDir = os.homedir();
    }

    const safeCols = clampInt(cols, 20, 400, 100);
    const safeRows = clampInt(rows, 5, 200, 30);
    const pty = loadPty();

    const proc = pty.spawn(plan.file, plan.args, {
      name: 'xterm-256color',
      cols: safeCols,
      rows: safeRows,
      cwd: workingDir,
      env: plan.env,
      useConpty: process.platform === 'win32' ? true : undefined,
    });

    const id = `term-${crypto.randomUUID()}`;
    const term = {
      id,
      title: `${shell.label}`,
      shell: {
        id: shell.id,
        label: shell.label,
        path: shell.path,
        kind: shell.integration || 'plain',
        integration: Boolean(plan.integrationMode),
        platform: process.platform,
      },
      cwd: workingDir,
      sessionId,
      alive: true,
      exitCode: null,
      integrationMode: plan.integrationMode,
      createdAt: new Date().toISOString(),
      history: '',
      seq: 0,
      proc,
      capture: null,
    };

    const capture = new TerminalCapture({
      onCapture: (captureEvent) => this._recordCommand(term, captureEvent),
      onOutput: (outputEvent) => this._updateCommandOutput(term, outputEvent),
      onTranscript: (entry) => this._recordTranscript(term, entry),
      onCwd: (cwdPath) => {
        term.cwd = cwdPath;
        const session = this._session(term.sessionId);
        if (session) {
          session.cwd = cwdPath;
          this._saveSessionSoon(session);
        }
        this.emit('pty:cwd', { id: term.id, cwd: cwdPath });
      },
    });
    capture.setEnabled(this._isRecording(term));
    term.capture = capture;

    proc.onData((data) => {
      term.seq += 1;
      term.history += data;
      if (term.history.length > 240000) term.history = term.history.slice(-200000);
      this.emit('pty:data', { id, data, seq: term.seq });
      try {
        capture.feed(data);
      } catch (error) {
        // capture problems must never kill the terminal
        console.error('capture error', error);
      }
    });

    proc.onExit(({ exitCode }) => {
      term.alive = false;
      term.exitCode = exitCode;
      this.emit('pty:exit', { id, exitCode, shell: term.shell, sessionId: term.sessionId });
    });

    this.terminals.set(id, term);
    this.emit('pty:created', {
      id,
      title: term.title,
      shell: term.shell,
      cwd: term.cwd,
      sessionId,
      integrationMode: term.integrationMode,
    });
    return {
      id,
      title: term.title,
      shell: term.shell,
      cwd: term.cwd,
      sessionId,
      integrationMode: term.integrationMode,
    };
  }

  _isRecording(term) {
    if (!term.sessionId) return false;
    const session = this._session(term.sessionId);
    return Boolean(session && session.recording === 'recording');
  }

  _recordCommand(term, event) {
    if (!term.sessionId) return;
    const settings = storage.getSettings();
    const session = this._session(term.sessionId);
    if (!session || session.recording !== 'recording') return;

    let commandText = settings.captureCommandText ? event.command : '';
    let outputText = event.output || '';
    let redacted = false;
    if (settings.redactSensitive) {
      const c = redactSensitive(commandText, true);
      const o = redactSensitive(outputText, true);
      commandText = c.text;
      outputText = o.text;
      redacted = c.redacted || o.redacted;
    }
    if (!commandText) return;

    const command = {
      id: crypto.randomUUID(),
      command: commandText,
      output: outputText,
      exitCode: typeof event.exitCode === 'number' ? event.exitCode : null,
      startedAt: new Date(event.startedAt || Date.now()).toISOString(),
      endedAt: new Date(event.endedAt || Date.now()).toISOString(),
      cwd: term.cwd,
      os: process.platform,
      shell: term.shell.id,
      redacted,
      fallback: Boolean(event.fallback),
    };
    if (event.pendingOutput) term.pendingCommandId = command.id;
    session.commands = [...(session.commands || []), command];
    session.notes = [...(session.notes || []), buildNote(command, { session, index: session.commands.length - 1 })];
    session.updatedAt = new Date().toISOString();
    this._saveSessionSoon(session);
    this.emit('capture:command', {
      sessionId: session.id,
      terminalId: term.id,
      command,
      note: session.notes[session.notes.length - 1],
      count: session.commands.length,
    });
  }

  /** Attaches streamed output to the command a hookless shell is still running. */
  _updateCommandOutput(term, event) {
    if (!term.sessionId || !term.pendingCommandId) return;
    const session = this._session(term.sessionId);
    if (!session || !Array.isArray(session.commands)) return;
    const index = session.commands.findIndex((item) => item.id === term.pendingCommandId);
    if (index === -1) return;
    const settings = storage.getSettings();
    let output = event.output || '';
    let redacted = Boolean(session.commands[index].redacted);
    if (settings.redactSensitive) {
      const o = redactSensitive(output, true);
      output = o.text;
      redacted = redacted || o.redacted;
    }
    const command = { ...session.commands[index], output, redacted };
    session.commands = session.commands.map((item, i) => (i === index ? command : item));
    if (Array.isArray(session.notes) && session.notes[index]) {
      session.notes = session.notes.map((note, i) =>
        i === index ? buildNote(command, { session, index }) : note
      );
    }
    session.updatedAt = new Date().toISOString();
    this._saveSessionSoon(session);
    this.emit('capture:update', {
      sessionId: session.id,
      terminalId: term.id,
      commandId: command.id,
      command,
      note: Array.isArray(session.notes) ? session.notes[index] : null,
      done: Boolean(event.done),
    });
    if (event.done) term.pendingCommandId = null;
  }

  _recordTranscript(term, entry) {
    if (!term.sessionId) return;
    const session = this._session(term.sessionId);
    if (!session || session.recording !== 'recording') return;
    if (!Array.isArray(session.transcript)) session.transcript = [];
    session.transcript.push({ at: new Date(entry.at).toISOString(), text: entry.text });
    if (session.transcript.length > 4000) session.transcript = session.transcript.slice(-3000);
    this._saveSessionSoon(session);
  }

  _saveSessionSoon(session) {
    const existing = this.saveTimers.get(session.id);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.saveTimers.delete(session.id);
      try {
        sessionsApi.saveSession(session);
        this.emit('session:updated', { id: session.id });
      } catch (error) {
        console.error('could not save session', error);
      }
    }, 350);
    this.saveTimers.set(session.id, timer);
  }

  flushSession(sessionId) {
    // Emit any capture still waiting on trailing ConPTY output before saving.
    for (const term of this.terminals.values()) {
      if (term.sessionId === sessionId && term.capture) {
        try {
          term.capture.flush();
        } catch (error) {
          console.error('capture flush error', error);
        }
      }
    }
    const timer = this.saveTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.saveTimers.delete(sessionId);
    }
    const session = this._session(sessionId);
    if (session) sessionsApi.saveSession(session);
  }

  history({ id }) {
    const term = this.terminals.get(id);
    if (!term) return { data: '', seq: 0 };
    return { data: term.history, seq: term.seq };
  }

  write({ id, data }) {
    const term = this.terminals.get(id);
    if (!term || !term.alive) return false;
    if (typeof data !== 'string' || data.length > 100000) return false;
    term.proc.write(data);
    return true;
  }

  resize({ id, cols, rows }) {
    const term = this.terminals.get(id);
    if (!term || !term.alive) return false;
    term.proc.resize(clampInt(cols, 20, 400, 100), clampInt(rows, 5, 200, 30));
    return true;
  }

  /** Called by the renderer when the user submits a line; used for shells without hooks. */
  submitLine({ id, line }) {
    const term = this.terminals.get(id);
    if (!term) return false;
    const sensitive = looksLikeSensitivePrompt(term.capture.recentText);
    term.capture.setTypedLine(line, { sensitive });
    if (!term.integrationMode) {
      term.capture.submitFallbackCommand(line);
    }
    return true;
  }

  kill({ id }) {
    const term = this.terminals.get(id);
    if (!term) return false;
    try {
      if (term.alive) term.proc.kill();
    } catch {
      /* already gone */
    }
    term.alive = false;
    this.terminals.delete(id);
    if (term.sessionId) this.flushSession(term.sessionId);
    this.emit('pty:closed', { id });
    return true;
  }

  attachSession({ id, sessionId }) {
    const term = this.terminals.get(id);
    if (!term) return false;
    term.sessionId = sessionId;
    term.capture.setEnabled(this._isRecording(term));
    return true;
  }

  setRecordingForSession(sessionId, mode) {
    const session = this._session(sessionId);
    if (session) session.recording = mode;
    for (const term of this.terminals.values()) {
      if (term.sessionId === sessionId) term.capture.setEnabled(mode === 'recording');
    }
  }

  disposeAll() {
    for (const term of this.terminals.values()) {
      try {
        if (term.alive) term.proc.kill();
      } catch {
        /* ignore */
      }
      if (term.sessionId) {
        try {
          this.flushSession(term.sessionId);
        } catch {
          /* ignore */
        }
      }
    }
    this.terminals.clear();
    this.sessionCache.clear();
  }
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

module.exports = { TerminalManager, MAX_TERMINALS };
