import React, { useEffect, useMemo, useState } from 'react';
import { api, formatDate } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, EmptyState, Pill, SearchInput, ConfirmDialog } from '../components/ui.jsx';
import ExportDialog from '../components/ExportDialog.jsx';

export default function NotesPage() {
  const { notes, collections, navigate, run, pushToast, refresh } = useApp();
  const [query, setQuery] = useState('');
  const [topic, setTopic] = useState('all');
  const [selectedKey, setSelectedKey] = useState(null);
  const [draft, setDraft] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const lower = query.trim().toLowerCase();
    return notes.filter((note) => {
      if (topic !== 'all' && note.category !== topic) return false;
      if (!lower) return true;
      return `${note.title} ${note.command} ${note.explanation} ${note.output} ${note.personalNotes || ''}`
        .toLowerCase()
        .includes(lower);
    });
  }, [notes, query, topic]);

  useEffect(() => {
    if (!filtered.length) {
      setSelectedKey(null);
      setDraft(null);
      return;
    }
    const key = selectedKey || `${filtered[0].sessionId}:${filtered[0].id}`;
    const found = filtered.find((note) => `${note.sessionId}:${note.id}` === key) || filtered[0];
    const nextKey = `${found.sessionId}:${found.id}`;
    if (nextKey !== selectedKey) setSelectedKey(nextKey);
    setDraft({
      sessionId: found.sessionId,
      id: found.id,
      title: found.title,
      explanation: found.explanation,
      personalNotes: found.personalNotes || '',
      category: found.category || 'General',
      original: found,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, notes, query, topic]);

  const selected = draft?.original;

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await api.notes.update(draft.sessionId, draft.id, {
        title: draft.title,
        explanation: draft.explanation,
        personalNotes: draft.personalNotes,
        category: draft.category,
      });
      pushToast('Note saved to this computer');
      await refresh({ quiet: true });
    } catch (error) {
      pushToast(error.message || 'Could not save the note', 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeNote = async () => {
    if (!draft) return;
    const ok = await run(() => api.notes.remove(draft.sessionId, draft.id), 'Note deleted');
    setConfirmDelete(false);
    if (ok !== null) {
      setSelectedKey(null);
      setDraft(null);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Saved Notes</h1>
          <p>{notes.length} editable notes generated from your real practice sessions.</p>
        </div>
        <div className="page-head-side head-actions">
          <SearchInput value={query} onChange={setQuery} placeholder="Search notes and commands…" className="wide-search" />
          <Button icon="download" onClick={() => setExportOpen(true)} disabled={!notes.length}>
            Export all notes
          </Button>
        </div>
      </div>

      {!notes.length ? (
        <Card>
          <EmptyState
            icon="note"
            title="No saved notes yet"
            description="Run a command in the practice terminal. CommandNotes explains it, captures the output and saves a note automatically."
            action={
              <Button icon="terminal" onClick={() => navigate('terminal')}>
                Open practice terminal
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="master-detail notes-layout">
          <Card className="master-list">
            <div className="master-list-head">
              <span>{filtered.length} notes</span>
              <Icon name="note" size={15} />
            </div>
            <div className="topic-filter">
              <select value={topic} onChange={(event) => setTopic(event.target.value)}>
                <option value="all">All topics</option>
                {collections.map((collection) => (
                  <option key={collection.id} value={collection.name}>
                    {collection.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="master-scroll">
              {filtered.map((note) => {
                const key = `${note.sessionId}:${note.id}`;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`note-row ${selectedKey === key ? 'active' : ''}`}
                    onClick={() => setSelectedKey(key)}
                  >
                    <span className="note-row-icon">
                      <Icon name="code" size={16} />
                    </span>
                    <span className="note-row-main">
                      <strong>{note.title || note.name}</strong>
                      <small>
                        {note.sessionName} · {note.category}
                      </small>
                    </span>
                    <span className={`mini-badge ${note.exitStatus === 0 ? 'ok' : note.exitStatus === null || note.exitStatus === undefined ? '' : 'fail'}`}>
                      {note.exitStatus === null || note.exitStatus === undefined ? '—' : note.exitStatus}
                    </span>
                  </button>
                );
              })}
              {!filtered.length ? <p className="muted-text">No notes match that search.</p> : null}
            </div>
          </Card>

          <div className="detail-column">
            {draft && selected ? (
              <Card className="note-detail">
                <div className="note-detail-head">
                  <div>
                    <span className="mini-label">Note</span>
                    <input
                      className="detail-name-input"
                      value={draft.title}
                      onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                    />
                    <div className="detail-meta">
                      <span>
                        <Icon name="clock" size={13} /> {formatDate(selected.practiceDate)}
                      </span>
                      <span>
                        <Icon name="terminal" size={13} /> {selected.sessionName}
                      </span>
                      <span>
                        <Icon name="folder" size={13} /> {selected.category}
                      </span>
                    </div>
                  </div>
                  <div className="note-detail-actions">
                    <Pill tone={selected.exitStatus === 0 ? 'success' : selected.exitStatus === null || selected.exitStatus === undefined ? 'neutral' : 'danger'}>
                      Exit {selected.exitStatus === null || selected.exitStatus === undefined ? 'not available' : selected.exitStatus}
                    </Pill>
                    {selected.redacted ? <Pill tone="warning">redacted</Pill> : null}
                  </div>
                </div>

                <div className="note-hero-command">
                  <span className="mini-label">Command</span>
                  <pre className="code-block">{selected.command}</pre>
                  {selected.syntax && selected.syntax !== selected.command ? (
                    <p className="syntax-line">
                      <strong>Syntax</strong> <code>{selected.syntax}</code>
                    </p>
                  ) : null}
                  {selected.example && selected.example !== selected.command ? (
                    <p className="syntax-line">
                      <strong>Example</strong> <code>{selected.example}</code>
                    </p>
                  ) : null}
                </div>

                <label className="field">
                  <span className="field-label">Explanation</span>
                  <textarea rows={3} value={draft.explanation} onChange={(event) => setDraft({ ...draft, explanation: event.target.value })} />
                </label>

                <label className="field">
                  <span className="field-label">Topic</span>
                  <select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}>
                    <option value="General">General</option>
                    {collections.map((collection) => (
                      <option key={collection.id} value={collection.name}>
                        {collection.name}
                      </option>
                    ))}
                  </select>
                </label>

                {selected.output ? (
                  <div className="field">
                    <span className="field-label">Captured output</span>
                    <pre className="output-block tall">{selected.output}</pre>
                  </div>
                ) : (
                  <div className="field">
                    <span className="field-label">Captured output</span>
                    <p className="muted-text">No output was captured for this command.</p>
                  </div>
                )}

                {selected.error ? (
                  <div className="error-box">
                    <Icon name="info" size={15} />
                    {selected.error}
                  </div>
                ) : null}

                <label className="field">
                  <span className="field-label">Personal notes</span>
                  <textarea
                    rows={4}
                    placeholder="Write what you learned, gotchas, or follow-up questions…"
                    value={draft.personalNotes}
                    onChange={(event) => setDraft({ ...draft, personalNotes: event.target.value })}
                  />
                </label>

                <div className="note-detail-foot">
                  <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirmDelete(true)}>
                    Delete note
                  </Button>
                  <div className="inline-actions">
                    <Button size="sm" variant="secondary" icon="terminal" onClick={() => navigate('terminal', { sessionId: draft.sessionId })}>
                      Open session
                    </Button>
                    <Button size="sm" variant="secondary" icon="pdf" onClick={() => setExportOpen(true)}>
                      Export this note
                    </Button>
                    <Button size="sm" icon="save" onClick={save} disabled={saving}>
                      {saving ? 'Saving…' : 'Save note'}
                    </Button>
                  </div>
                </div>
              </Card>
            ) : (
              <Card>
                <EmptyState icon="note" title="Select a note" description="Choose a note from the list to read and edit it." />
              </Card>
            )}
          </div>
        </div>
      )}

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        scope={selected && draft ? 'command' : 'all'}
        id={draft?.id}
        title={draft?.title || 'All saved notes'}
      />

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={removeNote}
        title="Delete this note?"
        message="The note will be removed from your local notes. The captured command stays in its practice session."
      />
    </div>
  );
}
