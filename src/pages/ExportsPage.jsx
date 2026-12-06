import React, { useMemo, useState } from 'react';
import { api, formatBytes, formatDate } from '../lib/api.js';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, ConfirmDialog, EmptyState, Pill } from '../components/ui.jsx';
import { useApp as useStore } from '../lib/store.jsx';

const FORMAT_META = {
  pdf: { icon: 'pdf', label: 'PDF', tone: 'red' },
  md: { icon: 'code', label: 'Markdown', tone: 'purple' },
  txt: { icon: 'file', label: 'TXT', tone: 'slate' },
  json: { icon: 'database', label: 'JSON', tone: 'amber' },
};

export default function ExportsPage() {
  const { exports, refresh, pushToast, navigate } = useStore();
  const [clearOpen, setClearOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const lower = query.trim().toLowerCase();
    if (!lower) return exports;
    return exports.filter((item) => `${item.title} ${item.topic} ${item.file} ${item.format}`.toLowerCase().includes(lower));
  }, [exports, query]);

  const stats = useMemo(() => {
    const pdf = exports.filter((item) => item.format === 'pdf').length;
    const bytes = exports.reduce((total, item) => total + (item.bytes || 0), 0);
    return { total: exports.length, pdf, bytes };
  }, [exports]);

  const clearHistory = async () => {
    try {
      await api.exports.clear();
      pushToast('Export history cleared — files on disk are untouched');
      await refresh({ quiet: true });
    } catch (error) {
      pushToast(error.message || 'Could not clear history', 'error');
    }
    setClearOpen(false);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Export History</h1>
          <p>A local record of every document you exported. Files stay in the folders you chose.</p>
        </div>
        <div className="page-head-side head-actions">
          <div className="search-input">
            <Icon name="search" size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search exports…" />
          </div>
          <Button variant="ghost" icon="trash" onClick={() => setClearOpen(true)} disabled={!exports.length}>
            Clear history
          </Button>
        </div>
      </div>

      <div className="stats-grid compact">
        <div className="mini-stat">
          <span className="mini-stat-icon blue">
            <Icon name="download" size={18} />
          </span>
          <div>
            <strong>{stats.total}</strong>
            <span>Total exports</span>
          </div>
        </div>
        <div className="mini-stat">
          <span className="mini-stat-icon red">
            <Icon name="pdf" size={18} />
          </span>
          <div>
            <strong>{stats.pdf}</strong>
            <span>PDF documents</span>
          </div>
        </div>
        <div className="mini-stat">
          <span className="mini-stat-icon green">
            <Icon name="database" size={18} />
          </span>
          <div>
            <strong>{formatBytes(stats.bytes)}</strong>
            <span>Total written</span>
          </div>
        </div>
      </div>

      <Card>
        {filtered.length ? (
          <div className="export-history">
            <div className="export-history-head">
              <span>Document</span>
              <span>Format</span>
              <span>Created</span>
              <span>Size</span>
              <span>Actions</span>
            </div>
            {filtered.map((item) => {
              const meta = FORMAT_META[item.format] || FORMAT_META.pdf;
              return (
                <div className="export-history-row" key={item.id}>
                  <div className="export-history-title">
                    <span className={`format-icon tone-${meta.tone}`}>
                      <Icon name={meta.icon} size={18} />
                    </span>
                    <div>
                      <strong>{item.title}</strong>
                      <small title={item.file}>{item.file}</small>
                    </div>
                  </div>
                  <div>
                    <Pill tone="neutral">{meta.label}</Pill>
                  </div>
                  <span className="muted-cell">{formatDate(item.createdAt)}</span>
                  <span className="muted-cell">{formatBytes(item.bytes)}</span>
                  <div className="row-actions">
                    <Button size="sm" variant="ghost" icon="external" onClick={() => api.exports.openFile(item.file).catch((error) => pushToast(error.message, 'error'))}>
                      Open
                    </Button>
                    <Button size="sm" variant="ghost" icon="folder" onClick={() => api.exports.showFile(item.file).catch((error) => pushToast(error.message, 'error'))}>
                      Show
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState
            icon="download"
            title={exports.length ? 'No exports match your search' : 'No exports yet'}
            description={
              exports.length
                ? 'Try another title, format or file name.'
                : 'Export a session, collection or all your notes. PDF, Markdown, TXT and JSON are supported.'
            }
            action={
              <Button icon="note" onClick={() => navigate('notes')}>
                Go to saved notes
              </Button>
            }
          />
        )}
      </Card>

      <div className="privacy-note">
        <Icon name="shield" size={16} />
        <span>Export history is stored in your local CommandNotes folder. Clearing it does not delete any exported files.</span>
      </div>

      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={clearHistory}
        title="Clear export history?"
        message="This only clears the list. The exported files on your computer stay where they are."
        confirmLabel="Clear history"
      />
    </div>
  );
}
