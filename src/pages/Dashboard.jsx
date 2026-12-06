import React, { useEffect, useMemo, useState } from 'react';
import { api, formatBytes, formatDate, platformLabel, relativeTime } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon, CollectionGlyph } from '../components/Icons.jsx';
import { Button, Card, CardHeader, EmptyState, Pill, StatCard } from '../components/ui.jsx';
import ExportDialog from '../components/ExportDialog.jsx';

export default function Dashboard() {
  const { dashboard, sessions, notes, settings, info, navigate, pushToast } = useApp();
  const [recentSession, setRecentSession] = useState(null);
  const [storage, setStorage] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportScope, setExportScope] = useState('all');

  const stats = dashboard?.stats || { sessions: 0, commands: 0, notes: 0, collections: 0 };
  const latest = useMemo(() => (sessions.length ? sessions[0] : null), [sessions]);
  const latestNotes = useMemo(() => notes.slice(0, 2), [notes]);

  useEffect(() => {
    let active = true;
    if (!latest) {
      setRecentSession(null);
      return undefined;
    }
    api.sessions
      .get(latest.id)
      .then((session) => active && setRecentSession(session))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [latest]);

  useEffect(() => {
    let active = true;
    api.storage
      .info()
      .then((data) => active && setStorage(data))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sessions.length, notes.length]);

  const commands = recentSession?.commands || [];

  const openExport = (scope) => {
    if (scope === 'all' && !notes.length) {
      pushToast('Capture a command first — there are no notes to export yet.', 'info');
      return;
    }
    if (scope === 'session' && !latest) {
      pushToast('Start a practice session first.', 'info');
      return;
    }
    setExportScope(scope);
    setExportOpen(true);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Welcome to CommandNotes!</h1>
          <p>Practise real commands, capture your sessions, and generate professional notes.</p>
        </div>
        <div className="page-head-side">
          <span className="script-tagline">Learn Smarter. Save Better.</span>
          <Pill tone="success" icon="check">
            {settings?.consent ? 'Terminal ready' : 'Read-only mode'}
          </Pill>
        </div>
      </div>

      {dashboard?.unfinished?.length ? (
        <div className="banner">
          <Icon name="clock" size={18} />
          <div>
            <strong>Unfinished practice session</strong>
            <span>
              {dashboard.unfinished[0].name} · {dashboard.unfinished[0].commandCount} commands captured · {relativeTime(dashboard.unfinished[0].updatedAt)}
            </span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('terminal', { sessionId: dashboard.unfinished[0].id })}>
            Resume session
          </Button>
        </div>
      ) : null}

      {!settings?.consent ? (
        <div className="banner warn">
          <Icon name="shield" size={18} />
          <div>
            <strong>Terminal access is off</strong>
            <span>Grant access in Settings → Privacy to launch a real shell.</span>
          </div>
          <Button size="sm" variant="secondary" onClick={() => navigate('settings')}>
            Open settings
          </Button>
        </div>
      ) : null}

      <div className="stats-grid">
        <StatCard icon="terminal" tone="blue" value={stats.sessions} label="Practice Sessions" onClick={() => navigate('sessions')} />
        <StatCard icon="code" tone="indigo" value={stats.commands} label="Commands Practised" onClick={() => navigate('sessions')} />
        <StatCard icon="note" tone="blue" value={stats.notes} label="Saved Notes" onClick={() => navigate('notes')} />
        <StatCard icon="folder" tone="amber" value={stats.collections} label="Topic Collections" onClick={() => navigate('collections')} />
      </div>

      <div className="dashboard-main">
        <Card className="terminal-preview-card">
          <div className="terminal-preview-head">
            <div className="terminal-preview-title">
              <span className="terminal-mini-icon">
                <Icon name="terminal" size={17} />
              </span>
              <strong>CommandNotes Terminal</strong>
              <span className={`rec-pill ${recentSession?.recording === 'recording' ? 'live' : 'idle'}`}>
                <span className="rec-dot" />
                {recentSession?.recording === 'recording' ? 'Recording…' : recentSession ? 'Session saved' : 'Ready'}
              </span>
            </div>
            <div className="terminal-preview-actions">
              <Button size="sm" variant="ghost" icon="terminal" onClick={() => navigate('terminal')}>
                Open terminal
              </Button>
            </div>
          </div>

          <div className="terminal-preview-body">
            <div className="terminal-preview-path">
              <span className="traffic red" />
              <span className="traffic amber" />
              <span className="traffic green" />
              <span>
                {platformLabel(info?.platform)} · {recentSession?.shell?.label || settings?.defaultShellId || 'system shell'}
              </span>
              <span className="terminal-preview-cwd">{recentSession?.cwd || '~'}</span>
            </div>
            <div className="terminal-preview-scroll">
              {commands.length ? (
                commands.slice(-6).map((command) => (
                  <div key={command.id} className="term-block">
                    <div className="term-line">
                      <span className="term-prompt">{promptFor(command)}</span>
                      <span className="term-cmd">{command.command}</span>
                    </div>
                    {command.output ? (
                      <pre className={`term-out ${typeof command.exitCode === 'number' && command.exitCode !== 0 ? 'error' : ''}`}>
                        {command.output.split('\n').slice(0, 5).join('\n')}
                      </pre>
                    ) : null}
                  </div>
                ))
              ) : (
                <div className="term-empty">
                  <span className="term-prompt">CommandNotes›</span> no commands captured yet
                  <br />
                  <button type="button" className="term-link" onClick={() => navigate('terminal')}>
                    Open the practice terminal to begin →
                  </button>
                </div>
              )}
              {commands.length ? (
                <div className="term-line term-live">
                  <span className="term-prompt">›</span>
                  <span className="term-cursor">▍</span>
                </div>
              ) : null}
            </div>
          </div>
        </Card>

        <Card className="notes-preview-card">
          <CardHeader
            icon="note"
            title="Generated Study Notes"
            action={<Pill tone="success" icon="check">{latestNotes.length ? 'Saved locally' : 'Waiting'}</Pill>}
          />
          {latestNotes.length ? (
            <div className="notes-preview-list">
              {latestNotes.map((note) => (
                <div className="note-preview" key={`${note.sessionId}-${note.id}`}>
                  <h3>{note.title || note.name}</h3>
                  <p className="note-preview-explanation">{note.explanation}</p>
                  <span className="mini-label">Example</span>
                  <pre className="mini-code">{note.example || note.command}</pre>
                  {note.output ? (
                    <>
                      <span className="mini-label">Output</span>
                      <pre className="mini-output">{note.output.split('\n').slice(0, 4).join('\n')}</pre>
                    </>
                  ) : null}
                  <div className="note-preview-foot">
                    <span>Exit {note.exitStatus === null || note.exitStatus === undefined ? '—' : note.exitStatus}</span>
                    <span>{formatDate(note.practiceDate, { time: false })}</span>
                  </div>
                </div>
              ))}
              <Button variant="secondary" size="sm" icon="note" onClick={() => navigate('notes')}>
                Open saved notes
              </Button>
            </div>
          ) : (
            <EmptyState
              icon="note"
              title="Notes appear as you practise"
              description="Every command you run is explained and saved with its output."
              action={
                <Button size="sm" icon="play" onClick={() => navigate('terminal')}>
                  Start practising
                </Button>
              }
            />
          )}
        </Card>
      </div>

      <div className="dashboard-bottom">
        <Card>
          <CardHeader
            icon="grid"
            title="Your Topic Collections"
            subtitle="Organize your notes by topic"
            action={
              <button type="button" className="link-button inline" onClick={() => navigate('collections')}>
                View all
              </button>
            }
          />
          <div className="collection-row">
            {(dashboard?.collections || []).slice(0, 5).map((collection) => (
              <button
                type="button"
                key={collection.id}
                className="collection-tile"
                onClick={() => navigate('collections')}
                title={`${collection.name} — ${collection.noteCount} notes`}
              >
                <CollectionGlyph icon={collection.icon} color={collection.color} size={42} />
                <strong>{collection.name.replace(' Basics', '').replace(' Commands', '').replace(' Practice', '')}</strong>
                <small>{collection.noteCount} notes</small>
              </button>
            ))}
            <button type="button" className="collection-tile create" onClick={() => navigate('collections')}>
              <span className="collection-plus">
                <Icon name="plus" size={20} />
              </span>
              <strong>Create New</strong>
              <small>Collection</small>
            </button>
          </div>
        </Card>

        <Card>
          <CardHeader icon="download" title="Export Options" subtitle="Download your notes in a preferred format." />
          <div className="export-row">
            <button type="button" className="export-tile" onClick={() => openExport('session')}>
              <span className="format-icon tone-red">
                <Icon name="pdf" size={20} />
              </span>
              <strong>PDF</strong>
              <small>Formatted notes</small>
            </button>
            <button type="button" className="export-tile" onClick={() => openExport('all')}>
              <span className="format-icon tone-purple">
                <Icon name="code" size={20} />
              </span>
              <strong>Markdown</strong>
              <small>Editable notes</small>
            </button>
            <button type="button" className="export-tile" onClick={() => openExport('all')}>
              <span className="format-icon tone-slate">
                <Icon name="file" size={20} />
              </span>
              <strong>TXT</strong>
              <small>Plain text</small>
            </button>
          </div>
          <Button className="full-width" icon="download" onClick={() => openExport(latest ? 'session' : 'all')}>
            Export Selected Notes
          </Button>
        </Card>

        <Card>
          <CardHeader icon="database" title="Storage Info" subtitle="Data stored locally on your device." />
          <ul className="storage-list">
            <li>
              <Icon name="check" size={15} />
              Auto Backup: {settings?.autoBackup ? 'On' : 'Off'}
            </li>
            <li>
              <Icon name="check" size={15} />
              Storage Used: {storage ? formatBytes(storage.totalBytes) : '—'}
            </li>
            <li>
              <Icon name="check" size={15} />
              Last Sync: Never (Local Only)
            </li>
          </ul>
          <div className="storage-path" title={storage?.dir || ''}>
            {storage?.dir || settings?.storageDir || ''}
          </div>
          <Button variant="secondary" className="full-width" icon="settings" onClick={() => navigate('settings')}>
            Manage Storage
          </Button>
        </Card>
      </div>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        scope={exportScope === 'session' ? 'session' : 'all'}
        id={exportScope === 'session' ? latest?.id : 'all'}
        title={exportScope === 'session' ? latest?.name || 'Latest practice session' : 'All saved notes'}
      />
    </div>
  );
}

function promptFor(command) {
  if (!command.shell) return '›';
  if (command.shell === 'powershell' || command.shell === 'pwsh') return 'PS>';
  if (command.shell === 'cmd') return 'C:\\>';
  return '$';
}
