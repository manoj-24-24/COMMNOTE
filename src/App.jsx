import React, { useEffect, useRef, useState } from 'react';
import { AppProvider, useApp } from './lib/store.jsx';
import { Icon, LogoMark } from './components/Icons.jsx';
import { IconButton, Toasts } from './components/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import TerminalPage from './pages/TerminalPage.jsx';
import MobilePage from './pages/MobilePage.jsx';
import SessionsPage from './pages/SessionsPage.jsx';
import NotesPage from './pages/NotesPage.jsx';
import CollectionsPage from './pages/CollectionsPage.jsx';
import ExportsPage from './pages/ExportsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import DownloadsPage from './pages/DownloadsPage.jsx';
import Welcome from './pages/Welcome.jsx';
import { ptyBus } from './lib/ptyBus.js';

const NAV = [
  { route: 'dashboard', label: 'Dashboard', icon: 'home' },
  { route: 'terminal', label: 'Practice Terminal', icon: 'terminal' },
  { route: 'mobile', label: 'Mobile Practice', icon: 'phone' },
  { route: 'sessions', label: 'Practice Sessions', icon: 'clock' },
  { route: 'notes', label: 'Saved Notes', icon: 'note' },
  { route: 'collections', label: 'Collections', icon: 'grid' },
  { route: 'exports', label: 'Export History', icon: 'download' },
  { route: 'settings', label: 'Settings', icon: 'settings' },
];

function TitleBar() {
  const { settings, toggleTheme, info } = useApp();
  const [maximized, setMaximized] = useState(false);
  // macOS keeps the real traffic lights, so the drawn buttons are Windows/Linux only.
  const isMac = info?.platform === 'darwin';

  useEffect(() => {
    if (!window.commandnotes) return undefined;
    window.commandnotes.window.state().then((state) => setMaximized(state.maximized)).catch(() => {});
    return window.commandnotes.window.onMaximized(setMaximized);
  }, []);

  return (
    <header className={`titlebar ${isMac ? 'titlebar-mac' : ''}`}>
      <div className="titlebar-brand">
        <LogoMark size={22} />
        <span>CommandNotes</span>
        {info?.isDev ? <em className="dev-tag">dev</em> : null}
      </div>
      <div className="titlebar-center">
        <span className="titlebar-hint">Practise real commands. Capture them automatically.</span>
      </div>
      <div className="titlebar-actions no-drag">
        <button
          type="button"
          className="theme-toggle"
          onClick={toggleTheme}
          title={settings?.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label="Toggle theme"
        >
          <Icon name={settings?.theme === 'dark' ? 'sun' : 'moon'} size={17} />
        </button>
        {isMac ? null : (
          <>
            <button type="button" className="window-btn" onClick={() => window.commandnotes.window.minimize()} aria-label="Minimize">
              <svg width="11" height="11" viewBox="0 0 11 11">
                <path d="M2 5.5h7" stroke="currentColor" strokeWidth="1.3" />
              </svg>
            </button>
            <button type="button" className="window-btn" onClick={() => window.commandnotes.window.maximize()} aria-label="Maximize">
              {maximized ? (
                <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.2">
                  <rect x="2.5" y="2.5" width="5" height="5" />
                  <path d="M4 2.5V1h6v6H8.5" />
                </svg>
              ) : (
                <svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" strokeWidth="1.2">
                  <rect x="2" y="2" width="7" height="7" />
                </svg>
              )}
            </button>
            <button type="button" className="window-btn window-close" onClick={() => window.commandnotes.window.close()} aria-label="Close">
              <Icon name="x" size={13} />
            </button>
          </>
        )}
      </div>
    </header>
  );
}

function Sidebar() {
  const { route, navigate, info } = useApp();
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <LogoMark size={44} />
        <div>
          <strong>CommandNotes</strong>
          <small>Practise • Learn • Save</small>
        </div>
      </div>

      <nav className="sidebar-nav">
        {NAV.map((item) => (
          <button
            type="button"
            key={item.route}
            className={`nav-item ${route === item.route ? 'active' : ''}`}
            onClick={() => navigate(item.route)}
          >
            <Icon name={item.icon} size={20} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-promo">
        <span className="promo-icon">
          <Icon name="rocket" size={22} />
        </span>
        <p>Turn your terminal practice into organized study notes!</p>
      </div>

      <div className="sidebar-foot">
        <button type="button" className="sidebar-download" onClick={() => navigate('downloads')}>
          <Icon name="download" size={15} />
          Get installers
        </button>
        <span>v{info?.version || '1.0.0'}</span>
      </div>
    </aside>
  );
}

function Splash() {
  return (
    <div className="splash">
      <LogoMark size={58} />
      <strong>CommandNotes</strong>
      <span>Loading your local workspace…</span>
    </div>
  );
}

function Root() {
  const { info, loading, route, toasts, dismissToast, pendingSessionId, setPendingSessionId } = useApp();
  const mainRef = useRef(null);

  useEffect(() => {
    ptyBus.wire();
  }, []);

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [route]);

  if (loading && !info) return <Splash />;
  if (info && !info.onboardingComplete) {
    return (
      <div className="app onboarding-app">
        <TitleBar />
        <Welcome />
        <Toasts toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  return (
    <div className="app">
      <TitleBar />
      <div className="app-body">
        <Sidebar />
        <main className="main-scroll" ref={mainRef}>
          {route === 'dashboard' ? <Dashboard /> : null}
          <div className={route === 'terminal' ? '' : 'page-hidden'}>
            <TerminalPage
              active={route === 'terminal'}
              pendingSessionId={pendingSessionId}
              clearPendingSession={() => setPendingSessionId(null)}
            />
          </div>
          {route === 'mobile' ? <MobilePage /> : null}
          {route === 'sessions' ? <SessionsPage /> : null}
          {route === 'notes' ? <NotesPage /> : null}
          {route === 'collections' ? <CollectionsPage /> : null}
          {route === 'exports' ? <ExportsPage /> : null}
          {route === 'settings' ? <SettingsPage /> : null}
          {route === 'downloads' ? <DownloadsPage /> : null}
        </main>
      </div>
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Root />
    </AppProvider>
  );
}
