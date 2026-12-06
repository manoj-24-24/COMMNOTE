import React, { useEffect, useState } from 'react';
import { api, downloadName, formatBytes } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Button, Modal, Pill } from './ui.jsx';
import { Icon } from './Icons.jsx';
import PdfPreview from './PdfPreview.jsx';

const FORMATS = [
  { value: 'pdf', label: 'PDF', hint: 'Formatted notes', icon: 'pdf', tone: 'red' },
  { value: 'md', label: 'Markdown', hint: 'Editable notes', icon: 'code', tone: 'purple' },
  { value: 'txt', label: 'TXT', hint: 'Plain text', icon: 'file', tone: 'slate' },
  { value: 'json', label: 'JSON', hint: 'Structured data', icon: 'database', tone: 'amber' },
];

export default function ExportDialog({ open, onClose, scope, id, title }) {
  const { settings, pushToast, run } = useApp();
  const [format, setFormat] = useState(settings?.exportFormat || 'pdf');
  const [destination, setDestination] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open) return;
    setResult(null);
    setPreview(null);
    setDestination('');
    setFormat(settings?.exportFormat || 'pdf');
  }, [open, settings?.exportFormat]);

  const chooseDestination = async () => {
    try {
      const chosen = await api.exports.choosePath({
        scope,
        id,
        format,
        suggestedName: downloadName(title, format),
      });
      if (!chosen.canceled) setDestination(chosen.file);
    } catch (error) {
      pushToast(error.message || 'Could not open the save dialog', 'error');
    }
  };

  const buildPreview = async () => {
    setPreviewLoading(true);
    try {
      const data = await api.exports.preview({ scope, id });
      setPreview(data);
    } catch (error) {
      pushToast(error.message || 'Could not build the preview', 'error');
    } finally {
      setPreviewLoading(false);
    }
  };

  const doExport = async () => {
    if (!destination) {
      await chooseDestination();
      return;
    }
    const output = await run(
      () => api.exports.run({ scope, id, format, destination }),
      `Exported ${format.toUpperCase()} to your computer`
    );
    if (output) {
      setResult(output);
      await run(() => api.settings.update({ lastExportFolder: destination.replace(/[\\/][^\\/]+$/, '') }), null);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Export notes"
      subtitle={title || 'Choose a format and destination'}
      width={880}
      className="export-modal"
      footer={
        <>
          <span className="export-destination-note">
            {destination ? <Pill tone="success" icon="check">Ready to save locally</Pill> : 'Nothing leaves this computer.'}
          </span>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {result ? (
            <>
              <Button variant="secondary" icon="folder" onClick={() => api.exports.showFile(result.file)}>
                Show in folder
              </Button>
              <Button icon="external" onClick={() => api.exports.openFile(result.file)}>
                Open file
              </Button>
            </>
          ) : (
            <Button icon="download" onClick={doExport}>
              {destination ? 'Export now' : 'Choose destination'}
            </Button>
          )}
        </>
      }
    >
      <div className="export-grid">
        <div className="export-formats">
          {FORMATS.map((item) => (
            <button
              type="button"
              key={item.value}
              className={`format-card ${format === item.value ? 'active' : ''}`}
              onClick={() => {
                setFormat(item.value);
                setPreview(null);
                setResult(null);
              }}
            >
              <span className={`format-icon tone-${item.tone}`}>
                <Icon name={item.icon} size={22} />
              </span>
              <span className="format-copy">
                <strong>{item.label}</strong>
                <small>{item.hint}</small>
              </span>
              {format === item.value ? <Icon name="check" size={16} /> : null}
            </button>
          ))}
        </div>

        <div className="export-main">
          <div className="export-path">
            <div>
              <span className="field-label">Destination</span>
              <p className="export-path-value">{destination || 'No file chosen yet'}</p>
            </div>
            <Button variant="secondary" size="sm" icon="folder" onClick={chooseDestination}>
              Browse
            </Button>
          </div>

          {format === 'pdf' ? (
            <div className="preview-block">
              <div className="preview-head">
                <div>
                  <strong>PDF preview</strong>
                  <p>Generated locally from your captured session.</p>
                </div>
                <Button variant="secondary" size="sm" icon="refresh" onClick={buildPreview} disabled={previewLoading}>
                  {previewLoading ? 'Building…' : preview ? 'Refresh preview' : 'Generate preview'}
                </Button>
              </div>
              {preview?.pdfBase64 ? (
                <PdfPreview base64={preview.pdfBase64} title={preview.title} />
              ) : (
                <div className="preview-placeholder">
                  <Icon name="pdf" size={26} />
                  <p>Generate a preview to check the layout before exporting.</p>
                </div>
              )}
            </div>
          ) : (
            <div className="preview-placeholder preview-placeholder-lg">
              <Icon name={format === 'md' ? 'code' : format === 'json' ? 'database' : 'file'} size={26} />
              <p>
                {format === 'md'
                  ? 'Markdown notes stay editable in any text editor and can be re-exported as PDF later.'
                  : format === 'json'
                    ? 'A structured JSON document with every captured command, output and note.'
                    : 'A clean plain-text document of your session for quick reading or printing.'}
              </p>
            </div>
          )}

          {result ? (
            <div className="export-result">
              <Icon name="check" size={18} />
              <div>
                <strong>Export complete</strong>
                <p>
                  {result.file} · {formatBytes(result.bytes)}
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
