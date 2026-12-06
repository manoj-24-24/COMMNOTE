import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { api, formatDate, shellKindLabel } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { ptyBus } from '../lib/ptyBus.js';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, Pill } from '../components/ui.jsx';

/*
 * A phone-shaped practice surface. The device is simulated, but the shell
 * behind it is a real POSIX shell (bash/zsh) on this computer, so every
 * command's output and exit code is genuine and captured like any session.
 */
const MOBILE_THEME = {
  background: '#050b16',
  foreground: '#d7fbe8',
  cursor: '#22c55e',
  cursorAccent: '#050b16',
  selectionBackground: 'rgba(34,197,94,0.3)',
  black: '#0b1120',
  red: '#f87171',
  green: '#4ade80',
  yellow: '#fbbf24',
  blue: '#60a5fa',
  magenta: '#c084fc',
  cyan: '#22d3ee',
  white: '#e2e8f0',
  brightBlack: '#64748b',
  brightRed: '#fca5a5',
  brightGreen: '#86efac',
  brightYellow: '#fde68a',
  brightBlue: '#93c5fd',
  brightMagenta: '#d8b4fe',
  brightCyan: '#67e8f9',
  brightWhite: '#f8fafc',
};

const QUICK_COMMANDS = [
  { group: 'Files', items: ['pwd', 'ls -la', 'cd ~', 'mkdir -p practice', 'printf "hello\\n" > hello.txt', 'cat hello.txt', 'wc -l hello.txt'] },
  { group: 'Device', items: ['whoami', 'date', 'uname -a', 'df -h', 'echo $SHELL', 'ps'] },
  { group: 'Network', items: ['curl -I https://example.com'] },
];

