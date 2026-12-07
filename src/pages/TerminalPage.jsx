import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { api, formatDate, platformLabel, shellKindLabel } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { ptyBus } from '../lib/ptyBus.js';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, Field, Modal, Pill, SearchInput, Segmented } from '../components/ui.jsx';
import ExportDialog from '../components/ExportDialog.jsx';

// macOS uses the native menu shortcuts (⌘C/⌘V/⌘A) inside the terminal.
const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent);

const THEMES = {
  'commandnotes-dark': {
    background: '#0b1120',
    foreground: '#dbe6f7',
    cursor: '#7fb0ff',
    cursorAccent: '#0b1120',
    selectionBackground: 'rgba(96,165,250,0.35)',
    black: '#26334a',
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
  },
  'classic-dark': {
    background: '#000000',
    foreground: '#e5e5e5',
    cursor: '#ffffff',
    cursorAccent: '#000000',
    selectionBackground: 'rgba(255,255,255,0.25)',
    black: '#1a1a1a',
    red: '#ff6b6b',
    green: '#51cf66',
    yellow: '#fcc419',
    blue: '#4dabf7',
    magenta: '#da77f2',
    cyan: '#3bc9db',
    white: '#f1f3f5',
  },
  light: {
    background: '#f8fafc',
    foreground: '#0f172a',
    cursor: '#1d4ed8',
    cursorAccent: '#f8fafc',
    selectionBackground: 'rgba(37,99,235,0.2)',
    black: '#0f172a',
    red: '#dc2626',
    green: '#15803d',
    yellow: '#b45309',
    blue: '#1d4ed8',
    magenta: '#7e22ce',
    cyan: '#0e7490',
    white: '#e2e8f0',
  },
};

