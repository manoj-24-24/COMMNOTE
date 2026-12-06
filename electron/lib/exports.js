'use strict';

const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { BrowserWindow } = require('electron');
const storage = require('./storage');
const sessionsApi = require('./sessions');
const { markdownForSession, explainCommand, generateNotesForSession } = require('./notes');

/* ----------------------------- document model ----------------------------- */

function sessionToDocument(session, notesOverride) {
  const notes = notesOverride || (session.notes && session.notes.length ? session.notes : generateNotesForSession(session));
  return {
    kind: 'session',
    id: session.id,
    title: session.name || 'Practice session',
    topic: session.topic || 'General',
    date: session.createdAt,
    meta: [
      ['Shell', session.shell ? session.shell.label : 'Unknown'],
      ['Operating system', session.os || 'Unknown'],
      ['Commands', String((session.commands || []).length)],
      ['Session started', formatDate(session.createdAt)],
    ],
    notes: notes.map((note, index) => ({ ...note, title: note.title || `${index + 1}. ${note.name || note.command}` })),
    sessions: [session],
  };
}

function resolveDocuments({ type, id }) {
  if (type === 'command') {
    for (const summary of sessionsApi.listSessions()) {
      const session = sessionsApi.getSession(summary.id);
      if (!session) continue;
      const note = (session.notes || []).find((n) => n.id === id);
      if (note) {
        return {
          kind: 'command',
          id: note.id,
          title: `${note.name || 'Command'} — ${session.name}`,
          topic: note.category || session.topic || 'General',
          date: session.createdAt,
          meta: [
            ['Shell', session.shell ? session.shell.label : 'Unknown'],
            ['Session', session.name],
            ['Practice date', formatDate(session.createdAt)],
          ],
          notes: [{ ...note, title: note.title || note.name || 'Command' }],
          sessions: [session],
        };
      }
    }
    throw new Error('Note not found');
  }

  if (type === 'session') {
    const session = sessionsApi.getSession(id);
    if (!session) throw new Error('Session not found');
    return sessionToDocument(session);
  }

  if (type === 'collection') {
    const collection = sessionsApi.listCollections().find((c) => c.id === id);
    if (!collection) throw new Error('Collection not found');
    const matched = sessionsApi
      .listSessions()
      .filter((summary) => summary.topic === collection.name)
      .map((summary) => sessionsApi.getSession(summary.id))
      .filter(Boolean);
    return {
      kind: 'collection',
      id: collection.id,
      title: collection.name,
      topic: collection.name,
      date: new Date().toISOString(),
      meta: [
        ['Collection', collection.name],
        ['Sessions', String(matched.length)],
        ['Notes', String(matched.reduce((total, session) => total + (session.notes || []).length, 0))],
        ['Generated', formatDate(new Date().toISOString())],
      ],
      notes: matched.flatMap((session) =>
        (session.notes || []).map((note) => ({ ...note, sessionName: session.name, shell: session.shell, practiceDate: note.practiceDate || session.createdAt }))
      ),
      sessions: matched,
    };
  }

  if (type === 'all') {
    const all = sessionsApi.listSessions().map((summary) => sessionsApi.getSession(summary.id)).filter(Boolean);
    return {
      kind: 'all',
      id: 'all',
      title: 'All saved notes',
      topic: 'All topics',
      date: new Date().toISOString(),
      meta: [
        ['Sessions', String(all.length)],
        ['Notes', String(all.reduce((total, session) => total + (session.notes || []).length, 0))],
        ['Generated', formatDate(new Date().toISOString())],
      ],
      notes: all.flatMap((session) =>
        (session.notes || []).map((note) => ({ ...note, sessionName: session.name, shell: session.shell, practiceDate: note.practiceDate || session.createdAt }))
      ),
      sessions: all,
    };
  }

  throw new Error('Unknown export scope');
}

