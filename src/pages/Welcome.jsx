import React, { useEffect, useState } from 'react';
import { useApp } from '../lib/store.jsx';
import { Icon, LogoMark } from '../components/Icons.jsx';
import { Button } from '../components/ui.jsx';
import { platformLabel } from '../lib/api.js';

export default function Welcome() {
  const { info, shells, settings, completeOnboarding } = useApp();
  const [selectedShell, setSelectedShell] = useState(settings?.defaultShellId || '');
  const [step, setStep] = useState('welcome');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedShell && shells.length) setSelectedShell(shells[0].id);
  }, [shells, selectedShell]);

  const finish = async (allow) => {
    setSaving(true);
    await completeOnboarding({ allow, shellId: selectedShell });
    setSaving(false);
  };

  const osLabel = platformLabel(info?.platform);

  return (
    <div className="welcome">
      <div className="welcome-hero">
        <div className="welcome-brand">
          <LogoMark size={52} />
          <div>
            <h1>CommandNotes</h1>
            <p>Practise. Learn. Save.</p>
          </div>
        </div>
        <h2>Your real terminal, turned into study notes.</h2>
        <p className="welcome-lead">
          Run real commands in your own operating-system shell. CommandNotes captures what you practise, writes study notes and exports
          them as polished PDFs — all on your computer, offline.
        </p>

        <div className="welcome-mock" aria-hidden="true">
          <div className="mock-bar">
            <span className="dot red" />
            <span className="dot amber" />
            <span className="dot green" />
            <span className="mock-title">CommandNotes Terminal</span>
          </div>
          <div className="mock-body">
            <p>
              <span className="mock-prompt">PS C:\Users\Developer&gt;</span> <span className="mock-cmd">docker ps</span>
            </p>
            <p className="mock-out">CONTAINER ID&nbsp;&nbsp; IMAGE&nbsp;&nbsp; STATUS&nbsp;&nbsp; NAMES</p>
            <p className="mock-out">a1b2c3d4e5f6&nbsp;&nbsp; nginx&nbsp;&nbsp; Up 2 hours&nbsp;&nbsp; my-nginx</p>
            <p>
              <span className="mock-prompt">PS C:\Users\Developer&gt;</span> <span className="mock-cmd">git status</span>
            </p>
            <p className="mock-out">On branch main — nothing to commit, working tree clean</p>
            <p className="mock-cursor">▍</p>
          </div>
          <div className="mock-note">
            <Icon name="sparkle" size={16} />
            Session captured · notes generated automatically
          </div>
        </div>

        <div className="welcome-points">
          <div>
            <Icon name="shield" size={18} />
            <span>Runs with your own user permissions</span>
          </div>
          <div>
            <Icon name="database" size={18} />
            <span>JSON + Markdown files only — no database, no cloud</span>
          </div>
          <div>
            <Icon name="pdf" size={18} />
            <span>Professional PDF exports with captured output</span>
          </div>
        </div>
      </div>

      <div className="welcome-panel">
        {step === 'welcome' ? (
          <div className="welcome-card">
            <div className="welcome-chip">
              <Icon name="monitor" size={16} />
              {osLabel} detected automatically
            </div>
            <h2>Welcome to CommandNotes</h2>
            <p>
              Before you start, choose the shell you want to practise in. CommandNotes will open the real shell on your computer — nothing
              is simulated.
            </p>

            <div className="shell-picker">
              <span className="field-label">Available on this {osLabel} computer</span>
              {shells.length === 0 ? (
                <p className="field-hint">No compatible shells were detected. You can continue and choose a shell later in Settings.</p>
              ) : (
                shells.map((shell) => (
                  <button
                    type="button"
                    key={shell.id}
                    className={`shell-option ${selectedShell === shell.id ? 'selected' : ''}`}
                    onClick={() => setSelectedShell(shell.id)}
                  >
                    <span className="shell-icon">
                      <Icon name={shell.id.includes('cmd') || shell.id === 'powershell' ? 'windows' : shell.id === 'zsh' ? 'apple' : 'terminal'} size={19} />
                    </span>
                    <span className="shell-copy">
                      <strong>{shell.label}</strong>
                      <small>{shell.path}</small>
                    </span>
                    {selectedShell === shell.id ? <span className="radio-dot active" /> : <span className="radio-dot" />}
                  </button>
                ))
              )}
            </div>

            <div className="welcome-note">
              <Icon name="info" size={15} />
              Commands run with the current operating-system user's permissions. CommandNotes never requests administrator or root access on
              its own.
            </div>

            <Button size="lg" icon="terminal" className="welcome-primary" onClick={() => setStep('consent')} disabled={saving}>
              Continue
            </Button>
            <button type="button" className="link-button" onClick={() => finish(false)} disabled={saving}>
              Not Now — explore without a terminal
            </button>
          </div>
        ) : (
          <div className="welcome-card consent-card">
            <span className="consent-icon">
              <Icon name="shield" size={34} />
            </span>
            <h2>Allow Terminal Access</h2>
            <p className="consent-question">
              “CommandNotes wants to open and interact with your system terminal so that you can practise commands and save your learning
              sessions.”
            </p>
            <ul className="consent-list">
              <li>
                <Icon name="check" size={15} /> Opens your real {shells.find((shell) => shell.id === selectedShell)?.label || 'system'} shell inside
                CommandNotes.
              </li>
              <li>
                <Icon name="check" size={15} /> Captures only the terminal inside CommandNotes — never other terminal windows.
              </li>
              <li>
                <Icon name="check" size={15} /> Commands run with your current user permissions. No automatic administrator or root access.
              </li>
              <li>
                <Icon name="check" size={15} /> Password prompts and detected secrets are redacted from saved notes.
              </li>
            </ul>
            <div className="welcome-note warn">
              <Icon name="info" size={15} />
              Review commands before saving. Shell history can contain credentials or API keys.
            </div>
            <Button size="lg" icon="shield" className="welcome-primary" onClick={() => finish(true)} disabled={saving}>
              {saving ? 'Granting access…' : 'Allow Terminal Access'}
            </Button>
            <div className="consent-actions">
              <Button variant="ghost" onClick={() => setStep('welcome')} disabled={saving}>
                Back
              </Button>
              <Button variant="ghost" onClick={() => finish(false)} disabled={saving}>
                Not Now
              </Button>
            </div>
            <p className="consent-foot">You can change this at any time in Settings → Privacy & permissions.</p>
          </div>
        )}
      </div>
    </div>
  );
}
