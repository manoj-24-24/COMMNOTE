import React, { useEffect, useState } from 'react';
import { api, formatBytes, platformLabel } from '../lib/api.js';
import { useApp } from '../lib/store.jsx';
import { Icon } from '../components/Icons.jsx';
import { Button, Card, Pill } from '../components/ui.jsx';

const OS_CARDS = [
  {
    id: 'win32',
    name: 'Windows',
    icon: 'windows',
    installers: 'EXE installer · NSIS',
    detail: 'Bundled node-pty native module, PowerShell and Command Prompt support.',
    build: 'npm run dist:win',
    file: 'CommandNotes-1.0.0-Setup-x64.exe',
  },
  {
    id: 'darwin',
    name: 'macOS',
    icon: 'apple',
    installers: 'DMG installer',
    detail: 'Zsh and Bash support. Sign and notarize the DMG with your Apple Developer ID.',
    build: 'npm run dist:mac',
    file: 'CommandNotes-1.0.0-arm64.dmg',
  },
  {
    id: 'linux',
    name: 'Linux',
    icon: 'linux',
    installers: 'AppImage + DEB',
    detail: 'Bash, Zsh and other POSIX shells. Build on the target architecture for native node-pty.',
    build: 'npm run dist:linux',
    file: 'CommandNotes-1.0.0-x86_64.AppImage',
  },
];

export default function DownloadsPage() {
  const { info, pushToast } = useApp();
  const [downloads, setDownloads] = useState(null);

  useEffect(() => {
    api.downloads
      .info()
      .then(setDownloads)
      .catch(() => setDownloads(null));
  }, []);

  const detected = downloads?.platform || info?.platform;
  const current = OS_CARDS.find((card) => card.id === detected);

  const copyCommand = async (command) => {
    await api.clipboard.write(command);
    pushToast(`Copied “${command}” to the clipboard`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Download CommandNotes</h1>
          <p>Installers for every desktop platform. Each package contains its own runtime and native terminal dependencies.</p>
        </div>
        <div className="page-head-side">
          <Pill tone="info" icon="monitor">
            {platformLabel(detected)} detected automatically
          </Pill>
        </div>
      </div>

      <div className="download-hero">
        <div className="download-hero-copy">
          <span className="download-badge">
            <Icon name="sparkle" size={14} /> Version {downloads?.version || info?.version || '1.0.0'}
          </span>
          <h2>Your terminal practice, on your computer.</h2>
          <p>
            CommandNotes is a real desktop application built with Electron, React, xterm.js and node-pty. It works offline, stores everything
            in local JSON and Markdown files, and never uploads your commands or notes.
          </p>
          <div className="download-points">
            <span>
              <Icon name="check" size={15} /> Real system shell
            </span>
            <span>
              <Icon name="check" size={15} /> Automatic command capture
            </span>
            <span>
              <Icon name="check" size={15} /> PDF, Markdown, TXT and JSON export
            </span>
            <span>
              <Icon name="check" size={15} /> Local backups
            </span>
          </div>
          {current ? (
            <div className="detected-banner">
              <Icon name="monitor" size={16} />
              You are running CommandNotes on {current.name}. The {current.name} package matches this computer.
            </div>
          ) : null}
        </div>
        <div className="download-hero-visual" aria-hidden="true">
          <div className="download-terminal">
            <div className="dt-bar">
              <span className="dot red" />
              <span className="dot amber" />
              <span className="dot green" />
            </div>
            <div className="dt-body">
              <p>
                <span className="dt-prompt">›</span> <span className="dt-cmd">docker ps</span>
              </p>
              <p className="dt-out">nginx · Up 2 hours</p>
              <p>
                <span className="dt-prompt">›</span> <span className="dt-cmd">git status</span>
              </p>
              <p className="dt-out">working tree clean</p>
              <p className="dt-cursor">▍</p>
            </div>
          </div>
          <div className="download-note-card">
            <Icon name="note" size={16} />
            Notes generated offline
          </div>
        </div>
      </div>

      <div className="download-grid">
        {OS_CARDS.map((card) => {
          const isCurrent = card.id === detected;
          const artifacts = (downloads?.artifacts || []).filter((artifact) => {
            if (card.id === 'win32') return /\.exe$/i.test(artifact.name);
            if (card.id === 'darwin') return /\.dmg$/i.test(artifact.name);
            return /\.(AppImage|deb)$/i.test(artifact.name);
          });
          return (
            <Card key={card.id} className={`download-card ${isCurrent ? 'current' : ''}`}>
              <div className="download-card-head">
                <span className={`os-icon ${card.id}`}>
                  <Icon name={card.icon} size={26} />
                </span>
                {isCurrent ? <Pill tone="success" icon="check">Your OS</Pill> : null}
              </div>
              <h3>{card.name}</h3>
              <span className="download-installers">{card.installers}</span>
              <p>{card.detail}</p>

              {artifacts.length ? (
                <div className="artifact-list">
                  {artifacts.map((artifact) => (
                    <button key={artifact.name} type="button" className="artifact-row" onClick={() => api.downloads.reveal()}>
                      <Icon name="download" size={15} />
                      <span>
                        <strong>{artifact.name}</strong>
                        <small>{formatBytes(artifact.bytes)}</small>
                      </span>
                      <Icon name="folder" size={14} />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="artifact-empty">
                  <span className="artifact-name">{card.file}</span>
                  <small>Not built yet on this machine</small>
                </div>
              )}

              <div className="download-cmd">
                <code>{card.build}</code>
                <button type="button" onClick={() => copyCommand(card.build)} aria-label="Copy build command">
                  <Icon name="code" size={14} />
                </button>
              </div>
              <p className="download-footnote">
                {card.id === 'darwin'
                  ? 'Packaging requires macOS. Signing and notarization need an Apple Developer ID.'
                  : card.id === 'linux'
                    ? 'Build on Linux for glibc compatibility. node-pty is compiled for the target platform.'
                    : 'Produces an NSIS installer that includes the native terminal dependencies.'}
              </p>
            </Card>
          );
        })}
      </div>

      <Card className="download-steps">
        <h2>How packaging works</h2>
        <div className="steps-row">
          <div className="step">
            <span>1</span>
            <div>
              <strong>Install dependencies</strong>
              <p>
                <code>npm install</code> downloads Electron and the node-pty prebuilt terminal binaries.
              </p>
            </div>
          </div>
          <div className="step">
            <span>2</span>
            <div>
              <strong>Build the interface</strong>
              <p>
                <code>npm run build</code> compiles the React dashboard into <code>dist/</code>.
              </p>
            </div>
          </div>
          <div className="step">
            <span>3</span>
            <div>
              <strong>Package for each OS</strong>
              <p>
                <code>npm run dist:win</code>, <code>dist:mac</code> or <code>dist:linux</code> writes installers into <code>release/</code>.
              </p>
            </div>
          </div>
        </div>
        <div className="inline-actions">
          <Button variant="secondary" icon="folder" onClick={() => api.downloads.reveal()}>
            Reveal release folder
          </Button>
        </div>
      </Card>
    </div>
  );
}
