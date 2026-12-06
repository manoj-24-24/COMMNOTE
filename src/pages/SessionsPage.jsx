import React, { useEffect, useMemo, useState } from 'react';
import { api, formatDate, formatDuration, platformLabel, relativeTime } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, ConfirmDialog, EmptyState, Pill, SearchInput } from '../components/ui.jsx';
import ExportDialog from '../components/ExportDialog.jsx';

export default function SessionsPage() {
  const { sessions, collections, navigate, run, pushToast, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('commands');
  const [exportOpen, setExportOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [noteDrafts, setNoteDrafts] = useState({});
  const [busyNote, setBusyNote] = useState(null);

  const list = searchResults || sessions;

  useEffect(() => {
    if (!query.trim()) {
      setSearchResults(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      try {
        const results = await api.sessions.search(query);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!list.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !list.some((item) => item.id === selectedId)) {
      setSelectedId(list[0].id);
    }
  }, [list, selectedId]);

  useEffect(() => {
    let cancelled = false;
    if (!selectedId) {
      setDetail(null);
      return undefined;
    }
    api.sessions
      .get(selectedId)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setNameDraft(data.name);
        const drafts = {};
        for (const note of data.notes || []) {
          drafts[note.id] = { explanation: note.explanation, personalNotes: note.personalNotes || '', title: note.title };
        }
        setNoteDrafts(drafts);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [selectedId, sessions]);

  const selectedSummary = useMemo(() => list.find((item) => item.id === selectedId), [list, selectedId]);

  const renameSession = async () => {
    if (!detail) return;
    const clean = nameDraft.trim();
    if (!clean || clean === detail.name) {
      setNameDraft(detail.name);
      return;
    }
    const updated = await run(() => api.sessions.update(detail.id, { name: clean }), 'Session renamed');
    if (updated) setDetail(updated);
  };

  const changeTopic = async (topic) => {
    if (!detail) return;
    const updated = await run(() => api.sessions.update(detail.id, { topic }), `Moved to ${topic}`);
    if (updated) {
      setDetail(updated);
      await refresh({ quiet: true });
    }
  };

  const deleteSession = async () => {
    if (!detail) return;
    const ok = await run(() => api.sessions.remove(detail.id), 'Session deleted');
    setConfirmDelete(false);
    if (ok !== null) {
      setSelectedId(null);
      setDetail(null);
      await refresh({ quiet: true });
    }
  };

  const saveNote = async (noteId) => {
    if (!detail) return;
    const draft = noteDrafts[noteId];
    if (!draft) return;
    setBusyNote(noteId);
    try {
      await api.notes.update(detail.id, noteId, {
        explanation: draft.explanation,
        personalNotes: draft.personalNotes,
        title: draft.title,
      });
      const updated = await api.sessions.get(detail.id);
      setDetail(updated);
      pushToast('Note saved');
      await refresh({ quiet: true });
    } catch (error) {
      pushToast(error.message || 'Could not save the note', 'error');
    } finally {
      setBusyNote(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Practice Sessions</h1>
          <p>{sessions.length} saved on this computer · reopen, edit and export any session.</p>
        </div>
        <div className="page-head-side head-actions">
          <SearchInput value={query} onChange={setQuery} placeholder="Search commands, notes, sessions…" className="wide-search" />
          <Button icon="plus" onClick={() => navigate('terminal')}>
            New session
          </Button>
        </div>
      </div>

      {!sessions.length ? (
        <Card>
          <EmptyState
            icon="terminal"
            title="No practice sessions yet"
            description="Open the practice terminal and run a command — CommandNotes records it here automatically."
            action={
              <Button icon="terminal" onClick={() => navigate('terminal')}>
                Start practising
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="master-detail">
          <Card className="master-list">
            <div className="master-list-head">
              <span>{searchResults ? `${list.length} result${list.length === 1 ? '' : 's'}` : 'Recent sessions'}</span>
              <Icon name="clock" size={15} />
            </div>
            <div className="master-scroll">
              {list.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`session-row ${item.id === selectedId ? 'active' : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className={`session-dot ${item.status}`} />
                  <span className="session-row-main">
                    <strong>{item.name}</strong>
                    <small>
                      {item.topic} · {item.commandCount} commands · {relativeTime(item.updatedAt)}
                    </small>
                  </span>
                  <span className="session-row-badges">
                    {item.failedCount ? <span className="mini-badge fail">{item.failedCount} failed</span> : null}
                    {item.status === 'active' ? <span className="mini-badge live">open</span> : null}
                  </span>
                </button>
              ))}
              {!list.length ? <p className="muted-text">No sessions match “{query}”.</p> : null}
            </div>
          </Card>

          <div className="detail-column">
            {detail ? (
              <>
                <Card className="detail-head-card">
                  <div className="detail-title-row">
                    <div className="detail-title">
                      <span className="mini-label">Session</span>
                      <input
                        className="detail-name-input"
                        value={nameDraft}
                        onChange={(event) => setNameDraft(event.target.value)}
                        onBlur={renameSession}
                        onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                      />
                      <div className="detail-meta">
                        <span>
                          <Icon name="clock" size={13} /> {formatDate(detail.createdAt)}
                        </span>
                        <span>
                          <Icon name="terminal" size={13} /> {detail.shell?.label || 'Shell'} · {platformLabel(detail.os)}
                        </span>
                        <span>
                          <Icon name="monitor" size={13} /> {formatDuration(selectedSummary?.durationMs || 0)}
                        </span>
                        <span>
                          <Icon name="database" size={13} /> Local JSON
                        </span>
                      </div>
                    </div>
                    <Pill tone={detail.status === 'finished' ? 'neutral' : detail.status === 'paused' ? 'warning' : 'success'}>
                      {detail.status}
                    </Pill>
                  </div>

                  <div className="detail-actions">
                    <label className="inline-select">
                      <Icon name="folder" size={14} />
                      <select value={detail.topic || 'General'} onChange={(event) => changeTopic(event.target.value)}>
                        <option value="General">General</option>
                        {collections.map((collection) => (
                          <option key={collection.id} value={collection.name}>
                            {collection.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button size="sm" variant="secondary" icon="terminal" onClick={() => navigate('terminal', { sessionId: detail.id })}>
                      Resume in terminal
                    </Button>
                    <Button size="sm" variant="secondary" icon="pdf" onClick={() => setExportOpen(true)}>
                      Export
                    </Button>
                    <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirmDelete(true)}>
                      Delete
                    </Button>
                  </div>
                </Card>

                <Card className="detail-content-card">
                  <div className="tabs">
                    <button type="button" className={tab === 'commands' ? 'active' : ''} onClick={() => setTab('commands')}>
                      Commands <span>{detail.commands?.length || 0}</span>
                    </button>
                    <button type="button" className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>
                      Notes <span>{detail.notes?.length || 0}</span>
                    </button>
                    <button type="button" className={tab === 'transcript' ? 'active' : ''} onClick={() => setTab('transcript')}>
                      Transcript <span>{detail.transcript?.length || 0}</span>
                    </button>
                  </div>

                  {tab === 'commands' ? (
                    <div className="command-timeline">
                      {(detail.commands || []).map((command, index) => {
                        const failed = typeof command.exitCode === 'number' && command.exitCode !== 0;
                        return (
                          <details key={command.id || index} className="command-item" open={index === (detail.commands.length - 1)}>
                            <summary>
                              <span className={`capture-status ${failed ? 'fail' : command.exitCode === null ? 'na' : 'ok'}`}>
                                {failed ? '!' : command.exitCode === null ? '?' : '✓'}
                              </span>
                              <code>{command.command}</code>
                              <span className="command-time">{new Date(command.startedAt).toLocaleTimeString()}</span>
                            </summary>
                            <div className="command-body">
                              <div className="command-meta">
                                <span>Exit status: {command.exitCode === null || command.exitCode === undefined ? 'not available' : command.exitCode}</span>
                                <span>cwd: {command.cwd || '—'}</span>
                                {command.redacted ? <span className="redacted-tag">redacted</span> : null}
                              </div>
                              <pre className="output-block">{command.output || 'No output captured.'}</pre>
                            </div>
                          </details>
                        );
                      })}
                      {!(detail.commands || []).length ? (
                        <p className="muted-text">This session has no captured commands yet.</p>
                      ) : null}
                    </div>
                  ) : null}

                  {tab === 'notes' ? (
                    <div className="note-editor-list">
                      {(detail.notes || []).map((note) => {
                        const draft = noteDrafts[note.id] || { explanation: note.explanation, personalNotes: note.personalNotes || '', title: note.title };
                        return (
                          <div className="note-editor" key={note.id}>
                            <div className="note-editor-head">
                              <input
                                className="note-title-input"
                                value={draft.title || ''}
                                onChange={(event) => setNoteDrafts((current) => ({ ...current, [note.id]: { ...draft, title: event.target.value } }))}
                              />
                              <Pill tone={note.known ? 'success' : 'neutral'}>{note.known ? 'Built-in' : 'Custom'}</Pill>
                            </div>
                            <pre className="note-command">{note.command}</pre>
                            <label className="field">
                              <span className="field-label">Explanation</span>
                              <textarea
                                rows={3}
                                value={draft.explanation || ''}
                                onChange={(event) =>
                                  setNoteDrafts((current) => ({ ...current, [note.id]: { ...draft, explanation: event.target.value } }))
                                }
                              />
                            </label>
                            {note.output ? (
                              <details className="note-output">
                                <summary>Captured output ({note.output.split('\n').length} lines)</summary>
                                <pre className="output-block">{note.output}</pre>
                              </details>
                            ) : null}
                            <label className="field">
                              <span className="field-label">Personal notes</span>
                              <textarea
                                rows={2}
                                placeholder="Add your own notes here…"
                                value={draft.personalNotes || ''}
                                onChange={(event) =>
                                  setNoteDrafts((current) => ({ ...current, [note.id]: { ...draft, personalNotes: event.target.value } }))
                                }
                              />
                            </label>
                            <div className="note-editor-foot">
                              <span>
                                Exit {note.exitStatus === null || note.exitStatus === undefined ? '—' : note.exitStatus} ·{' '}
                                {formatDate(note.practiceDate, { time: false })}
                              </span>
                              <Button size="sm" variant="secondary" icon="save" onClick={() => saveNote(note.id)} disabled={busyNote === note.id}>
                                {busyNote === note.id ? 'Saving…' : 'Save note'}
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                      {!(detail.notes || []).length ? (
                        <p className="muted-text">Notes are generated when commands are captured or when the session is finished.</p>
                      ) : null}
                    </div>
                  ) : null}

                  {tab === 'transcript' ? (
                    <div className="transcript-view">
                      <p className="muted-text">
                        Timestamped terminal transcript. Used when a shell has no command-boundary hooks (for example Command Prompt), so
                        output is never presented as per-command results.
                      </p>
                      <pre className="output-block transcript">
                        {(detail.transcript || [])
                          .slice(-500)
                          .map((entry) => `[${new Date(entry.at).toLocaleTimeString()}] ${entry.text}`)
                          .join('') || 'No transcript recorded for this session.'}
                      </pre>
                    </div>
                  ) : null}
                </Card>
              </>
            ) : (
              <Card>
                <EmptyState icon="clock" title="Select a session" description="Choose a practice session to review its commands and notes." />
              </Card>
            )}
          </div>
        </div>
      )}

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} scope="session" id={detail?.id} title={detail?.name} />

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={deleteSession}
        title="Delete this practice session?"
        message={`“${detail?.name || 'Session'}” and its notes will be deleted from this computer. This cannot be undone.`}
      />
    </div>
  );
}
