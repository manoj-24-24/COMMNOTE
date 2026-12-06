'use strict';

const MAX_TRANSCRIPT_CHARS = 800000;

function stripAnsi(input) {
  if (!input) return '';
  let text = String(input);
  text = text.replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '');
  // ConPTY (cmd.exe) often moves the cursor to the next row instead of writing a
  // newline. A move to column 1 is a line break; without this, captured lines
  // would be glued together.
  text = text.replace(/\u001b\[(\d+);(\d+)H/g, (m, row, col) => (col === '1' ? '\n' : ''));
  text = text.replace(/\u001b\[\d+H/g, '\n');
  text = text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '');
  text = text.replace(/\u001b[()][A-Za-z0-9]/g, '');
  text = text.replace(/\u001b[@-_]/g, '');
  text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // apply backspaces like a terminal would
  if (text.includes('\b')) {
    let out = '';
    for (const ch of text) {
      if (ch === '\b') out = out.slice(0, -1);
      else out += ch;
    }
    text = out;
  }
  // eslint-disable-next-line no-control-regex
  text = text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');
  return text;
}

const SECRET_PATTERNS = [
  [/(--?(?:password|passwd|token|secret|api[_-]?key|apikey|access[_-]?key|auth[_-]?token)(?:=|\s+))("[^"]*"|'[^']*'|\S+)/gi, (m, prefix) => `${prefix}<redacted>`],
  [/\b(password|passwd|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|client[_-]?secret)\s*[:=]\s*("[^"]*"|'[^']*'|[^\s,;]+)/gi, (m, key) => `${key}=<redacted>`],
  [/\bBearer\s+[A-Za-z0-9._~+/-]+=*/g, () => 'Bearer <redacted>'],
  [/\bsk-[A-Za-z0-9_-]{12,}/g, () => 'sk-<redacted>'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, () => '<redacted-token>'],
  [/\bAKIA[0-9A-Z]{16}\b/g, () => '<redacted-aws-key>'],
  [/\bmysql\b([^\n]*?)\s-p\S+/gi, (m, before) => `mysql${before} -p<redacted>`],
];

function redactSensitive(text, enabled = true) {
  if (!enabled || typeof text !== 'string' || !text) return { text: text || '', redacted: false };
  let out = text;
  let redacted = false;
  for (const [pattern, replacement] of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    out = out.replace(pattern, (...args) => {
      redacted = true;
      const match = args[0];
      const groups = args.slice(0, -2);
      return replacement(match, ...groups);
    });
  }
  return { text: out, redacted };
}

const SENSITIVE_CONTEXT_RE =
  /(?:password|passphrase|passcode|api[ _-]?key|secret|token|enter .{0,30}(?:password|token|secret)|mot de passe|sudo password)/i;

function looksLikeSensitivePrompt(textTail) {
  if (!textTail) return false;
  const tail = textTail.slice(-400).trimEnd();
  if (!SENSITIVE_CONTEXT_RE.test(tail)) return false;
  return /[:?>]\s*$/.test(tail);
}

class TerminalCapture {
  constructor({ onCapture, onOutput, onTranscript, onCwd } = {}) {
    this.onCapture = onCapture || (() => {});
    this.onOutput = onOutput || (() => {});
    this.onTranscript = onTranscript || (() => {});
    this.onCwd = onCwd || (() => {});
    this.pending = '';
    this.state = 'idle';
    this.output = '';
    this.echo = '';
    this.commandStart = 0;
    this.typedLine = '';
    this.typedDirty = false;
    this.captureEnabled = true;
    this.transcriptChars = 0;
    this.recentText = '';
    this.enabled = true;
    this.explicitCommand = '';
    // PowerShell (and other shells without a pre-exec hook) emit the exit marker
    // before the command's output reaches ConPTY. Captures are therefore held
    // until the stream goes quiet or the next command is finished.
    this.deferred = null;
    this.deferredTimer = null;
    // Shells without hooks (Command Prompt, WSL) have no exit markers, so their
    // output is collected from the stream and attached to the submitted command.
    this.fallback = null;
    this.fallbackTimer = null;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      if (this.deferredTimer) clearTimeout(this.deferredTimer);
      this.deferredTimer = null;
      this.deferred = null;
      if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
      this.fallback = null;
    }
  }

  setTypedLine(line, { sensitive = false } = {}) {
    this.typedLine = String(line || '').slice(0, 4000);
    this.typedDirty = true;
    this.typedSensitive = Boolean(sensitive);
  }

  feed(chunk) {
    if (!chunk) return;
    this.pending += chunk;

    let head = this.pending;
    let tail = '';
    const lastEsc = head.lastIndexOf('\u001b');
    if (lastEsc !== -1) {
      const after = head.slice(lastEsc);
      if (!/\u0007|\u001b\\/.test(after) && after.length < 96) {
        head = head.slice(0, lastEsc);
        tail = after;
      }
    }
    this.pending = tail;

    const marker = /\u001b\]133;([A-Za-z])(?:;([^\u0007\u001b]*))?(?:\u0007|\u001b\\)/g;
    const cwdMarker = /\u001b\]7;file:\/\/[^\u0007\u001b]*?(?:\u0007|\u001b\\)/g;
    let lastIndex = 0;
    let match;
    marker.lastIndex = 0;
    while ((match = marker.exec(head)) !== null) {
      const text = head.slice(lastIndex, match.index);
      this._absorbWithCwd(text);
      lastIndex = marker.lastIndex;
      this._handleMarker(match[1], match[2] || '');
    }
    this._absorbWithCwd(head.slice(lastIndex));
  }

  /** Splits text around OSC 7 working-directory reports, then absorbs the rest. */
  _absorbWithCwd(text) {
    if (!text) return;
    const cwdMarker = /\u001b\]7;file:\/\/[^\u0007\u001b]*?(?:\u0007|\u001b\\)/g;
    let cursor = 0;
    let match;
    while ((match = cwdMarker.exec(text)) !== null) {
      this._absorb(text.slice(cursor, match.index));
      cursor = cwdMarker.lastIndex;
      this._handleCwd(match[0]);
    }
    this._absorb(text.slice(cursor));
  }

  _handleCwd(sequence) {
    try {
      const raw = sequence.replace(/^\u001b\]7;/, '').replace(/(?:\u0007|\u001b\\)$/, '');
      const url = new URL(raw);
      let decoded = decodeURIComponent(url.pathname);
      if (/^\/[A-Za-z]:/.test(decoded)) decoded = decoded.slice(1);
      // Git Bash and WSL report POSIX paths; map MSYS /c/Users to C:\Users but
      // leave POSIX-only paths such as /usr alone.
      if (process.platform === 'win32' && /^\/[A-Za-z]\//.test(decoded)) {
        decoded = `${decoded.slice(1, 2)}:${decoded.slice(2)}`;
      }
      if (decoded && process.platform === 'win32' && /^[A-Za-z]:/.test(decoded)) {
        decoded = decoded.replace(/\//g, require('node:path').sep);
      }
      if (decoded) this.onCwd(decoded);
    } catch {
      /* ignore malformed cwd */
    }
  }

  _absorb(rawText) {
    if (!rawText) return;
    const text = stripAnsi(rawText);
    if (!text) return;
    this.recentText = (this.recentText + text).slice(-4000);

    if (this.fallback) {
      // Everything the shell prints after a submitted line belongs to that
      // command until the next line is submitted or the terminal closes.
      this.fallback.text += text;
      if (this.fallback.text.length > 400000) this.fallback.text = this.fallback.text.slice(-300000);
      this._transcript(text);
      this._scheduleFallback();
      return;
    }

    if (this.deferred) {
      this.deferred.text += text;
      if (this.deferred.text.length > 60000) this.deferred.text = this.deferred.text.slice(-50000);
      // Keep waiting while ConPTY is still flushing this command's output.
      this._scheduleDeferred(false);
      return;
    }

    if (this.state === 'executing') {
      this.output += text;
      if (this.output.length > 200000) this.output = this.output.slice(-160000);
      return;
    }
    if (this.state === 'input') {
      this.echo += text;
      if (this.echo.length > 8000) this.echo = this.echo.slice(-8000);
      return;
    }
    if (this.state === 'prompt') return;
    if (!text.trim()) return;
    this._transcript(text);
  }

  _transcript(text) {
    if (!this.enabled) return;
    if (this.transcriptChars > MAX_TRANSCRIPT_CHARS) return;
    const clean = stripAnsi(text).replace(/[ \t]+\n/g, '\n');
    if (!clean) return;
    this.transcriptChars += clean.length;
    this.onTranscript({ text: clean, at: Date.now() });
  }

  _handleMarker(kind, arg) {
    if (kind === 'A') {
      this.state = 'prompt';
      this.echo = '';
      this.output = '';
      this.typedDirty = false;
      return;
    }
    if (kind === 'E') {
      // Some shells (PowerShell) report the exact command line through the prompt hook.
      try {
        const decoded = Buffer.from(arg.trim(), 'base64').toString('utf8');
        if (decoded) this.explicitCommand = decoded.slice(0, 4000);
      } catch {
        /* ignore malformed command report */
      }
      return;
    }
    if (kind === 'B') {
      this.state = 'input';
      this.echo = '';
      this.output = '';
      this.commandStart = Date.now();
      this.typedLine = '';
      this.typedDirty = false;
      this.typedSensitive = false;
      return;
    }
    if (kind === 'C') {
      this.state = 'executing';
      // The prompt's own drawing was collected as echo before this marker; the
      // command line is echoed after it, so start the command from a clean slate.
      this.echo = '';
      this.output = '';
      if (!this.commandStart) this.commandStart = Date.now();
      return;
    }
    if (kind === 'D') {
      const exitCode = /^-?\d+$/.test(arg.trim()) ? Number(arg.trim()) : null;
      const hadExecMarker = this.state === 'executing';
      if (this.deferred) this._finalizeDeferred(this.explicitCommand);
      if (hadExecMarker) {
        this._finalize(exitCode, this.explicitCommand);
        this.explicitCommand = '';
        this.state = 'prompt';
        this.echo = '';
        this.output = '';
        return;
      }
      const command = this._normalizeCommand(this.explicitCommand || this.typedLine || '');
      this.deferred = {
        command,
        exitCode,
        startedAt: this.commandStart || Date.now(),
        sensitive: Boolean(this.typedSensitive),
        // Output can reach ConPTY before the exit marker too; keep what we have,
        // dropping PSReadLine's redraw of the typed line.
        text: this._tailAfterCommand(this.echo || '', command) + (this.output || ''),
      };
      this.explicitCommand = '';
      this.state = 'prompt';
      this.echo = '';
      this.output = '';
      this._scheduleDeferred(true);
    }
  }

  _scheduleDeferred(initial) {
    if (this.deferredTimer) clearTimeout(this.deferredTimer);
    // ConPTY can deliver a command's output well after its exit marker, so the
    // first wait is generous and every new chunk restarts the quiet period.
    this.deferredTimer = setTimeout(() => {
      this.deferredTimer = null;
      this._finalizeDeferred('');
    }, initial ? 1600 : 650);
    if (this.deferredTimer.unref) this.deferredTimer.unref();
  }

  _finalizeDeferred(nextCommand = '') {
    if (this.deferredTimer) {
      clearTimeout(this.deferredTimer);
      this.deferredTimer = null;
    }
    const pending = this.deferred;
    this.deferred = null;
    if (!pending) return;
    if (!this.enabled) return;
    if (!pending.command) return;
    if (pending.sensitive) {
      this.commandStart = 0;
      this.typedDirty = false;
      this.typedLine = '';
      return;
    }
    const output = this._cleanDeferredText(pending.text, pending.command, nextCommand);
    this.onCapture({
      command: pending.command.slice(0, 4000),
      output: output.slice(-40000),
      exitCode: pending.exitCode,
      startedAt: pending.startedAt,
      endedAt: Date.now(),
      sensitive: false,
    });
    this.commandStart = 0;
    this.typedDirty = false;
    this.typedLine = '';
  }

  /** Rebuilds a command's output from the text around its exit marker. */
  _cleanDeferredText(text, command, nextCommand) {
    const current = this._normalizeCommand(command || '');
    const next = this._normalizeCommand(nextCommand || '');
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const kept = [];
    let echoRegion = true;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/PS [^>\n]*>/.test(trimmed)) {
        // A prompt line also carries keystroke echo, so drop it and resume trimming.
        echoRegion = true;
        continue;
      }
      if (echoRegion && (this._isEcho(trimmed, current) || this._isEcho(trimmed, next))) continue;
      echoRegion = false;
      kept.push(line.trimEnd());
    }
    let out = kept.join('\n');
    if (next) {
      out = out.split(next).join('');
      let tail = out.replace(/[ \t]+$/, '');
      for (let length = next.length - 1; length >= 6; length -= 1) {
        if (tail.endsWith(next.slice(0, length))) {
          tail = tail.slice(0, -length);
          break;
        }
      }
      out = tail;
    }
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }

  _tailAfterCommand(text, command) {
    if (!text || !command) return text || '';
    // The first exact copy is the typed echo; anything after it is real output
    // (later copies can appear inside error context and must be preserved).
    const index = text.indexOf(command);
    return index === -1 ? text : text.slice(index + command.length);
  }

  _isEcho(line, command) {
    if (!command || !line) return false;
    if (line === command) return true;
    if (line.length >= 4 && command.startsWith(line)) return true;
    const remainder = line.split(command).join('').trim();
    // PSReadLine sometimes leaves a short prefix of the line before the echo.
    return remainder !== line.trim() && (remainder.length < 4 || command.startsWith(remainder));
  }

  /** Emits any capture still waiting on trailing output (called before saving). */
  flush() {
    if (this.deferred) this._finalizeDeferred('');
    if (this.fallback) this._settleFallback('', true);
  }

  _normalizeCommand(raw) {
    return raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  _finalize(exitCode, explicitCommand) {
    if (!this.enabled) return;
    const hadExecMarker = this.state === 'executing';
    let command = explicitCommand ? this._normalizeCommand(explicitCommand) : '';
    if (!command) {
      command = hadExecMarker ? this._normalizeCommand(this.echo) : this._normalizeCommand(this.typedLine);
    }
    if (!command && this.typedDirty) command = this._normalizeCommand(this.typedLine);
    if (!command && !hadExecMarker) {
      // No typed-line report: fall back to the first echoed line.
      command = this._normalizeCommand(this.echo.split('\n', 1)[0] || '');
    }
    let output = hadExecMarker ? this.output : this.echo;

    // Interactive shells echo the typed line into the output stream, so the
    // segment starts with a copy of the command unless it wrapped.
    if (hadExecMarker && command) {
      const fromStart = output.replace(/^[ \t]+/, '');
      if (fromStart.startsWith(command)) output = fromStart.slice(command.length);
    }

    // Shells without a pre-exec hook (PowerShell) echo the typed line into the
    // same segment as the output. PowerShell re-renders its prompt while typing,
    // so strip everything up to the final echo of the command.
    if (!hadExecMarker && command) {
      const index = output.lastIndexOf(command);
      if (index !== -1) {
        output = output.slice(index + command.length);
      } else {
        const firstLine = output.split('\n', 1)[0] || '';
        if (firstLine.trim() && firstLine.trim().startsWith(command.slice(0, 60).trim())) {
          output = output.slice(firstLine.length + 1);
        }
      }
    }
    if (this.typedSensitive) {
      command = '';
      output = '';
    }
    output = output.replace(/\n{3,}/g, '\n\n').trimEnd();

    if (!command && !output.trim()) return;
    if (!command) return;

    this.onCapture({
      command: command.slice(0, 4000),
      output: output.slice(-40000),
      exitCode,
      startedAt: this.commandStart || Date.now(),
      endedAt: Date.now(),
      sensitive: Boolean(this.typedSensitive),
    });
    this.commandStart = 0;
    this.typedDirty = false;
    this.typedLine = '';
  }

  /** Called by the manager when a command is submitted with no integration hooks. */
  submitFallbackCommand(line) {
    if (!this.enabled) return;
    const command = this._normalizeCommand(line);
    if (!command) return;
    // The previous command's output ends where this new line was submitted.
    if (this.fallback) this._settleFallback(command, true);
    if (this.typedSensitive) {
      this.typedDirty = false;
      this.typedLine = '';
      return;
    }
    this.onCapture({
      command: command.slice(0, 4000),
      output: '',
      exitCode: null,
      startedAt: Date.now(),
      endedAt: Date.now(),
      fallback: true,
      pendingOutput: true,
      sensitive: false,
    });
    this.fallback = { command, text: '', startedAt: Date.now() };
    this.typedDirty = false;
    this.typedLine = '';
  }

  _scheduleFallback() {
    if (this.fallbackTimer) clearTimeout(this.fallbackTimer);
    this.fallbackTimer = setTimeout(() => {
      this.fallbackTimer = null;
      // Publish what the command has printed so far so notes update live.
      this._settleFallback('', false);
    }, 700);
    if (this.fallbackTimer.unref) this.fallbackTimer.unref();
  }

  _settleFallback(nextCommand = '', done = false) {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    const pending = this.fallback;
    if (!pending) return;
    const output = this._cleanFallbackText(pending.text, pending.command, nextCommand);
    if (done) this.fallback = null;
    if (!this.enabled) return;
    this.onOutput({ command: pending.command, output: output.slice(-40000), done });
  }

  /** Removes the shell's echo and the trailing prompt from a hookless capture. */
  _cleanFallbackText(text, command, nextCommand) {
    let out = String(text || '').replace(/\r/g, '');
    if (command) {
      const echoAt = out.indexOf(command);
      if (echoAt === 0) {
        out = out.slice(command.length).replace(/^[ \t]*\n/, '');
      }
    }
    if (nextCommand) out = out.split(nextCommand).join('');
    // A prompt is printed without a trailing newline, so the last line is the
    // prompt unless it ends like real output.
    const lastNewline = out.lastIndexOf('\n');
    const tail = lastNewline === -1 ? out : out.slice(lastNewline + 1);
    if (tail && tail.length < 260 && /(?:[>%$#]|\])\s*$/.test(tail)) {
      out = lastNewline === -1 ? '' : out.slice(0, lastNewline + 1);
    }
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }
}

module.exports = { TerminalCapture, stripAnsi, redactSensitive, looksLikeSensitivePrompt };