export default function MobilePage() {
  const { settings, shells, info, navigate, pushToast, grantConsent, refresh } = useApp();
  const [session, setSession] = useState(null);
  const [termId, setTermId] = useState(null);
  const [booting, setBooting] = useState(false);
  const [error, setError] = useState('');
  const [line, setLine] = useState('');
  const [captured, setCaptured] = useState(0);
  const [cwd, setCwd] = useState('');
  const [exited, setExited] = useState(false);

  const hostRef = useRef(null);
  const termRef = useRef(null);
  const fitRef = useRef(null);
  const inputRef = useRef(null);
  const lineRef = useRef('');
  const termIdRef = useRef(null);

  // A phone would run a POSIX shell; on Windows that is Git Bash.
  const posixShell = useMemo(
    () => shells.find((shell) => shell.integration === 'bash' || shell.integration === 'zsh') || shells[0] || null,
    [shells]
  );

  useEffect(() => {
    termIdRef.current = termId;
  }, [termId]);

  // Leaving the page should not leave a hidden shell running for the next visit.
  useEffect(
    () => () => {
      const id = termIdRef.current;
      if (id) api.pty.kill(id).catch(() => {});
    },
    []
  );

  useEffect(() => {
    if (!termId || !hostRef.current) return undefined;
    const term = new Terminal({
      fontFamily: settings?.fontFamily || 'Menlo, Consolas, monospace',
      fontSize: Math.max(10, (settings?.fontSize || 14) - 2),
      cursorBlink: true,
      theme: MOBILE_THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);
    termRef.current = term;
    fitRef.current = fit;
    try {
      fit.fit();
    } catch {
      /* ignore */
    }
    api.pty
      .history(termId)
      .then((history) => {
        if (history && history.data) term.write(history.data);
      })
      .catch(() => {});
    api.pty.resize(termId, term.cols, term.rows).catch(() => {});

    const offData = ptyBus.onData((payload) => {
      if (payload.id === termId) term.write(payload.data);
    });
    const offCwd = ptyBus.onCwd((payload) => {
      if (payload.id === termId) setCwd(payload.cwd);
    });
    const offExit = ptyBus.onExit((payload) => {
      if (payload.id === termId) {
        term.write('\r\n[device disconnected]\r\n');
        setExited(true);
      }
    });
    const input = term.onData((data) => {
      api.pty.write(termId, data);
      // Mirrors what was typed so captured command text stays exact.
      // Escape sequences from arrow keys are skipped, not recorded.
      let inEscape = false;
      for (const ch of data) {
        if (inEscape) {
          if (/[A-Za-z~]/.test(ch) || ch === '\u0007') inEscape = false;
          continue;
        }
        if (ch === '\u001b') {
          inEscape = true;
          continue;
        }
        if (ch === '\r') {
          if (lineRef.current.trim()) api.pty.submitLine(termId, lineRef.current);
          lineRef.current = '';
        } else if (ch === '\u007f') {
          lineRef.current = lineRef.current.slice(0, -1);
        } else if (ch === '\u0003' || ch === '\u0015' || ch === '\u000c') {
          lineRef.current = '';
        } else if (ch >= ' ') {
          lineRef.current += ch;
        }
      }
    });
    const observer = new ResizeObserver(() => {
      try {
        fit.fit();
        api.pty.resize(termId, term.cols, term.rows);
      } catch {
        /* ignore */
      }
    });
    observer.observe(hostRef.current);

    return () => {
      offData();
      offCwd();
      offExit();
      input.dispose();
      observer.disconnect();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, [termId, settings?.fontFamily, settings?.fontSize]);

  useEffect(() => {
    if (!session) return undefined;
    return ptyBus.onCapture((payload) => {
      if (payload.sessionId === session.id) setCaptured((count) => count + 1);
    });
  }, [session?.id]);

  const powerOn = async () => {
    if (!settings?.consent) {
      await grantConsent();
      return;
    }
    if (!posixShell) {
      setError('No compatible shell was found on this computer.');
      return;
    }
    setBooting(true);
    setError('');
    try {
      const created = await api.sessions.create({
        name: `Mobile practice ${new Date().toLocaleString()}`,
        topic: 'Mobile',
        shellId: posixShell.id,
      });
      const term = await api.pty.create({ sessionId: created.id, shellId: posixShell.id, cols: 54, rows: 26 });
      setSession(created);
      setCaptured(0);
      setCwd(term.cwd || '');
      setExited(false);
      setTermId(term.id);
      await refresh({ quiet: true });
      setTimeout(() => inputRef.current && inputRef.current.focus(), 60);
    } catch (err) {
      setError(err.message || 'Could not start the mobile practice shell');
    } finally {
      setBooting(false);
    }
  };

  const powerOff = async () => {
    const id = termIdRef.current;
    setTermId(null);
    setExited(false);
    if (id) {
      try {
        await api.pty.kill(id);
      } catch {
        /* ignore */
      }
    }
    if (session) {
      try {
        await api.sessions.finish(session.id);
      } catch {
        /* ignore */
      }
      pushToast('Mobile practice saved to Sessions');
    }
    setSession(null);
    setCaptured(0);
    setCwd('');
    await refresh({ quiet: true });
  };

  const send = (event) => {
    event.preventDefault();
    const text = line.trim();
    if (!text || !termId) return;
    api.pty.write(termId, `${text}\r`);
    api.pty.submitLine(termId, text);
    lineRef.current = '';
    setLine('');
    if (termRef.current) termRef.current.focus();
  };

  const useCommand = (command) => {
    setLine(command);
    if (inputRef.current) inputRef.current.focus();
  };

  if (!settings) return null;

  return (
    <div className="page mobile-page">
      <div className="page-head">
        <div>
          <h1>Mobile Practice</h1>
          <p>
            A simulated phone device you can practise on right here. Commands run in a real POSIX shell on this computer (
            {platformName(info?.platform)}) and are captured into your notes.
          </p>
        </div>
        <div className="page-head-side head-actions">
          <Button variant="secondary" icon="clock" onClick={() => navigate('sessions')}>
            Sessions
          </Button>
          {termId ? (
            <Button variant="secondary" icon="stop" onClick={powerOff}>
              Power off
            </Button>
          ) : (
            <Button icon="play" onClick={powerOn} disabled={booting}>
              {booting ? 'Booting…' : 'Power on device'}
            </Button>
          )}
        </div>
      </div>

      {!settings.consent ? (
        <Card className="consent-gate">
          <span className="consent-icon small">
            <Icon name="shield" size={26} />
          </span>
          <h2>Terminal access is off</h2>
          <p>The mobile device needs permission to open the local shell it runs commands in.</p>
          <div className="inline-actions">
            <Button icon="shield" onClick={grantConsent}>
              Allow Terminal Access
            </Button>
            <Button variant="ghost" onClick={() => navigate('settings')}>
              Settings
            </Button>
          </div>
        </Card>
      ) : null}

      {error ? (
        <div className="banner warn">
          <Icon name="info" size={18} />
          <div>
            <strong>The device could not start</strong>
            <span>{error}</span>
          </div>
        </div>
      ) : null}

      <div className="mobile-layout">
        <div className="phone-wrap">
          <div className={`phone-frame ${termId ? 'on' : ''}`}>
            <div className="phone-notch" />
            <div className="phone-screen">
              <div className="phone-status">
                <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="phone-status-icons">
                  <i className="phone-signal" />
                  <i className="phone-wifi" />
                  <i className="phone-battery" />
                </span>
              </div>
              <div className="phone-app-head">
                <span className="phone-app-icon">
                  <Icon name="terminal" size={15} />
                </span>
                <div>
                  <strong>Termux</strong>
                  <small>{termId ? shellKindLabel(session?.shell?.kind || 'bash') : 'device off'}</small>
                </div>
                <Pill tone={termId ? 'success' : 'neutral'}>{termId ? 'Live' : 'Off'}</Pill>
              </div>

              <div className="phone-terminal">
                {termId ? (
                  <div className="mobile-terminal-host" ref={hostRef} />
                ) : (
                  <div className="phone-off">
                    <span className="phone-off-icon">
                      <Icon name="phone" size={26} />
                    </span>
                    <strong>Android device</strong>
                    <p>Boot the device to open a real shell and practise mobile commands.</p>
                    <Button size="sm" icon="play" onClick={powerOn} disabled={booting}>
                      {booting ? 'Booting…' : 'Power on'}
                    </Button>
                  </div>
                )}
              </div>

              <form className="phone-input" onSubmit={send}>
                <span className="phone-prompt">$</span>
                <input
                  ref={inputRef}
                  value={line}
                  onChange={(event) => setLine(event.target.value)}
                  placeholder={termId ? 'Type a command…' : 'Power on the device first'}
                  disabled={!termId}
                  spellCheck={false}
                  autoComplete="off"
                />
                <button type="submit" className="phone-send" disabled={!termId || !line.trim()} aria-label="Run command">
                  <Icon name="play" size={15} />
                </button>
              </form>
              <div className="phone-home-bar" />
            </div>
          </div>
          <p className="phone-caption">
            {termId
              ? `Connected · ${cwd || '~'} · ${captured} command${captured === 1 ? '' : 's'} captured`
              : 'Simulated device · real local shell · offline'}
          </p>
        </div>

        <div className="mobile-side">
          <Card className="mobile-info-card">
            <h3>
              <Icon name="phone" size={17} /> Mobile practice device
            </h3>
            <p>
              This is a simulated Android-style device, not a real phone. The terminal inside it is a real{' '}
              {posixShell ? posixShell.label : 'POSIX'} session on this computer, so output, exit codes and saved notes are genuine.
            </p>
            <dl className="mobile-facts">
              <div>
                <dt>Device</dt>
                <dd>Android · Termux style</dd>
              </div>
              <div>
                <dt>Shell</dt>
                <dd>{posixShell ? posixShell.label : 'detecting…'}</dd>
              </div>
              <div>
                <dt>Host</dt>
                <dd>{platformName(info?.platform)}</dd>
              </div>
              <div>
                <dt>Session</dt>
                <dd>{session ? formatDate(session.startedAt, { time: false }) : 'not started'}</dd>
              </div>
            </dl>
            {termId ? (
              <div className="inline-actions">
                <Button size="sm" variant="secondary" icon="refresh" onClick={() => termRef.current && termRef.current.clear()}>
                  Clear screen
                </Button>
                <Button size="sm" variant="ghost" icon="save" onClick={() => navigate('sessions', { sessionId: session?.id })} disabled={!session}>
                  Open session
                </Button>
              </div>
            ) : null}
          </Card>

          <Card className="mobile-quick-card">
            <h3>Quick commands</h3>
            {QUICK_COMMANDS.map((group) => (
              <div className="mobile-chip-group" key={group.group}>
                <span className="mini-label">{group.group}</span>
                <div className="mobile-chips">
                  {group.items.map((command) => (
                    <button
                      type="button"
                      key={command}
                      className="mobile-chip"
                      onClick={() => useCommand(command)}
                      disabled={!termId}
                      title={`Put "${command}" in the prompt`}
                    >
                      {command}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            <p className="muted-text">
              Tapping a command fills the phone prompt; press Run to execute it for real.
              {exited ? ' The shell exited — power the device on again.' : ''}
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function platformName(platform) {
  if (platform === 'win32') return 'Windows';
  if (platform === 'darwin') return 'macOS';
  if (platform === 'linux') return 'Linux';
  return 'this computer';
}