function TerminalView({ tab, settings, visible, registerApi }) {
  const hostRef = useRef(null);
  const termRef = useRef(null);
  const fitRef = useRef(null);
  const lineRef = useRef('');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const term = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: settings.fontFamily,
      fontSize: settings.fontSize,
      lineHeight: 1.25,
      letterSpacing: 0,
      scrollback: 5000,
      theme: THEMES[settings.terminalTheme] || THEMES['commandnotes-dark'],
      allowProposedApi: true,
      macOptionIsMeta: true,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    fitRef.current = fit;
    setMounted(true);

    const fitSoon = () => {
      requestAnimationFrame(() => {
        try {
          fit.fit();
          api.pty.resize(tab.id, term.cols, term.rows);
        } catch {
          /* container hidden */
        }
      });
    };
    fitSoon();

    let historyReady = false;
    let lastSeq = 0;
    const buffered = [];
    const offData = ptyBus.onData((payload) => {
      if (payload.id !== tab.id) return;
      if (!historyReady) {
        buffered.push(payload);
        return;
      }
      if (typeof payload.seq === 'number') {
        if (payload.seq <= lastSeq) return;
        lastSeq = payload.seq;
      }
      term.write(payload.data);
    });

    api.pty
      .history(tab.id)
      .then((history) => {
        if (history && history.data) term.write(history.data);
        lastSeq = (history && history.seq) || 0;
        historyReady = true;
        for (const payload of buffered) {
          if (typeof payload.seq === 'number') {
            if (payload.seq <= lastSeq) continue;
            lastSeq = payload.seq;
          }
          term.write(payload.data);
        }
        buffered.length = 0;
      })
      .catch(() => {
        historyReady = true;
        const pending = buffered.splice(0);
        for (const payload of pending) term.write(payload.data);
      });

    const disposable = term.onData((data) => {
      api.pty.write(tab.id, data);
      // Arrow keys, Home/End and friends arrive as CSI sequences; their bytes
      // must not end up in the recorded command line.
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
          const submitted = lineRef.current;
          if (submitted.trim()) api.pty.submitLine(tab.id, submitted);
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

    const onResize = () => {
      try {
        fit.fit();
        api.pty.resize(tab.id, term.cols, term.rows);
      } catch {
        /* ignore */
      }
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(host);

    const copySelection = () => {
      const selection = term.getSelection();
      if (!selection) return false;
      api.clipboard.write(selection);
      term.clearSelection();
      return true;
    };

    const pasteClipboard = () => {
      api.clipboard
        .read()
        .then((text) => {
          if (text) api.pty.write(tab.id, text);
        })
        .catch(() => {});
    };

    // Mouse copy/paste through the browser's own clipboard events, so the
    // native shortcuts and any OS-level copy still reach the terminal.
    const onCopyEvent = (event) => {
      const selection = term.getSelection();
      if (!selection) return;
      event.clipboardData?.setData('text/plain', selection);
      event.preventDefault();
    };
    const onPasteEvent = (event) => {
      const text = event.clipboardData?.getData('text/plain');
      if (!text) return;
      event.preventDefault();
      api.pty.write(tab.id, text);
    };
    host.addEventListener('copy', onCopyEvent);
    host.addEventListener('paste', onPasteEvent);

    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown') return true;
      if (IS_MAC && event.metaKey && !event.ctrlKey && !event.altKey) {
        if (event.code === 'KeyC') {
          const selection = term.getSelection();
          if (selection) api.clipboard.write(selection);
          return false;
        }
        if (event.code === 'KeyV') {
          api.clipboard.read().then((text) => text && api.pty.write(tab.id, text)).catch(() => {});
          return false;
        }
        if (event.code === 'KeyA') {
          term.selectAll();
          return false;
        }
        return true;
      }
      // Ctrl+C copies when something is selected and only falls back to
      // interrupting the shell when nothing is selected; Ctrl+V always pastes.
      if (event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        if (event.code === 'KeyC' && term.hasSelection()) {
          copySelection();
          return false;
        }
        if (event.code === 'KeyV') {
          pasteClipboard();
          return false;
        }
      }
      // Ctrl+Insert / Shift+Insert are the Windows console aliases.
      if (event.code === 'Insert' && !event.altKey) {
        if (event.ctrlKey && term.hasSelection()) {
          copySelection();
          return false;
        }
        if (event.shiftKey) {
          pasteClipboard();
          return false;
        }
      }
      if (event.ctrlKey && event.shiftKey && event.code === 'KeyC') {
        const selection = term.getSelection();
        if (selection) api.clipboard.write(selection);
        return false;
      }
      if (event.ctrlKey && event.shiftKey && event.code === 'KeyV') {
        api.clipboard.read().then((text) => text && api.pty.write(tab.id, text)).catch(() => {});
        return false;
      }
      if (event.ctrlKey && event.shiftKey && event.code === 'KeyA') {
        term.selectAll();
        return false;
      }
      return true;
    });

    registerApi(tab.id, {
      clear: () => {
        term.clear();
        term.focus();
      },
      focus: () => term.focus(),
      fit: fitSoon,
    });

    return () => {
      offData();
      disposable.dispose();
      observer.disconnect();
      host.removeEventListener('copy', onCopyEvent);
      host.removeEventListener('paste', onPasteEvent);
      term.dispose();
      registerApi(tab.id, null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id]);

  useEffect(() => {
    if (!termRef.current) return;
    termRef.current.options.fontFamily = settings.fontFamily;
    termRef.current.options.fontSize = settings.fontSize;
    termRef.current.options.theme = THEMES[settings.terminalTheme] || THEMES['commandnotes-dark'];
    if (visible && fitRef.current) {
      requestAnimationFrame(() => {
        try {
          fitRef.current.fit();
          api.pty.resize(tab.id, termRef.current.cols, termRef.current.rows);
        } catch {
          /* ignore */
        }
      });
    }
  }, [settings.fontFamily, settings.fontSize, settings.terminalTheme, tab.id, visible]);

  useEffect(() => {
    if (visible && mounted && fitRef.current) {
      requestAnimationFrame(() => {
        try {
          fitRef.current.fit();
          api.pty.resize(tab.id, termRef.current.cols, termRef.current.rows);
          termRef.current.focus();
        } catch {
          /* ignore */
        }
      });
    }
  }, [visible, mounted, tab.id]);

  return <div className={`terminal-host ${visible ? 'visible' : ''}`} ref={hostRef} />;
}

export default function TerminalPage({ active, pendingSessionId, clearPendingSession }) {
  const { settings, info, shells, collections, sessions, refresh, pushToast, run, navigate, grantConsent } = useApp();
  const [tabs, setTabs] = useState([]);
  const [activeTabId, setActiveTabId] = useState(null);
  const [session, setSession] = useState(null);
  const [cwd, setCwd] = useState('');
  const [name, setName] = useState('');
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupName, setSetupName] = useState('');
  const [setupTopic, setSetupTopic] = useState('General');
  const [setupShell, setSetupShell] = useState('');
  const [starting, setStarting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [filter, setFilter] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [bootError, setBootError] = useState('');
  const terminalApi = useRef({});

  const registerTerminal = useCallback((id, value) => {
    if (value) terminalApi.current[id] = value;
    else delete terminalApi.current[id];
  }, []);

  const openTabs = useMemo(() => tabs.filter((tab) => !tab.closed), [tabs]);
  const activeTab = useMemo(() => tabs.find((tab) => tab.id === activeTabId) || openTabs[0] || null, [tabs, activeTabId, openTabs]);

  /* attach existing terminals or a requested session */
  useEffect(() => {
    if (!settings?.consent) return;
    let cancelled = false;
    (async () => {
      try {
        const existing = await api.pty.list();
        if (cancelled) return;
        if (existing.length) {
          setTabs(
            existing.map((term) => ({
              id: term.id,
              title: term.title,
              shell: term.shell,
              cwd: term.cwd,
              sessionId: term.sessionId,
              exited: !term.alive,
            }))
          );
          setActiveTabId((current) => current || existing[0].id);
          const withSession = existing.find((term) => term.sessionId);
          if (withSession && !session) {
            const data = await api.sessions.get(withSession.sessionId).catch(() => null);
            if (data && !cancelled) {
              setSession(data);
              setName(data.name);
              setCwd(data.cwd || withSession.cwd || '');
            }
          }
        }
      } catch (error) {
        if (!cancelled) setBootError(error.message || 'Could not read terminal state');
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings?.consent]);

  useEffect(() => {
    if (!pendingSessionId) return;
    let cancelled = false;
    (async () => {
      const data = await api.sessions.get(pendingSessionId).catch(() => null);
      if (!data || cancelled) return;
      setSession(data);
      setName(data.name);
      setCwd(data.cwd || '');
      const existingTab = tabs.find((tab) => tab.sessionId === data.id);
      if (existingTab) {
        setActiveTabId(existingTab.id);
      } else if (settings?.consent) {
        try {
          const created = await api.pty.create({ sessionId: data.id, shellId: data.shell?.id, cols: 100, rows: 28 });
          setTabs((current) => [...current, { ...created, sessionId: data.id, exited: false }]);
          setActiveTabId(created.id);
        } catch (error) {
          pushToast(error.message || 'Could not open a terminal for this session', 'error');
        }
      } else {
        pushToast('Grant terminal access in Settings to resume this session.', 'info');
      }
      clearPendingSession();
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSessionId]);

  /* live command capture */
  useEffect(() => {
    const off = ptyBus.onCapture((payload) => {
      setSession((current) => {
        if (!current || current.id !== payload.sessionId) return current;
        return {
          ...current,
          commands: [...(current.commands || []), payload.command],
          notes: [...(current.notes || []), payload.note],
        };
      });
    });
    // Hookless shells report output after the command was captured.
    const offUpdate = ptyBus.onCaptureUpdate((payload) => {
      setSession((current) => {
        if (!current || current.id !== payload.sessionId) return current;
        return {
          ...current,
          commands: (current.commands || []).map((item) =>
            item.id === payload.commandId ? payload.command : item
          ),
          notes: (current.notes || []).map((note) =>
            note.commandId === payload.commandId ? payload.note : note
          ),
        };
      });
    });
    return () => {
      off();
      offUpdate();
    };
  }, []);

  useEffect(() => {
    const offCwd = ptyBus.onCwd((payload) => {
      if (payload.id === activeTab?.id) setCwd(payload.cwd);
    });
    const offExit = ptyBus.onExit((payload) => {
      setTabs((current) => current.map((tab) => (tab.id === payload.id ? { ...tab, exited: true } : tab)));
    });
    return () => {
      offCwd();
      offExit();
    };
  }, [activeTab?.id]);

  useEffect(() => {
    const tab = tabs.find((item) => item.id === activeTabId);
    if (!tab || !tab.sessionId) return;
    if (session && session.id === tab.sessionId) return;
    let cancelled = false;
    api.sessions
      .get(tab.sessionId)
      .then((data) => {
        if (cancelled) return;
        setSession(data);
        setName(data.name);
        setCwd(data.cwd || tab.cwd || '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTabId, tabs]);

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      if (activeTab && terminalApi.current[activeTab.id]) terminalApi.current[activeTab.id].fit();
    }, 80);
    return () => clearTimeout(timer);
  }, [active, activeTab]);

  const startSession = async () => {
    if (!settings?.consent) {
      await grantConsent();
      return;
    }
    if (!shells.length) {
      pushToast('No compatible shell was detected on this computer.', 'error');
      return;
    }
    setStarting(true);
    try {
      const created = await api.sessions.create({
        name: setupName.trim() || `Practice ${new Date().toLocaleDateString()}`,
        topic: setupTopic || 'General',
        shellId: setupShell || shells[0].id,
      });
      const term = await api.pty.create({
        sessionId: created.id,
        shellId: setupShell || shells[0].id,
        cwd: settings.defaultCwd || undefined,
        cols: 100,
        rows: 28,
      });
      setSession(created);
      setName(created.name);
      setCwd(term.cwd || '');
      setTabs((current) => [...current, { ...term, sessionId: created.id, exited: false }]);
      setActiveTabId(term.id);
      setSetupOpen(false);
      setSetupName('');
      setSetupTopic('General');
      pushToast(`Recording started · ${created.name}`);
      await refresh({ quiet: true });
    } catch (error) {
      pushToast(error.message || 'Could not start the practice session', 'error');
    } finally {
      setStarting(false);
    }
  };

  const newTab = async () => {
    if (!settings?.consent) {
      pushToast('Grant terminal access first.', 'info');
      return;
    }
    if (!session?.id) {
      setSetupOpen(true);
      return;
    }
    try {
      const term = await api.pty.create({
        sessionId: session.id,
        shellId: session.shell?.id,
        cwd: settings.defaultCwd || undefined,
        cols: 100,
        rows: 28,
      });
      setTabs((current) => [...current, { ...term, sessionId: session.id, exited: false }]);
      setActiveTabId(term.id);
    } catch (error) {
      pushToast(error.message || 'Could not open another terminal', 'error');
    }
  };

  const closeTab = async (id) => {
    try {
      await api.pty.kill(id);
    } catch {
      /* ignore */
    }
    setTabs((current) => {
      const next = current.filter((tab) => tab.id !== id);
      if (activeTabId === id) setActiveTabId(next.length ? next[next.length - 1].id : null);
      return next;
    });
  };

  const setRecording = async (mode) => {
    if (!session) return;
    const updated = await run(() => api.recording.set(session.id, mode), null);
    if (updated) {
      setSession(updated);
      const label = mode === 'recording' ? 'Recording' : mode === 'paused' ? 'Recording paused' : 'Recording stopped';
      pushToast(`${label} · ${updated.name}`, 'info');
    }
  };

  const saveSession = async () => {
    if (!session) return;
    const saved = await run(() => api.sessions.save(session.id), 'Practice session saved with generated notes');
    if (saved) setSession(saved);
  };

  const finishSession = async () => {
    if (!session) return;
    const finished = await run(() => api.sessions.finish(session.id), 'Session finished — notes generated and saved');
    if (finished) setSession(finished);
  };

  const saveName = async () => {
    if (!session) return;
    const clean = name.trim();
    if (!clean || clean === session.name) {
      setName(session.name);
      return;
    }
    const updated = await run(() => api.sessions.update(session.id, { name: clean }), null);
    if (updated) {
      setSession(updated);
      pushToast('Session renamed');
    }
  };

  const setTopic = async (topic) => {
    if (!session) return;
    const updated = await run(() => api.sessions.update(session.id, { topic }), null);
    if (updated) setSession(updated);
  };

  const commands = session?.commands || [];
  const visibleCommands = useMemo(() => {
    const list = saveAllSafe(commands);
    const filtered = filter
      ? list.filter((command) => `${command.command} ${command.output} ${command.exitCode}`.toLowerCase().includes(filter.toLowerCase()))
      : list;
    return (showAll ? filtered : filtered.slice(-12)).slice().reverse();
  }, [commands, filter, showAll]);

  const integrationMode = activeTab?.integrationMode || session?.shell?.kind;
  const captureNote =
    activeTab && !activeTab.integrationMode
      ? 'Transcript mode: command text is captured from your typing; exit codes may be unavailable.'
      : 'Shell integration active: command boundaries and exit codes are captured.';

  if (!settings) return null;

  return (
    <div className="page terminal-page">
      <div className="page-head">
        <div>
          <h1>Practice Terminal</h1>
          <p>Run real commands in your own shell — every command is captured automatically.</p>
        </div>
        <div className="page-head-side head-actions">
          <Button variant="secondary" icon="plus" onClick={newTab}>
            New tab
          </Button>
          <Button icon="play" onClick={() => setSetupOpen(true)}>
            New session
          </Button>
        </div>
      </div>

      {!settings.consent ? (
        <Card className="consent-gate">
          <span className="consent-icon small">
            <Icon name="shield" size={26} />
          </span>
          <h2>Terminal access is off</h2>
          <p>
            CommandNotes needs your permission to open and interact with your system terminal. Commands will run with your current user
            permissions — never with automatic administrator or root access.
          </p>
          <div className="inline-actions">
            <Button icon="shield" onClick={grantConsent}>
              Allow Terminal Access
            </Button>
            <Button variant="ghost" onClick={() => navigate('settings')}>
              Change shell settings
            </Button>
          </div>
        </Card>
      ) : null}

      {bootError ? (
        <div className="banner warn">
          <Icon name="info" size={18} />
          <div>
            <strong>Terminal state could not be loaded</strong>
            <span>{bootError}</span>
          </div>
        </div>
      ) : null}

      {!openTabs.length ? (
        <Card className="terminal-start">
          <div className="terminal-start-hero">
            <span className="terminal-start-icon">
              <Icon name="terminal" size={30} />
            </span>
            <h2>Start a real practice session</h2>
            <p>
              CommandNotes opens your real {platformLabel(info?.platform)} shell: {shells.map((shell) => shell.label).join(', ') || 'detecting shells…'}
            </p>
            <div className="start-actions">
              <Button size="lg" icon="play" onClick={() => setSetupOpen(true)} disabled={!settings.consent}>
                Start practice session
              </Button>
              {!settings.consent ? (
                <Button size="lg" variant="secondary" icon="shield" onClick={grantConsent}>
                  Allow terminal access
                </Button>
              ) : null}
            </div>
            <div className="start-features">
              <div>
                <Icon name="check" size={15} /> Real node-pty shell
              </div>
              <div>
                <Icon name="check" size={15} /> Automatic command capture
              </div>
              <div>
                <Icon name="check" size={15} /> Notes generated offline
              </div>
            </div>
          </div>
          <div className="terminal-start-side">
            <h3>Recent sessions</h3>
            {sessions.slice(0, 4).map((item) => (
              <button key={item.id} type="button" className="recent-session-row" onClick={() => navigate('terminal', { sessionId: item.id })}>
                <span className="recent-session-dot" />
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.commandCount} commands · {formatDate(item.updatedAt, { time: false })}
                  </small>
                </span>
                <Icon name="chevron" size={15} />
              </button>
            ))}
            {!sessions.length ? <p className="muted-text">No sessions yet. Your first session will appear here.</p> : null}
          </div>
        </Card>
      ) : (
        <div className="terminal-layout">
          <Card className="terminal-card">
            <div className="terminal-tabs">
              <div className="terminal-tab-list">
                {tabs.map((tab) => (
                  <button
                    type="button"
                    key={tab.id}
                    className={`terminal-tab ${tab.id === activeTab?.id ? 'active' : ''} ${tab.exited ? 'exited' : ''}`}
                    onClick={() => setActiveTabId(tab.id)}
                  >
                    <Icon name="terminal" size={14} />
                    <span>{tab.title}</span>
                    {tab.exited ? <em>exited</em> : null}
                    <span
                      role="button"
                      tabIndex={0}
                      className="tab-close"
                      onClick={(event) => {
                        event.stopPropagation();
                        closeTab(tab.id);
                      }}
                      onKeyDown={(event) => event.key === 'Enter' && closeTab(tab.id)}
                      aria-label="Close terminal"
                    >
                      <Icon name="x" size={12} />
                    </span>
                  </button>
                ))}
              </div>
              <div className="terminal-top-actions">
                {session?.recording === 'recording' ? (
                  <Pill tone="success" icon="check">
                    Recording
                  </Pill>
                ) : session?.recording === 'paused' ? (
                  <Pill tone="warning" icon="pause">
                    Paused
                  </Pill>
                ) : (
                  <Pill tone="neutral" icon="stop">
                    Stopped
                  </Pill>
                )}
                <button type="button" className="ghost-action" onClick={() => activeTab && terminalApi.current[activeTab.id]?.clear()} title="Clear terminal">
                  <Icon name="refresh" size={15} />
                  Clear
                </button>
              </div>
            </div>

            <div className="terminal-toolbar">
              <div className="recording-controls">
                <span className="rec-label">
                  <span className={`rec-dot ${session?.recording === 'recording' ? 'live' : ''}`} />
                  {session?.recording === 'recording' ? 'Recording practice' : session?.recording === 'paused' ? 'Paused' : 'Not recording'}
                </span>
                {session?.recording === 'recording' ? (
                  <Button size="sm" variant="secondary" icon="pause" onClick={() => setRecording('paused')}>
                    Pause
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" icon="play" onClick={() => setRecording('recording')}>
                    {session?.recording === 'paused' ? 'Resume' : 'Start'}
                  </Button>
                )}
                <Button size="sm" variant="ghost" icon="stop" onClick={() => setRecording('stopped')} disabled={session?.recording === 'stopped'}>
                  Stop
                </Button>
                <span className="toolbar-divider" />
                <Button size="sm" variant="ghost" icon="save" onClick={saveSession} disabled={!session}>
                  Save
                </Button>
                <Button size="sm" variant="ghost" icon="check" onClick={finishSession} disabled={!session || session.status === 'finished'}>
                  Finish
                </Button>
              </div>
              <span className="cwd-label" title={cwd || session?.cwd || ''}>
                <Icon name="folder" size={14} />
                {cwd || session?.cwd || '~'}
              </span>
            </div>

            <div className="terminal-stage">
              {tabs.map((tab) => (
                <TerminalView
                  key={tab.id}
                  tab={tab}
                  settings={settings}
                  visible={tab.id === activeTab?.id}
                  registerApi={registerTerminal}
                />
              ))}
            </div>

            <div className="terminal-foot">
              <span>{IS_MAC ? '⌘C copy · ⌘V paste' : 'Select to copy · Ctrl+C copy · Ctrl+V paste'}</span>
              <span>
                {activeTab?.shell ? shellKindLabel(activeTab.shell.kind) : 'Shell'} · real process · {platformLabel(info?.platform)}
              </span>
            </div>
          </Card>

          <div className="terminal-side">
            <Card className="session-card">
              <div className="session-head">
                <div>
                  <span className="mini-label">Practice session</span>
                  <input
                    className="session-name-input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    onBlur={saveName}
                    onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                    maxLength={120}
                  />
                </div>
                <Pill tone={session?.status === 'finished' ? 'neutral' : session?.status === 'paused' ? 'warning' : 'success'}>
                  {session?.status === 'finished' ? 'Finished' : session?.status === 'paused' ? 'Paused' : 'Active'}
                </Pill>
              </div>

              <div className="session-meta">
                <label>
                  <span>Topic</span>
                  <select value={session?.topic || 'General'} onChange={(event) => setTopic(event.target.value)}>
                    <option value="General">General</option>
                    {collections.map((collection) => (
                      <option key={collection.id} value={collection.name}>
                        {collection.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div>
                  <span>Shell</span>
                  <strong>{session?.shell?.label || activeTab?.shell?.label || '—'}</strong>
                </div>
              </div>

              <p className="capture-note">
                <Icon name="info" size={13} />
                {captureNote}
              </p>

              <div className="session-stats">
                <div>
                  <strong>{commands.length}</strong>
                  <span>commands</span>
                </div>
                <div>
                  <strong>{session?.notes?.length || 0}</strong>
                  <span>notes</span>
                </div>
                <div>
                  <strong>{commands.filter((command) => typeof command.exitCode === 'number' && command.exitCode !== 0).length}</strong>
                  <span>failed</span>
                </div>
              </div>

              <div className="inline-actions">
                <Button size="sm" variant="secondary" icon="pdf" onClick={() => setExportOpen(true)} disabled={!session}>
                  Export session
                </Button>
                <Button size="sm" variant="ghost" icon="note" onClick={() => navigate('notes')}>
                  Notes
                </Button>
              </div>
            </Card>

            <Card className="capture-card">
              <div className="capture-head">
                <h3>
                  Captured commands <span>{commands.length}</span>
                </h3>
                <button type="button" className="link-button inline" onClick={() => setShowAll((value) => !value)}>
                  {showAll ? 'Show latest' : 'Show all'}
                </button>
              </div>
              {commands.length > 3 ? (
                <SearchInput value={filter} onChange={setFilter} placeholder="Filter captured output…" />
              ) : null}
              <div className="capture-list">
                {visibleCommands.length ? (
                  visibleCommands.map((command, index) => {
                    const failed = typeof command.exitCode === 'number' && command.exitCode !== 0;
                    const open = expanded === command.id;
                    return (
                      <div key={command.id || index} className={`capture-item ${open ? 'open' : ''}`}>
                        <button
                          type="button"
                          className="capture-item-head"
                          onClick={() => setExpanded(open ? null : command.id)}
                        >
                          <span className={`capture-status ${failed ? 'fail' : command.exitCode === null ? 'na' : 'ok'}`}>
                            {failed ? '!' : command.exitCode === null ? '?' : '✓'}
                          </span>
                          <code>{command.command}</code>
                          <span className="capture-time">{new Date(command.startedAt).toLocaleTimeString()}</span>
                        </button>
                        {open ? (
                          <div className="capture-detail">
                            <div className="capture-detail-meta">
                              <span>Exit: {command.exitCode === null || command.exitCode === undefined ? 'not available' : command.exitCode}</span>
                              <span>cwd: {command.cwd || '—'}</span>
                              {command.redacted ? <span className="redacted-tag">redacted</span> : null}
                            </div>
                            <pre>{command.output || 'No output captured for this command.'}</pre>
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                ) : (
                  <p className="muted-text capture-empty">
                    {filter ? 'No captured commands match that filter.' : 'Run a command in the terminal — it will appear here with its output and exit status.'}
                  </p>
                )}
              </div>
            </Card>

            <Card className="privacy-card">
              <Icon name="shield" size={18} />
              <p>
                Password prompts are skipped and detected secrets (tokens, keys, passwords) are redacted before notes are saved. Review the
                capture before exporting.
              </p>
            </Card>
          </div>
        </div>
      )}

      <Modal
        open={setupOpen}
        onClose={() => setSetupOpen(false)}
        title="Start a practice session"
        subtitle="CommandNotes records only this terminal window."
        width={560}
        footer={
          <>
            <Button variant="ghost" onClick={() => setSetupOpen(false)}>
              Cancel
            </Button>
            <Button icon="play" onClick={startSession} disabled={starting}>
              {starting ? 'Opening shell…' : 'Start recording'}
            </Button>
          </>
        }
      >
        <div className="setup-form">
          <Field label="Session name" hint="Give this practice session a name you'll recognise later.">
            <input
              value={setupName}
              onChange={(event) => setSetupName(event.target.value)}
              placeholder="e.g. Docker containers practice"
              maxLength={120}
              autoFocus
            />
          </Field>
          <Field label="Topic collection">
            <select value={setupTopic} onChange={(event) => setSetupTopic(event.target.value)}>
              <option value="General">General</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.name}>
                  {collection.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Shell" hint={settings.defaultCwd ? `Working directory: ${settings.defaultCwd}` : 'Working directory: your home folder'}>
            <div className="shell-picker compact">
              {shells.map((shell) => (
                <button
                  type="button"
                  key={shell.id}
                  className={`shell-option ${(setupShell || shells[0]?.id) === shell.id ? 'selected' : ''}`}
                  onClick={() => setSetupShell(shell.id)}
                >
                  <span className="shell-icon">
                    <Icon name={shell.id === 'cmd' || shell.id === 'powershell' ? 'windows' : shell.id === 'zsh' ? 'apple' : 'terminal'} size={17} />
                  </span>
                  <span className="shell-copy">
                    <strong>{shell.label}</strong>
                    <small>{shell.path}</small>
                  </span>
                  <span className={`radio-dot ${(setupShell || shells[0]?.id) === shell.id ? 'active' : ''}`} />
                </button>
              ))}
              {!shells.length ? <p className="field-hint">No shell detected. Check Settings.</p> : null}
            </div>
          </Field>
          <div className="welcome-note">
            <Icon name="info" size={15} />
            Commands run with the current OS user's permissions. Administrator/root access is never requested automatically.
          </div>
        </div>
      </Modal>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        scope="session"
        id={session?.id}
        title={session?.name}
      />
    </div>
  );
}

function saveAllSafe(commands) {
  if (!Array.isArray(commands)) return [];
  return commands.filter((command) => command && typeof command.command === 'string');
}
