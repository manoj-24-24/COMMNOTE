import React, { useMemo, useState } from 'react';
import { api, formatDate, relativeTime } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { CollectionGlyph, Icon, collectionInitials } from '../components/Icons.jsx';
import { Button, Card, ConfirmDialog, EmptyState, Field, Modal, Pill } from '../components/ui.jsx';
import ExportDialog from '../components/ExportDialog.jsx';

const PRESET_COLORS = ['#2563eb', '#2496ed', '#f05032', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#0ea5e9'];
const PRESET_ICONS = ['folder', 'docker', 'git', 'linux', 'python', 'windows', 'powershell', 'sql', 'network'];

export default function CollectionsPage() {
  const { collections, sessions, notes, run, pushToast, refresh, navigate } = useApp();
  const [selectedId, setSelectedId] = useState(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [draft, setDraft] = useState({ name: '', color: PRESET_COLORS[0], icon: 'folder' });
  const [exportOpen, setExportOpen] = useState(false);
  const [working, setWorking] = useState(false);

  const selected = useMemo(() => collections.find((collection) => collection.id === selectedId) || null, [collections, selectedId]);
  const collectionSessions = useMemo(
    () => (selected ? sessions.filter((session) => session.topic === selected.name) : []),
    [selected, sessions]
  );
  const collectionNotes = useMemo(
    () => (selected ? notes.filter((note) => note.category === selected.name) : []),
    [selected, notes]
  );

  const openCreate = () => {
    setDraft({ name: '', color: PRESET_COLORS[0], icon: 'folder' });
    setCreateOpen(true);
  };

  const createCollection = async () => {
    if (!draft.name.trim()) {
      pushToast('Give the collection a name', 'error');
      return;
    }
    setWorking(true);
    const created = await run(() => api.collections.create(draft), 'Collection created');
    setWorking(false);
    if (created) {
      setCreateOpen(false);
      setSelectedId(created.id);
    }
  };

  const openRename = (collection) => {
    setDraft({ name: collection.name, color: collection.color, icon: collection.icon });
    setSelectedId(collection.id);
    setRenameOpen(true);
  };

  const renameCollection = async () => {
    if (!selected) return;
    if (!draft.name.trim()) return;
    setWorking(true);
    const updated = await run(() => api.collections.rename(selected.id, draft.name.trim()), 'Collection renamed');
    setWorking(false);
    if (updated) setRenameOpen(false);
  };

  const deleteCollection = async () => {
    if (!selected) return;
    const ok = await run(() => api.collections.remove(selected.id), 'Collection deleted');
    setDeleteOpen(false);
    if (ok !== null) {
      setSelectedId(null);
      await refresh({ quiet: true });
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Collections</h1>
          <p>Organize practice sessions and notes by topic. Default collections are ready to use.</p>
        </div>
        <div className="page-head-side head-actions">
          <Button icon="plus" onClick={openCreate}>
            New collection
          </Button>
        </div>
      </div>

      <div className="collection-grid">
        {collections.map((collection) => (
          <Card
            key={collection.id}
            className={`collection-card ${selected?.id === collection.id ? 'selected' : ''}`}
            onClick={() => setSelectedId(collection.id === selectedId ? null : collection.id)}
          >
            <div className="collection-card-head">
              <CollectionGlyph icon={collection.icon} color={collection.color} size={46} initials={collectionInitials(collection.name)} />
              <div className="collection-card-tools">
                <button
                  type="button"
                  className="icon-btn"
                  title="Rename collection"
                  onClick={(event) => {
                    event.stopPropagation();
                    openRename(collection);
                  }}
                >
                  <Icon name="edit" size={15} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  title="Delete collection"
                  onClick={(event) => {
                    event.stopPropagation();
                    setSelectedId(collection.id);
                    setDeleteOpen(true);
                  }}
                >
                  <Icon name="trash" size={15} />
                </button>
              </div>
            </div>
            <h3>{collection.name}</h3>
            <p>{collection.sessionCount} sessions · {collection.noteCount} notes</p>
            <div className="collection-card-foot">
              {collection.builtin ? <Pill tone="neutral">Default</Pill> : <Pill tone="info">Custom</Pill>}
              <button
                type="button"
                className="link-button inline"
                onClick={(event) => {
                  event.stopPropagation();
                  setSelectedId(collection.id);
                  setExportOpen(true);
                }}
              >
                Export
              </button>
            </div>
          </Card>
        ))}

        <button type="button" className="collection-create-tile" onClick={openCreate}>
          <span className="collection-plus">
            <Icon name="plus" size={22} />
          </span>
          <strong>Create collection</strong>
          <small>Group sessions by topic</small>
        </button>
      </div>

      {selected ? (
        <Card className="collection-detail">
          <div className="collection-detail-head">
            <div className="collection-detail-title">
              <CollectionGlyph icon={selected.icon} color={selected.color} size={38} initials={collectionInitials(selected.name)} />
              <div>
                <h2>{selected.name}</h2>
                <p>{selected.noteCount} notes across {selected.sessionCount} sessions</p>
              </div>
            </div>
            <div className="inline-actions">
              <Button size="sm" variant="secondary" icon="edit" onClick={() => openRename(selected)}>
                Rename
              </Button>
              <Button size="sm" variant="secondary" icon="pdf" onClick={() => setExportOpen(true)} disabled={!collectionNotes.length}>
                Export collection
              </Button>
              <Button size="sm" icon="note" onClick={() => navigate('notes')}>
                View notes
              </Button>
              <Button size="sm" variant="danger" icon="trash" onClick={() => setDeleteOpen(true)}>
                Delete
              </Button>
            </div>
          </div>

          {collectionSessions.length ? (
            <div className="collection-session-list">
              {collectionSessions.map((session) => (
                <button
                  key={session.id}
                  type="button"
                  className="collection-session-row"
                  onClick={() => navigate('terminal', { sessionId: session.id })}
                >
                  <span className={`session-dot ${session.status}`} />
                  <span>
                    <strong>{session.name}</strong>
                    <small>
                      {session.commandCount} commands · {relativeTime(session.updatedAt)} · {formatDate(session.createdAt, { time: false })}
                    </small>
                  </span>
                  <Pill tone={session.status === 'finished' ? 'neutral' : 'success'}>{session.status}</Pill>
                  <Icon name="chevron" size={15} />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon="folder"
              title="No sessions in this collection yet"
              description="Start a practice session and choose this collection as its topic."
              action={
                <Button size="sm" icon="terminal" onClick={() => navigate('terminal')}>
                  Start practising
                </Button>
              }
            />
          )}
        </Card>
      ) : null}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New collection"
        subtitle="Group related practice sessions and notes."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button icon="plus" onClick={createCollection} disabled={working}>
              Create collection
            </Button>
          </>
        }
      >
        <div className="setup-form">
          <Field label="Collection name">
            <input
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="e.g. Kubernetes Practice"
              autoFocus
              maxLength={60}
            />
          </Field>
          <Field label="Colour">
            <div className="swatch-row">
              {PRESET_COLORS.map((color) => (
                <button
                  type="button"
                  key={color}
                  className={`swatch ${draft.color === color ? 'active' : ''}`}
                  style={{ background: color }}
                  onClick={() => setDraft({ ...draft, color })}
                  aria-label={color}
                />
              ))}
            </div>
          </Field>
          <Field label="Icon">
            <div className="swatch-row">
              {PRESET_ICONS.map((icon) => (
                <button
                  type="button"
                  key={icon}
                  className={`icon-swatch ${draft.icon === icon ? 'active' : ''}`}
                  onClick={() => setDraft({ ...draft, icon })}
                >
                  <CollectionGlyph icon={icon} color={draft.color} size={30} initials={collectionInitials(draft.name)} />
                </button>
              ))}
            </div>
          </Field>
        </div>
      </Modal>

      <Modal
        open={renameOpen}
        onClose={() => setRenameOpen(false)}
        title="Rename collection"
        subtitle="Sessions and notes in this collection move with the new name."
        footer={
          <>
            <Button variant="ghost" onClick={() => setRenameOpen(false)}>
              Cancel
            </Button>
            <Button icon="save" onClick={renameCollection} disabled={working}>
              Save name
            </Button>
          </>
        }
      >
        <Field label="Collection name" hint="This updates the topic label on every session in the collection.">
          <input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} autoFocus maxLength={60} />
        </Field>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={deleteCollection}
        title="Delete this collection?"
        message="The collection is removed. Sessions and notes keep their topic label and are not deleted."
        confirmLabel="Delete collection"
      />

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        scope="collection"
        id={selected?.id}
        title={selected?.name}
      />
    </div>
  );
}
