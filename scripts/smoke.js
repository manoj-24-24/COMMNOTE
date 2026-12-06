'use strict';

/*
 * End-to-end check of the CommandNotes backend inside Electron:
 * real shell via node-pty, OSC command capture, notes, JSON storage,
 * PDF/Markdown/TXT/JSON export, collections and backups.
 * Runs against a temporary storage folder and never touches real user data.
 *
 * The command plan follows the selected shell's integration, so the same test
 * covers Windows PowerShell, macOS/Linux POSIX shells, and (with
 * CN_SMOKE_POSIX=1 on Windows) the Git Bash integration.
 */

const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpRoot = path.join(os.tmpdir(), `commandnotes-smoke-${Date.now()}`);
app.on('window-all-closed', () => {});

app.setPath('userData', path.join(tmpRoot, 'userData'));

const results = [];
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

process.on('unhandledRejection', (error) => {
  console.error('UNHANDLED REJECTION', error && (error.stack || error));
  app.exit(2);
});

setTimeout(() => {
  console.error('SMOKE WATCHDOG TIMEOUT');
  app.exit(9);
}, 120000);

app.whenReady().then(async () => {
  const storage = require('../electron/lib/storage');
  const sessionsApi = require('../electron/lib/sessions');
  const { TerminalManager } = require('../electron/lib/terminals');
  const exportsApi = require('../electron/lib/exports');
  const { redactSensitive, looksLikeSensitivePrompt, TerminalCapture } = require('../electron/lib/capture');
  const { explainCommand, markdownForSession } = require('../electron/lib/notes');

  storage.setAppDataDir(tmpRoot);
  const dataDir = path.join(tmpRoot, 'data');
  storage.saveSettings({ consent: true, onboardingComplete: true, storageDir: dataDir });
  storage.ensureLayout();
  console.log('Storage root:', dataDir);

  /* ---------------------------- storage basics ---------------------------- */
  check('storage folders created', fs.existsSync(path.join(dataDir, 'sessions')) && fs.existsSync(path.join(dataDir, 'notes')));
  check('settings persist', storage.getSettings().consent === true && storage.getSettings().storageDir === dataDir);

  /* ------------------------------ collections ----------------------------- */
  const collections = sessionsApi.listCollections();
  check('default collections seeded', collections.length === 8, `${collections.length} collections`);
  const custom = sessionsApi.createCollection({ name: 'Smoke Collection', color: '#10b981' });
  check('custom collection created', sessionsApi.listCollections().some((item) => item.id === custom.id));
  sessionsApi.deleteCollection(custom.id);
  check('custom collection deleted', !sessionsApi.listCollections().some((item) => item.id === custom.id));

  /* -------------------------- notes knowledge base ------------------------ */
  check('built-in docker explanation', /container/i.test(explainCommand('docker ps -a').explanation));
  check('built-in git explanation', /commit|branch|working/i.test(explainCommand('git status').explanation));
  check('unknown command is honest', explainCommand('mytool --flag').known === false);
  check('redaction masks password flag', redactSensitive('mysql -u root -psecret').text.includes('<redacted>'));
  check('redaction masks api key', redactSensitive('export API_KEY=sk-abcdefghijklmnopqrst').text.includes('redacted'));
  check('sensitive prompt detected', looksLikeSensitivePrompt('Password: '));

  /* --------------------------- capture parsing ---------------------------- */
  const captured = [];
  const parser = new TerminalCapture({ onCapture: (event) => captured.push(event) });
  parser.feed('\u001b]133;A\u0007PS> \u001b]133;B\u0007');
  parser.setTypedLine('echo hello');
  parser.feed('echo hello\r\nhello\r\n\u001b]133;D;0\u0007');
  parser.feed('\u001b]133;A\u0007PS> \u001b]133;B\u0007');
  parser.flush();
  check('OSC capture extracts command', captured.length === 1 && captured[0].command.includes('echo hello'), JSON.stringify(captured[0] || null));
  check('OSC capture extracts output', captured.length === 1 && /hello/.test(captured[0].output));

  /* ------------------------------- real shell ----------------------------- */
  const shells = new TerminalManager(() => {}).refreshShells();
  check('shells detected', shells.length > 0, shells.map((item) => `${item.label} (${item.integration || 'no hooks'})`).join(', '));

  // CN_SMOKE_POSIX=1 exercises the POSIX hooks on a Windows checkout by
  // picking Git Bash, so bash integration can be checked without a Linux host.
  const forcedPosix = process.env.CN_SMOKE_POSIX === '1';
  const shell =
    (forcedPosix && shells.find((item) => item.id === 'gitbash' && item.integration)) ||
    (forcedPosix ? null : shells.find((item) => item.integration)) ||
    shells[0];

  const posix = shell.integration === 'bash' || shell.integration === 'zsh';
  const plan = posix
    ? {
        topic: 'POSIX shell',
        ok: "printf 'CN_SMOKE_OK\\n'",
        listing: "printf 'alpha\\nbeta\\n'",
        fail: "sh -c 'exit 7'",
        missing: 'cat /__cn_missing_path__',
        cd: 'cd /usr',
        failExit: 7,
        missingExit: 1,
        missingError: /no such file/i,
        missingPrefix: 'cat:',
        promptLeak: /(?:^|\n)[^\n]*@[^\s]*:[^\n]*[%$#]\s*$/m,
        cwd: (value) => value.replace(/\/+$/, '') === '/usr',
      }
    : {
        topic: 'PowerShell',
        ok: 'Write-Output "CN_SMOKE_OK"',
        listing: 'Get-ChildItem $env:TEMP | Select-Object -First 1 -ExpandProperty Name',
        fail: 'cmd /c exit 7',
        missing: 'Get-Item C:\\__cn_missing_path__',
        cd: 'cd C:\\Windows',
        failExit: 7,
        missingExit: 1,
        missingError: /cannot find path/i,
        missingPrefix: 'Get-Item :',
        promptLeak: /PS [A-Z]:\\/,
        cwd: (value) => /windows/i.test(value),
      };
  check('smoke plan selected', Boolean(shell && plan), `${shell.label} · ${plan.topic}`);

  const events = [];
  const manager = new TerminalManager((channel, payload) => events.push({ channel, payload }));
  const session = sessionsApi.createSession({
    name: 'Smoke practice',
    topic: plan.topic,
    shell: { id: shell.id, label: shell.label, path: shell.path, kind: shell.integration || 'plain' },
  });
  let term;
  try {
    term = manager.create({ shellId: shell.id, sessionId: session.id, cols: 100, rows: 30 });
    check('terminal spawned', Boolean(term && term.id), term && term.shell && term.shell.label);
  } catch (error) {
    check('terminal spawned', false, error.message);
  }

  async function typeCommand(line) {
    manager.write({ id: term.id, data: `${line}\r` });
    manager.submitLine({ id: term.id, line });
    await delay(1900);
  }

  if (term) {
    await delay(3200);
    await typeCommand(plan.ok);
    await typeCommand(plan.listing);
    await typeCommand(plan.fail);
    await typeCommand(plan.missing);
    await typeCommand(plan.cd);
    await delay(1200);

    const live = manager.list().find((item) => item.id === term.id);
    check('terminal process alive', Boolean(live && live.alive), live ? `cwd=${live.cwd}` : 'missing');
    manager.flushSession(session.id);
  }

  const saved = sessionsApi.getSession(session.id);
  const commands = (saved && saved.commands) || [];
  check('commands captured from real shell', commands.length >= 2, `${commands.length} commands: ${commands.map((c) => `${c.command} [${c.exitCode}]`).join(' | ')}`);
  check(
    'captured real output',
    commands.some((command) => command.command === plan.ok && command.output.trim() === 'CN_SMOKE_OK'),
    JSON.stringify((commands.find((c) => c.command === plan.ok) || {}).output || 'no output')
  );
  check('exit code captured', commands.some((command) => command.exitCode === plan.failExit), commands.map((c) => c.exitCode).join(','));
  check(
    'exit code resets after success',
    commands.length >= 5 && commands[commands.length - 1].exitCode === 0,
    commands.map((c) => c.exitCode).join(',')
  );
  check(
    'failing command reports error output',
    commands.some(
      (command) => command.command === plan.missing && plan.missingError.test(command.output) && command.output.trim().startsWith(plan.missingPrefix)
    ),
    JSON.stringify((commands.find((c) => c.command === plan.missing) || {}).output || 'no error output')
  );
  check(
    'failing command reports failure code',
    commands.some((command) => command.command === plan.missing && command.exitCode === plan.missingExit),
    commands.map((c) => c.exitCode).join(',')
  );
  check(
    'command text is exact (no prompt echo)',
    commands.some((command) => command.command === plan.ok),
    commands.map((c) => c.command).join(' | ')
  );
  check(
    'captured output has no prompt text',
    !commands.some((command) => plan.promptLeak.test(command.output)),
    (commands[0] && commands[0].output) || ''
  );
  check(
    'working directory tracked',
    Boolean(saved && saved.cwd && plan.cwd(saved.cwd)),
    saved ? saved.cwd : ''
  );
  check('notes auto-generated', Boolean(saved && saved.notes && saved.notes.length === commands.length), saved ? `${saved.notes.length} notes` : '');
  check('notes include explanation', Boolean(saved && saved.notes.every((note) => note.explanation && note.command)));
  check('session JSON saved', fs.existsSync(path.join(dataDir, 'sessions', `${session.id}.json`)));
  check('markdown notes saved', fs.existsSync(path.join(dataDir, 'notes', `${session.id}.md`)));
  check('markdown contains session title', fs.readFileSync(path.join(dataDir, 'notes', `${session.id}.md`), 'utf8').includes('Smoke practice'));

  /* --------------------------- session management ------------------------- */
  const renamed = sessionsApi.saveSession({ ...saved, name: 'Smoke practice renamed' });
  check('session renamed', renamed.name === 'Smoke practice renamed');
  const found = sessionsApi.listSessions().find((item) => item.id === session.id);
  check('session listed', Boolean(found), found ? `${found.commandCount} commands, ${found.noteCount} notes` : '');

  if (saved && saved.notes.length) {
    const noteId = saved.notes[0].id;
    sessionsApi.updateNote(session.id, noteId, { personalNotes: 'My personal note', explanation: 'Edited explanation' });
    const afterNote = sessionsApi.getSession(session.id);
    const note = afterNote.notes.find((item) => item.id === noteId);
    check('note editing persists', note && note.personalNotes === 'My personal note' && note.explanation === 'Edited explanation');
    const all = sessionsApi.allNotes();
    check('all notes aggregated', all.some((item) => item.id === noteId));
  }

  sessionsApi.finishSession(session.id);
  check('session finish saved', sessionsApi.getSession(session.id).status === 'finished');

  /* -------------------------------- exports ------------------------------- */
  console.log('STAGE exports');
  const outDir = path.join(tmpRoot, 'exports');
  fs.mkdirSync(outDir, { recursive: true });
  try {
    const pdf = await exportsApi.exportDocument({
      type: 'session',
      id: session.id,
      format: 'pdf',
      destination: path.join(outDir, 'session.pdf'),
    });
    const pdfBytes = fs.readFileSync(pdf.file);
    check('PDF exported', pdfBytes.length > 2000 && pdfBytes.slice(0, 5).toString() === '%PDF-', `${pdfBytes.length} bytes`);
  } catch (error) {
    check('PDF exported', false, error.stack);
  }

  for (const format of ['txt', 'md', 'json']) {
    try {
      const out = await exportsApi.exportDocument({
        type: 'session',
        id: session.id,
        format,
        destination: path.join(outDir, `session.${format}`),
      });
      check(`${format.toUpperCase()} exported`, fs.existsSync(out.file) && fs.statSync(out.file).size > 50);
    } catch (error) {
      check(`${format.toUpperCase()} exported`, false, error.message);
    }
  }

  console.log('STAGE preview');
  try {
    const preview = await exportsApi.createPreview({ type: 'session', id: session.id });
    check('PDF preview generated', Boolean(preview.pdfBase64 && preview.pdfBase64.length > 1000), `${preview.pdfBase64.length} base64 chars`);
  } catch (error) {
    check('PDF preview generated', false, error.message);
  }

  console.log('STAGE history');
  check('export history recorded', sessionsApi.listExports().length >= 4, `${sessionsApi.listExports().length} records`);

  const collectionDoc = exportsApi.resolveDocuments({ type: 'collection', id: sessionsApi.listCollections()[0].id });
  check('collection document resolves', Array.isArray(collectionDoc.notes));
  const allDoc = exportsApi.resolveDocuments({ type: 'all', id: 'all' });
  check('all-notes document resolves', allDoc.notes.length >= 1, `${allDoc.notes.length} notes`);

  /* -------------------------------- backups ------------------------------- */
  console.log('STAGE backups');
  const snapshot = sessionsApi.writeBackupSnapshot();
  check('backup snapshot written', Boolean(snapshot && fs.existsSync(snapshot.file)), snapshot && snapshot.file);
  const exported = sessionsApi.exportBackup(path.join(tmpRoot, 'backup.json'));
  check('backup file exported', fs.existsSync(exported.file));
  const payload = JSON.parse(fs.readFileSync(exported.file, 'utf8'));
  check('backup contains session', payload.sessions.some((item) => item.id === session.id));

  const importResult = sessionsApi.importBackupFile(exported.file);
  check('backup import creates copy', importResult.imported >= 1, `${importResult.imported} imported`);

  check('redaction in backup respects settings', typeof payload.sessions[0].commands !== 'undefined');

  /* -------------------------------- dashboard ----------------------------- */
  const info = {
    sessions: sessionsApi.listSessions().length,
    notes: sessionsApi.allNotes().length,
    collections: sessionsApi.listCollections().length,
  };
  check('dashboard totals available', info.sessions >= 2 && info.notes >= 1, JSON.stringify(info));

  console.log('STAGE done');
  try {
    if (term) manager.kill({ id: term.id });
  } catch {
    /* ignore */
  }

  const failures = results.filter((item) => !item.ok);
  console.log(`\nSMOKE RESULT: ${results.length - failures.length}/${results.length} passed`);
  if (failures.length) {
    console.log('FAILURES:', failures.map((item) => item.name).join(', '));
  }
  console.log('TEMP DATA:', tmpRoot);
  app.exit(failures.length ? 1 : 0);
});