function formatDate(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/* ------------------------------ syntax colors ----------------------------- */

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SHELL_KEYWORDS = new Set(['sudo', 'if', 'then', 'else', 'fi', 'for', 'do', 'done', 'while', 'echo', 'export', 'cd', 'source']);

function highlightCommand(command, shellKind) {
  const text = String(command || '');
  const tokenRe = /(\s+)|("[^"]*"|'[^']*')|(--?[A-Za-z0-9][A-Za-z0-9-]*)|(\|\||&&|\||>|>>|<|;)|([^\s"'|&;<>]+)/g;
  let html = '';
  let index = 0;
  let tokenNumber = 0;
  let match;
  while ((match = tokenRe.exec(text)) !== null) {
    const [raw, space, quoted, flag, operator, word] = match;
    if (space) {
      html += space;
    } else if (quoted) {
      html += `<span class="tok-str">${escapeHtml(quoted)}</span>`;
    } else if (flag) {
      html += `<span class="tok-flag">${escapeHtml(flag)}</span>`;
    } else if (operator) {
      html += `<span class="tok-op">${escapeHtml(operator)}</span>`;
    } else if (word) {
      if (word.startsWith('#')) html += `<span class="tok-comment">${escapeHtml(word)}</span>`;
      else if (tokenNumber === 0 || SHELL_KEYWORDS.has(word)) html += `<span class="tok-cmd">${escapeHtml(word)}</span>`;
      else if (/^\d+$/.test(word)) html += `<span class="tok-num">${escapeHtml(word)}</span>`;
      else html += `<span class="tok-arg">${escapeHtml(word)}</span>`;
      tokenNumber += 1;
    } else {
      html += escapeHtml(raw);
    }
    index = tokenRe.lastIndex;
  }
  if (index < text.length) html += escapeHtml(text.slice(index));
  return html || escapeHtml(text);
}

function outputHtml(output) {
  if (!output) return '';
  const lines = String(output).split('\n').map((line) => {
    const escaped = escapeHtml(line);
    if (/\b(error|exception|failed|fatal|denied|not found|cannot)\b/i.test(line)) {
      return `<span class="out-err">${escaped || ' '}</span>`;
    }
    return escaped || ' ';
  });
  return lines.join('\n');
}

/* ---------------------------------- HTML ---------------------------------- */

function documentHtml(doc) {
  const generated = formatDate(doc.date);
  const notes = doc.notes || [];
  const commandCount = notes.length;
  const failed = notes.filter((note) => typeof note.exitStatus === 'number' && note.exitStatus !== 0).length;

  const cards = notes
    .map((note, index) => {
      const status = note.exitStatus === null || note.exitStatus === undefined ? 'not available' : String(note.exitStatus);
      const statusClass = note.exitStatus === 0 ? 'ok' : note.exitStatus === null || note.exitStatus === undefined ? 'na' : 'fail';
      return `
      <section class="note">
        <div class="note-head">
          <div class="note-index">${index + 1}</div>
          <div class="note-title">
            <h3>${escapeHtml(note.name || note.command || 'Command')}</h3>
            <div class="note-sub">${escapeHtml(note.category || doc.topic || 'General')}${note.sessionName ? ` &middot; ${escapeHtml(note.sessionName)}` : ''}</div>
          </div>
          <span class="status ${statusClass}">exit ${escapeHtml(status)}</span>
        </div>
        ${note.explanation ? `<p class="explain">${escapeHtml(note.explanation)}</p>` : ''}
        <div class="label">Command</div>
        <pre class="code"><code>${highlightCommand(note.command || note.syntax, doc.shell)}</code></pre>
        ${note.syntax && note.syntax !== note.command ? `<div class="inline-meta"><strong>Syntax</strong> <code>${escapeHtml(note.syntax)}</code></div>` : ''}
        ${note.example && note.example !== note.command ? `<div class="inline-meta"><strong>Example</strong> <code>${escapeHtml(note.example)}</code></div>` : ''}
        ${
          note.output
            ? `<div class="label">Captured output</div><pre class="output"><code>${outputHtml(note.output)}</code></pre>`
            : '<div class="label">Captured output</div><p class="muted">No output was captured for this command.</p>'
        }
        ${note.error ? `<div class="error-box"><strong>Error information</strong><br>${escapeHtml(note.error)}</div>` : ''}
        ${
          note.personalNotes
            ? `<div class="label">Personal notes</div><p class="personal">${escapeHtml(note.personalNotes)}</p>`
            : ''
        }
        <div class="note-foot">
          <span>Practised ${escapeHtml(formatDate(note.practiceDate))}</span>
          ${note.redacted ? '<span class="redacted">Sensitive values redacted</span>' : ''}
        </div>
      </section>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(doc.title)}</title>
<style>
  @page { size: A4; margin: 18mm 16mm 20mm 16mm; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', -apple-system, 'Helvetica Neue', Arial, sans-serif;
    margin: 0; color: #0f172a; font-size: 11pt; line-height: 1.5;
  }
  .brandbar { display: flex; align-items: center; gap: 10px; margin-bottom: 18px; }
  .logo {
    width: 30px; height: 30px; border-radius: 8px; background: #1b2a4e; color: #7fb0ff;
    display: flex; align-items: center; justify-content: center; font-weight: 700; font-family: Consolas, monospace;
    font-size: 12px;
  }
  .brand { font-weight: 700; font-size: 13pt; letter-spacing: 0.2px; }
  .tag { color: #64748b; font-size: 9pt; }
  .cover {
    border-radius: 14px; padding: 22px 24px; color: #fff;
    background: linear-gradient(135deg, #0d1b34 0%, #16305c 55%, #1d4ed8 140%);
  }
  .cover h1 { font-size: 22pt; margin: 0 0 6px; letter-spacing: -0.4px; }
  .cover .sub { color: #b9cdf5; font-size: 10.5pt; }
  .chips { margin-top: 14px; display: flex; gap: 8px; flex-wrap: wrap; }
  .chip { background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.22); padding: 4px 10px; border-radius: 999px; font-size: 8.5pt; }
  .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 9px 22px; margin: 16px 0 4px; }
  .meta-item { border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
  .meta-item span { display: block; color: #64748b; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.6px; }
  .meta-item strong { font-weight: 600; font-size: 10pt; }
  .section-title { font-size: 9.5pt; letter-spacing: 1.2px; text-transform: uppercase; color: #2563eb; margin: 22px 0 10px; font-weight: 700; }
  .note { page-break-inside: avoid; border: 1px solid #e2e8f0; border-radius: 10px; padding: 14px 16px; margin-bottom: 12px; }
  .note-head { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
  .note-index { width: 24px; height: 24px; border-radius: 7px; background: #eff6ff; color: #1d4ed8; font-weight: 700; font-size: 10pt; display: flex; align-items: center; justify-content: center; flex: 0 0 auto; }
  .note-title h3 { margin: 0; font-size: 12pt; letter-spacing: -0.1px; }
  .note-sub { color: #64748b; font-size: 8.5pt; margin-top: 1px; }
  .status { margin-left: auto; font-size: 8pt; padding: 3px 8px; border-radius: 999px; font-family: Consolas, monospace; }
  .status.ok { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
  .status.fail { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; }
  .status.na { background: #f1f5f9; color: #64748b; border: 1px solid #e2e8f0; }
  .explain { margin: 4px 0 10px; color: #334155; }
  .label { font-size: 8pt; text-transform: uppercase; letter-spacing: 0.7px; color: #64748b; margin: 10px 0 4px; font-weight: 700; }
  pre { margin: 0; border-radius: 8px; padding: 9px 11px; font-family: Consolas, 'SF Mono', Menlo, monospace; font-size: 9pt; white-space: pre-wrap; word-break: break-word; }
  pre.code { background: #0f172a; color: #e2e8f0; border: 1px solid #1e293b; }
  pre.output { background: #f8fafc; color: #334155; border: 1px solid #e2e8f0; white-space: pre-wrap; word-break: break-word; }
  .tok-cmd { color: #7dd3fc; } .tok-flag { color: #fbbf24; } .tok-str { color: #86efac; }
  .tok-arg { color: #e2e8f0; } .tok-op { color: #f472b6; } .tok-num { color: #c4b5fd; }
  .tok-comment { color: #64748b; } .out-err { color: #b91c1c; }
  .inline-meta { font-size: 9pt; color: #475569; margin-top: 6px; }
  .inline-meta code { background: #f1f5f9; padding: 1px 5px; border-radius: 4px; font-size: 8.5pt; }
  .error-box { margin-top: 9px; border-left: 3px solid #ef4444; background: #fef2f2; padding: 7px 10px; border-radius: 0 6px 6px 0; color: #991b1b; font-size: 9.5pt; }
  .personal { margin: 0; background: #fffbeb; border: 1px solid #fde68a; border-radius: 7px; padding: 8px 10px; }
  .muted { color: #94a3b8; margin: 2px 0 0; font-size: 9.5pt; }
  .note-foot { display: flex; justify-content: space-between; color: #94a3b8; font-size: 8pt; margin-top: 10px; padding-top: 8px; border-top: 1px solid #f1f5f9; }
  .redacted { color: #b45309; }
  .summary-grid { display: flex; gap: 10px; margin-top: 10px; }
  .summary-cell { flex: 1; border: 1px solid #e2e8f0; border-radius: 9px; padding: 10px 12px; background: #f8fafc; }
  .summary-cell span { font-size: 8pt; color: #64748b; text-transform: uppercase; letter-spacing: 0.6px; }
  .summary-cell strong { display: block; font-size: 14pt; }
  .empty { color: #94a3b8; padding: 24px 0; text-align: center; }
</style>
</head>
<body>
  <div class="brandbar">
    <div class="logo">&gt;_</div>
    <div>
      <div class="brand">CommandNotes</div>
      <div class="tag">Practise. Learn. Save.</div>
    </div>
  </div>
  <div class="cover">
    <h1>${escapeHtml(doc.title)}</h1>
    <div class="sub">${escapeHtml(doc.topic || 'Practice notes')} &middot; generated ${escapeHtml(formatDate(new Date().toISOString()))}</div>
    <div class="chips">
      <div class="chip">${commandCount} command${commandCount === 1 ? '' : 's'}</div>
      <div class="chip">${doc.sessions ? doc.sessions.length : 1} session${doc.sessions && doc.sessions.length === 1 ? '' : 's'}</div>
      <div class="chip">Offline PDF</div>
    </div>
  </div>
  <div class="meta-grid">
    ${(doc.meta || [])
      .map(([label, value]) => `<div class="meta-item"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong></div>`)
      .join('')}
  </div>
  <div class="summary-grid">
    <div class="summary-cell"><span>Commands</span><strong>${commandCount}</strong></div>
    <div class="summary-cell"><span>Failed commands</span><strong>${failed}</strong></div>
    <div class="summary-cell"><span>Redacted values</span><strong>${notes.filter((n) => n.redacted).length}</strong></div>
  </div>
  <div class="section-title">Command notes</div>
  ${cards || '<div class="empty">No captured commands in this document.</div>'}
  <div class="brandbar" style="margin-top:26px;border-top:1px solid #e2e8f0;padding-top:10px">
    <div class="brand" style="font-size:9pt">CommandNotes</div>
    <div class="tag" style="margin-left:auto">Generated locally &middot; ${escapeHtml(generated)}</div>
  </div>
</body>
</html>`;
}

/* ------------------------------ other formats ----------------------------- */

function documentText(doc) {
  const lines = [];
  lines.push('COMMANDNOTES');
  lines.push('Practise. Learn. Save.');
  lines.push('='.repeat(60));
  lines.push(doc.title);
  lines.push(`Topic: ${doc.topic || 'General'}`);
  lines.push(`Date: ${formatDate(doc.date)}`);
  for (const [label, value] of doc.meta || []) lines.push(`${label}: ${value}`);
  lines.push('='.repeat(60), '');
  doc.notes.forEach((note, index) => {
    lines.push(`${index + 1}. ${note.name || note.command || 'Command'}`);
    lines.push('-'.repeat(50));
    lines.push(`Command: ${note.command || ''}`);
    if (note.syntax) lines.push(`Syntax: ${note.syntax}`);
    if (note.explanation) lines.push(`Explanation: ${note.explanation}`);
    if (note.example) lines.push(`Example: ${note.example}`);
    lines.push(`Exit status: ${note.exitStatus === null || note.exitStatus === undefined ? 'not available' : note.exitStatus}`);
    lines.push('Captured output:', note.output || 'No output was captured for this command.');
    if (note.error) lines.push(`Error: ${note.error}`);
    if (note.personalNotes) lines.push(`Personal notes: ${note.personalNotes}`);
    lines.push(`Practised: ${formatDate(note.practiceDate)}`, '');
  });
  return lines.join('\n');
}

function documentMarkdown(doc) {
  const lines = [];
  lines.push(`# ${doc.title}`);
  lines.push('');
  lines.push(`> ${doc.topic || 'Practice notes'} · ${formatDate(doc.date)} · CommandNotes`);
  lines.push('');
  for (const [label, value] of doc.meta || []) lines.push(`- **${label}:** ${value}`);
  lines.push('');
  doc.notes.forEach((note, index) => {
    lines.push(`## ${note.title || `${index + 1}. ${note.name || 'Command'}`}`);
    lines.push('');
    if (note.explanation) lines.push(note.explanation, '');
    lines.push('```bash', note.command || '', '```', '');
    if (note.syntax) lines.push(`**Syntax:** \`${note.syntax}\``, '');
    if (note.example && note.example !== note.command) lines.push(`**Example:** \`${note.example}\``, '');
    if (note.output) lines.push('**Captured output:**', '', '```text', note.output, '```', '');
    else lines.push('**Captured output:** No output was captured for this command.', '');
    lines.push(`**Exit status:** ${note.exitStatus === null || note.exitStatus === undefined ? 'not available' : note.exitStatus}`, '');
    if (note.error) lines.push(`**Error information:** ${note.error}`, '');
    if (note.personalNotes) lines.push('**Personal notes:**', '', note.personalNotes, '');
  });
  return lines.join('\n');
}

async function buildPdf(doc, destination) {
  const html = documentHtml(doc);
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdf = await win.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      margins: { top: 0.55, bottom: 0.7, left: 0.5, right: 0.5 },
      displayHeaderFooter: true,
      headerTemplate:
        '<div style="width:100%;font-size:7px;color:#94a3b8;padding:0 12mm;display:flex;justify-content:space-between;"><span>CommandNotes</span><span>Practice notes</span></div>',
      footerTemplate:
        '<div style="width:100%;font-size:8px;color:#94a3b8;padding:0 12mm;display:flex;justify-content:space-between;align-items:center;"><span>CommandNotes · Practise. Learn. Save.</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>',
    });
    await fsp.mkdir(path.dirname(destination), { recursive: true });
    await fsp.writeFile(destination, pdf);
    return { file: destination, bytes: pdf.length };
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
}

const VALID_FORMATS = new Set(['pdf', 'txt', 'md', 'json']);

function safeFileName(name) {
  return String(name || 'commandnotes')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'commandnotes';
}

async function exportDocument({ type, id, format, destination }) {
  const fmt = String(format || 'pdf').toLowerCase();
  if (!VALID_FORMATS.has(fmt)) throw new Error('Unsupported export format');

  if (type === 'note' && id) {
    // single note export with custom content
    const docs = resolveDocuments({ type: 'command', id });
    return writeDocument(docs, fmt, destination);
  }
  const doc = resolveDocuments({ type, id });
  return writeDocument(doc, fmt, destination);
}

async function writeDocument(doc, fmt, destination) {
  if (!destination || typeof destination !== 'string') throw new Error('Destination path is required');
  const dest = path.resolve(destination);
  let result;
  if (fmt === 'pdf') {
    result = await buildPdf(doc, dest);
  } else if (fmt === 'txt') {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.writeFile(dest, documentText(doc), 'utf8');
    result = { file: dest, bytes: Buffer.byteLength(documentText(doc)) };
  } else if (fmt === 'md') {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    const md = documentMarkdown(doc);
    await fsp.writeFile(dest, md, 'utf8');
    result = { file: dest, bytes: Buffer.byteLength(md) };
  } else {
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    const json = JSON.stringify({ ...doc, format: 'commandnotes-v1', exportedAt: new Date().toISOString() }, null, 2);
    await fsp.writeFile(dest, json, 'utf8');
    result = { file: dest, bytes: Buffer.byteLength(json) };
  }
  const record = sessionsApi.addExport({
    format: fmt,
    scope: doc.kind,
    title: doc.title,
    topic: doc.topic,
    file: result.file,
    bytes: result.bytes,
    commands: doc.notes.length,
  });
  return { ...result, record };
}

async function createPreview({ type, id }) {
  const doc = resolveDocuments({ type, id });
  const dir = storage.sub('temp');
  await fsp.mkdir(dir, { recursive: true });
  const file = path.join(dir, `preview-${crypto.randomUUID()}.pdf`);
  const result = await buildPdf(doc, file);
  const base64 = (await fsp.readFile(file)).toString('base64');
  const existing = fs.readdirSync(dir).filter((name) => name.startsWith('preview-')).sort();
  for (const name of existing.slice(0, Math.max(0, existing.length - 8))) {
    try {
      fs.unlinkSync(path.join(dir, name));
    } catch {
      /* ignore */
    }
  }
  return {
    ...result,
    url: `commandnotes-pdf://local/${path.basename(file)}`,
    title: doc.title,
    notes: doc.notes.length,
    pdfBase64: base64,
  };
}

function previewHtml({ type, id }) {
  const doc = resolveDocuments({ type, id });
  return { html: documentHtml(doc), title: doc.title };
}

module.exports = {
  resolveDocuments,
  documentHtml,
  documentText,
  documentMarkdown,
  buildPdf,
  exportDocument,
  createPreview,
  previewHtml,
  safeFileName,
  formatDate,
  escapeHtml,
  highlightCommand,
};
