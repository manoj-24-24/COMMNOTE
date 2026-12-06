import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const AppContext = createContext(null);
let toastSeed = 0;

export function AppProvider({ children }) {
  const [info, setInfo] = useState(null);
  const [settings, setSettings] = useState(null);
  const [shells, setShells] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [collections, setCollections] = useState([]);
  const [notes, setNotes] = useState([]);
  const [exportsList, setExportsList] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [route, setRoute] = useState('dashboard');
  const [pendingSessionId, setPendingSessionId] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const pushToast = useCallback((message, type = 'success') => {
    const id = ++toastSeed;
    setToasts((current) => [...current, { id, message, type }]);
    setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const refresh = useCallback(
    async ({ quiet = false } = {}) => {
      if (!quiet) setLoading(true);
      try {
        const [infoData, settingsData, shellData, sessionData, collectionData, noteData, exportData, dashboardData] = await Promise.all([
          api.app.info(),
          api.settings.get(),
          api.shells.list().catch(() => []),
          api.sessions.list(),
          api.collections.list(),
          api.notes.list(),
          api.exports.list(),
          api.dashboard.data(),
        ]);
        setInfo(infoData);
        setSettings(settingsData);
        setShells(shellData);
        setSessions(sessionData);
        setCollections(collectionData);
        setNotes(noteData);
        setExportsList(exportData);
        setDashboard(dashboardData);
      } catch (error) {
        pushToast(error.message || 'Could not load CommandNotes data', 'error');
      } finally {
        setLoading(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!settings?.theme) return;
    document.documentElement.dataset.theme = settings.theme;
  }, [settings?.theme]);

  const updateSettings = useCallback(
    async (patch) => {
      try {
        const next = await api.settings.update(patch);
        setSettings(next);
        if (patch.theme) await api.app.setTheme(patch.theme);
        return next;
      } catch (error) {
        pushToast(error.message || 'Could not save settings', 'error');
        throw error;
      }
    },
    [pushToast]
  );

  const toggleTheme = useCallback(async () => {
    const next = settings?.theme === 'dark' ? 'light' : 'dark';
    await updateSettings({ theme: next });
  }, [settings?.theme, updateSettings]);

  const navigate = useCallback((nextRoute, options = {}) => {
    setRoute(nextRoute);
    if (options.sessionId) setPendingSessionId(options.sessionId);
  }, []);

  const completeOnboarding = useCallback(
    async ({ allow, shellId }) => {
      try {
        await api.app.finishOnboarding(shellId || settings?.defaultShellId || '');
        if (!allow) await api.app.consent(false);
        await refresh({ quiet: true });
      } catch (error) {
        pushToast(error.message || 'Could not save your choice', 'error');
      }
    },
    [refresh, settings?.defaultShellId, pushToast]
  );

  const grantConsent = useCallback(async () => {
    try {
      const next = await api.app.consent(true);
      setSettings(next);
      const infoData = await api.app.info();
      setInfo(infoData);
      pushToast('Terminal access granted');
      await refresh({ quiet: true });
    } catch (error) {
      pushToast(error.message || 'Could not grant terminal access', 'error');
    }
  }, [refresh, pushToast]);

  const declineConsent = useCallback(async () => {
    try {
      const next = await api.app.consent(false);
      setSettings(next);
      const infoData = await api.app.info();
      setInfo(infoData);
      pushToast('Terminal access was not granted. You can change this in Settings.', 'info');
    } catch (error) {
      pushToast(error.message || 'Could not save your choice', 'error');
    }
  }, [pushToast]);

  const run = useCallback(
    async (action, successMessage) => {
      setBusy(true);
      try {
        const result = await action();
        if (successMessage) pushToast(successMessage);
        await refresh({ quiet: true });
        return result;
      } catch (error) {
        pushToast(error.message || 'Something went wrong', 'error');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [refresh, pushToast]
  );

  const value = useMemo(
    () => ({
      info,
      settings,
      shells,
      sessions,
      collections,
      notes,
      exports: exportsList,
      dashboard,
      route,
      loading,
      busy,
      toasts,
      pendingSessionId,
      setPendingSessionId,
      refresh,
      updateSettings,
      toggleTheme,
      navigate,
      completeOnboarding,
      grantConsent,
      declineConsent,
      pushToast,
      dismissToast,
      run,
      setBusy,
    }),
    [
      info,
      settings,
      shells,
      sessions,
      collections,
      notes,
      exportsList,
      dashboard,
      route,
      loading,
      busy,
      toasts,
      pendingSessionId,
      refresh,
      updateSettings,
      toggleTheme,
      navigate,
      completeOnboarding,
      grantConsent,
      declineConsent,
      pushToast,
      dismissToast,
      run,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside AppProvider');
  return context;
}
