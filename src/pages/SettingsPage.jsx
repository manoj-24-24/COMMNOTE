import React, { useEffect, useState } from 'react';
import { api, formatBytes, formatDate, platformLabel } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, CardHeader, ConfirmDialog, Field, Modal, Pill, Toggle } from '../components/ui.jsx';

const FONT_OPTIONS = [
  { value: '"JetBrains Mono", "Cascadia Code", Menlo, Consolas, monospace', label: 'JetBrains Mono / Cascadia' },
  { value: 'Consolas, "Courier New", monospace', label: 'Consolas' },
  { value: '"Fira Code", monospace', label: 'Fira Code' },
  { value: 'Menlo, Monaco, "Courier New", monospace', label: 'Menlo / Monaco' },
  { value: '"Courier New", monospace', label: 'Courier New' },
];

export default function SettingsPage() {
  const { settings, info, shells, updateSettings, refresh, run, pushToast, navigate } = useApp();
  const [storage, setStorage] = useState(null);
  const [cwdDraft, setCwdDraft] = useState(settings?.defaultCwd || '');
  const [snapshots, setSnapshots] = useState([]);
  const [storageModal, setStorageModal] = useState(false);
  const [migrate, setMigrate] = useState(true);
  const [restoreName, setRestoreName] = useState(null);
  const [busy, setBusy] = useState(false);
  const [revokeConfirm, setRevokeConfirm] = useState(false);

  const loadStorage = async () => {
    try {
      const [infoData, backups] = await Promise.all([api.storage.info(), api.backup.list()]);
      setStorage(infoData);
      setSnapshots(backups);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    loadStorage();
  }, [settings?.storageDir, settings?.autoBackup]);

  useEffect(() => {
    setCwdDraft(settings?.defaultCwd || '');
  }, [settings?.defaultCwd]);

  if (!settings) return null;

  const commit = async (patch) => {
    try {
      await updateSettings(patch);
    } catch {
      /* toast already shown */
    }
  };

  const chooseCwd = async () => {
    const result = await api.settings.chooseDirectory('working');
    if (!result.canceled) {
      await commit({ defaultCwd: result.dir });
      setCwdDraft(result.dir);
    }
  };

  const chooseExportDir = async () => {
    const result = await api.settings.chooseDirectory('export');
    if (!result.canceled) await commit({ exportDir: result.dir });
  };

  const changeStorage = async () => {
    setBusy(true);
    try {
      const result = await api.settings.chooseStorage(migrate);
      if (result.canceled) return;
      pushToast(result.migrated ? `Storage moved — ${result.migrated} item(s) copied` : 'Storage folder updated');
      await refresh({ quiet: true });
      await loadStorage();
      setStorageModal(false);
    } catch (error) {
      pushToast(error.message || 'Could not change the storage folder', 'error');
    } finally {
      setBusy(false);
    }
  };

  const createBackup = async () => {
    const result = await run(() => api.backup.create(), 'Backup snapshot created');
    if (result) await loadStorage();
  };

  const exportBackup = async () => {
    const result = await api.backup.export();
    if (!result.canceled) pushToast(`Backup exported (${result.sessions} sessions)`);
  };

  const importBackup = async () => {
    const result = await api.backup.import();
    if (!result.canceled) {
      pushToast(`Imported ${result.imported} session(s) from backup`);
      await refresh({ quiet: true });
      await loadStorage();
    }
  };

  const restoreSnapshot = async () => {
    if (!restoreName) return;
    const ok = await run(() => api.backup.restoreSnapshot(restoreName), 'Backup restored');
    setRestoreName(null);
    if (ok) {
      await refresh({ quiet: true });
      await loadStorage();
    }
  };

  const revokeAccess = async () => {
    try {
      await api.app.consent(false);
      await refresh({ quiet: true });
      pushToast('Terminal access revoked. Existing terminal tabs are closed when the app restarts.', 'info');
    } catch (error) {
      pushToast(error.message || 'Could not revoke access', 'error');
    }
    setRevokeConfirm(false);
  };

  return (
    <div className="page settings-page">
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Everything is stored locally. Preferences apply immediately.</p>
        </div>
        <div className="page-head-side">
          <Pill tone="success" icon="check">
            All changes saved automatically
          </Pill>
        </div>
      </div>

      <div className="settings-grid">
        <Card>
          <CardHeader icon="sun" title="Appearance" subtitle="Theme, typography and terminal colours" />
          <div className="setting-block">
            <span className="field-label">Application theme</span>
            <div className="theme-cards">
              <button
                type="button"
                className={`theme-card light ${settings.theme === 'light' ? 'active' : ''}`}
                onClick={() => commit({ theme: 'light' })}
              >
                <span className="theme-preview light" />
                <strong>Light</strong>
                <small>Clean white &amp; blue</small>
              </button>
              <button
                type="button"
                className={`theme-card dark ${settings.theme === 'dark' ? 'active' : ''}`}
                onClick={() => commit({ theme: 'dark' })}
              >
                <span className="theme-preview dark" />
                <strong>Dark</strong>
                <small>Deep navy workspace</small>
              </button>
            </div>
          </div>

          <Field label="Terminal theme">
            <select value={settings.terminalTheme} onChange={(event) => commit({ terminalTheme: event.target.value })}>
              <option value="commandnotes-dark">CommandNotes dark (navy)</option>
              <option value="classic-dark">Classic black</option>
              <option value="light">Light terminal</option>
            </select>
          </Field>

          <div className="two-col">
            <Field label="Terminal font">
              <select value={FONT_OPTIONS.some((option) => option.value === settings.fontFamily) ? settings.fontFamily : ''} onChange={(event) => event.target.value && commit({ fontFamily: event.target.value })}>
                {!FONT_OPTIONS.some((option) => option.value === settings.fontFamily) ? <option value="">Custom: {settings.fontFamily}</option> : null}
                {FONT_OPTIONS.map((option) => (
                  <option key={option.label} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`Font size — ${settings.fontSize}px`}>
              <input
                type="range"
                min="10"
                max="24"
                step="1"
                value={settings.fontSize}
                onChange={(event) => commit({ fontSize: Number(event.target.value) })}
              />
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader icon="terminal" title="Shell &amp; working directory" subtitle="Choose the real shell CommandNotes launches" />
          <Field label="Default shell" hint="Only shells detected on this computer are listed.">
            <select value={settings.defaultShellId || ''} onChange={(event) => commit({ defaultShellId: event.target.value })}>
              <option value="">Automatic (first available)</option>
              {shells.map((shell) => (
                <option key={shell.id} value={shell.id}>
                  {shell.label} — {shell.path}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Default working directory" hint="New terminals start here. Leave empty to use your home folder.">
            <div className="input-with-button">
              <input value={cwdDraft} onChange={(event) => setCwdDraft(event.target.value)} onBlur={() => cwdDraft !== settings.defaultCwd && commit({ defaultCwd: cwdDraft })} placeholder="Home folder" />
              <Button variant="secondary" size="sm" icon="folder" onClick={chooseCwd}>
                Browse
              </Button>
            </div>
          </Field>
          <div className="setting-note">
            <Icon name="shield" size={16} />
            <p>
              CommandNotes runs commands with your current OS user permissions. It never requests administrator or root access and never
              executes commands automatically.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader
            icon="database"
            title="Local storage"
            subtitle="JSON and Markdown files only — no database, no cloud"
            action={
              <Button size="sm" variant="secondary" icon="folder" onClick={() => api.settings.revealStorage()}>
                Open folder
              </Button>
            }
          />
          <div className="storage-big-path">{settings.storageDir}</div>
          <div className="storage-breakdown">
            {(storage?.parts || []).map((part) => (
              <div key={part.name}>
                <span>{part.name}</span>
                <strong>{formatBytes(part.bytes)}</strong>
              </div>
            ))}
            <div>
              <span>Total</span>
              <strong>{formatBytes(storage?.totalBytes || 0)}</strong>
            </div>
          </div>
          <div className="inline-actions">
            <Button variant="secondary" size="sm" icon="folder" onClick={() => setStorageModal(true)}>
              Change storage folder
            </Button>
            <Button variant="ghost" size="sm" icon="refresh" onClick={loadStorage}>
              Recalculate
            </Button>
          </div>
        </Card>

        <Card>
          <CardHeader icon="save" title="Saving &amp; backups" subtitle="Keep your practice sessions safe" />
          <Toggle label="Auto-save sessions" description="Saves after every captured command." checked={settings.autoSave} onChange={(value) => commit({ autoSave: value })} />
          <Toggle label="Automatic backups" description="Creates a local snapshot of all sessions." checked={settings.autoBackup} onChange={(value) => commit({ autoBackup: value })} />
          <Field label="Backup frequency">
            <select value={settings.backupFrequencyDays} onChange={(event) => commit({ backupFrequencyDays: Number(event.target.value) })}>
              <option value="1">Every day</option>
              <option value="3">Every 3 days</option>
              <option value="7">Every week</option>
              <option value="14">Every 2 weeks</option>
            </select>
          </Field>
          <div className="inline-actions">
            <Button size="sm" variant="secondary" icon="save" onClick={createBackup}>
              Backup now
            </Button>
            <Button size="sm" variant="ghost" icon="download" onClick={exportBackup}>
              Export backup file
            </Button>
            <Button size="sm" variant="ghost" icon="refresh" onClick={importBackup}>
              Restore from file
            </Button>
          </div>
          {snapshots.length ? (
            <div className="snapshot-list">
              <span className="mini-label">Recent snapshots</span>
              {snapshots.slice(0, 4).map((snapshot) => (
                <div className="snapshot-row" key={snapshot.name}>
                  <div>
                    <strong>{formatDate(snapshot.createdAt)}</strong>
                    <small>{formatBytes(snapshot.size)} · {snapshot.name}</small>
                  </div>
                  <button type="button" className="link-button inline" onClick={() => setRestoreName(snapshot.name)}>
                    Restore
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </Card>

        <Card>
          <CardHeader icon="download" title="Export preferences" subtitle="Defaults for PDF, Markdown, TXT and JSON" />
          <Field label="Default format">
            <select value={settings.exportFormat} onChange={(event) => commit({ exportFormat: event.target.value })}>
              <option value="pdf">PDF</option>
              <option value="md">Markdown</option>
              <option value="txt">Plain text</option>
              <option value="json">JSON</option>
            </select>
          </Field>
          <Field label="Default export folder" hint="Used as the starting folder in the save dialog, including PDF previews.">
            <div className="input-with-button">
              <input readOnly value={settings.exportDir || 'Documents'} />
              <Button variant="secondary" size="sm" icon="folder" onClick={chooseExportDir}>
                Choose
              </Button>
            </div>
          </Field>
        </Card>

        <Card>
          <CardHeader icon="shield" title="Privacy &amp; permissions" subtitle="You stay in control of what is captured" />
          <div className={`permission-row ${settings.consent ? 'granted' : 'revoked'}`}>
            <div>
              <strong>{settings.consent ? 'Terminal access granted' : 'Terminal access not granted'}</strong>
              <small>
                {settings.consent
                  ? `Opens ${shells.find((shell) => shell.id === settings.defaultShellId)?.label || 'a system shell'} with your user permissions.`
                  : 'The practice terminal is unavailable until you allow access.'}
              </small>
            </div>
            {settings.consent ? (
              <Button size="sm" variant="ghost" onClick={() => setRevokeConfirm(true)}>
                Revoke access
              </Button>
            ) : (
              <Button size="sm" icon="shield" onClick={() => api.app.consent(true).then(() => refresh({ quiet: true }))}>
                Allow access
              </Button>
            )}
          </div>
          <Toggle
            label="Redact detected secrets"
            description="Masks tokens, API keys and password arguments before saving or exporting."
            checked={settings.redactSensitive}
            onChange={(value) => commit({ redactSensitive: value })}
          />
          <Toggle
            label="Capture command text"
            description="Disable to keep only the terminal transcript and captured output."
            checked={settings.captureCommandText}
            onChange={(value) => commit({ captureCommandText: value })}
          />
          <div className="setting-note">
            <Icon name="info" size={16} />
            <p>
              Password prompts are skipped when detected. Shell history can still contain credentials — review captured commands before
              sharing PDFs or backups.
            </p>
          </div>
        </Card>

        <Card className="about-card">
          <CardHeader icon="info" title="About CommandNotes" subtitle="Practise. Learn. Save." />
          <div className="about-grid">
            <div>
              <span>Version</span>
              <strong>{info?.version}</strong>
            </div>
            <div>
              <span>Platform</span>
              <strong>{platformLabel(info?.platform)} {info?.arch}</strong>
            </div>
            <div>
              <span>Electron</span>
              <strong>{info?.electron}</strong>
            </div>
            <div>
              <span>Node</span>
              <strong>{info?.node}</strong>
            </div>
            <div className="wide">
              <span>Configuration file</span>
              <strong className="mono">{storage?.configFile || info?.storageDir}</strong>
            </div>
          </div>
          <div className="inline-actions">
            <Button variant="secondary" size="sm" icon="download" onClick={() => navigate('downloads')}>
              Download for Windows, macOS &amp; Linux
            </Button>
          </div>
        </Card>
      </div>

      <Modal
        open={storageModal}
        onClose={() => setStorageModal(false)}
        title="Change storage folder"
        subtitle="All sessions, notes, backups and export history move together."
        footer={
          <>
            <Button variant="ghost" onClick={() => setStorageModal(false)}>
              Cancel
            </Button>
            <Button icon="folder" onClick={changeStorage} disabled={busy}>
              {busy ? 'Moving…' : 'Choose folder'}
            </Button>
          </>
        }
      >
        <p className="confirm-text">
          CommandNotes currently stores data in <code>{settings.storageDir}</code>. You will choose a new folder next.
        </p>
        <Toggle
          label="Copy existing data to the new folder"
          description="Recommended. The old folder is left untouched, so nothing is lost."
          checked={migrate}
          onChange={setMigrate}
        />
      </Modal>

      <ConfirmDialog
        open={Boolean(restoreName)}
        onClose={() => setRestoreName(null)}
        onConfirm={restoreSnapshot}
        title="Restore this backup?"
        message="Your current sessions will be replaced by the snapshot. Create a backup first if you want to keep the current state."
        confirmLabel="Restore backup"
        danger
      />

      <ConfirmDialog
        open={revokeConfirm}
        onClose={() => setRevokeConfirm(false)}
        onConfirm={revokeAccess}
        title="Revoke terminal access?"
        message="The practice terminal will be unavailable until you allow access again. Existing sessions and notes are kept."
        confirmLabel="Revoke access"
      />
    </div>
  );
}
