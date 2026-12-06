'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * The renderer never receives Node.js or raw ipcRenderer access. Every call is a
 * named, narrow operation; the main process validates all arguments again.
 */

const listeners = new Map();

function on(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  listeners.set(callback, { channel, handler });
  return () => {
    ipcRenderer.removeListener(channel, handler);
    listeners.delete(callback);
  };
}

const allowedEvents = new Set([
  'pty:data',
  'pty:exit',
  'pty:created',
  'pty:closed',
  'pty:cwd',
  'capture:command',
  'capture:update',
  'session:updated',
  'export:completed',
  'window:maximized',
]);

contextBridge.exposeInMainWorld('commandnotes', {
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    consent: (allow) => ipcRenderer.invoke('app:consent', { allow: Boolean(allow) }),
    finishOnboarding: (shellId) => ipcRenderer.invoke('app:finish-onboarding', { shellId }),
    setTheme: (theme) => ipcRenderer.invoke('app:set-theme', { theme }),
    openStorageFile: (relative) => ipcRenderer.invoke('app:open-storage-file', { relative }),
  },
  shells: {
    list: () => ipcRenderer.invoke('shells:list'),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    chooseDirectory: (kind) => ipcRenderer.invoke('settings:choose-directory', { kind }),
    chooseStorage: (migrate) => ipcRenderer.invoke('settings:choose-storage', { migrate: Boolean(migrate) }),
    revealStorage: () => ipcRenderer.invoke('settings:reveal-storage'),
  },
  storage: {
    info: () => ipcRenderer.invoke('storage:info'),
  },
  pty: {
    list: () => ipcRenderer.invoke('pty:list'),
    create: (options) => ipcRenderer.invoke('pty:create', options || {}),
    write: (id, data) => ipcRenderer.invoke('pty:write', { id, data }),
    history: (id) => ipcRenderer.invoke('pty:history', { id }),
    resize: (id, cols, rows) => ipcRenderer.invoke('pty:resize', { id, cols, rows }),
    submitLine: (id, line) => ipcRenderer.invoke('pty:line', { id, line }),
    kill: (id) => ipcRenderer.invoke('pty:kill', { id }),
    attachSession: (id, sessionId) => ipcRenderer.invoke('pty:attach-session', { id, sessionId }),
  },
  sessions: {
    list: () => ipcRenderer.invoke('sessions:list'),
    get: (id) => ipcRenderer.invoke('sessions:get', { id }),
    create: (payload) => ipcRenderer.invoke('sessions:create', payload || {}),
    update: (id, patch) => ipcRenderer.invoke('sessions:update', { id, patch }),
    remove: (id) => ipcRenderer.invoke('sessions:delete', { id }),
    search: (query) => ipcRenderer.invoke('sessions:search', { query }),
    finish: (id) => ipcRenderer.invoke('sessions:finish', { id }),
    save: (id) => ipcRenderer.invoke('sessions:save', { id }),
    newNote: (payload) => ipcRenderer.invoke('sessions:new-note', payload || {}),
  },
  recording: {
    set: (sessionId, mode) => ipcRenderer.invoke('recording:set', { sessionId, mode }),
  },
  notes: {
    list: () => ipcRenderer.invoke('notes:list'),
    update: (sessionId, noteId, patch) => ipcRenderer.invoke('notes:update', { sessionId, noteId, patch }),
    remove: (sessionId, noteId) => ipcRenderer.invoke('notes:delete', { sessionId, noteId }),
    regenerate: (sessionId) => ipcRenderer.invoke('notes:regenerate', { sessionId }),
  },
  collections: {
    list: () => ipcRenderer.invoke('collections:list'),
    create: (payload) => ipcRenderer.invoke('collections:create', payload || {}),
    rename: (id, name) => ipcRenderer.invoke('collections:rename', { id, name }),
    remove: (id) => ipcRenderer.invoke('collections:delete', { id }),
  },
  exports: {
    list: () => ipcRenderer.invoke('exports:list'),
    clear: () => ipcRenderer.invoke('exports:clear'),
    choosePath: (payload) => ipcRenderer.invoke('exports:choose-path', payload || {}),
    preview: (payload) => ipcRenderer.invoke('exports:preview', payload || {}),
    previewHtml: (payload) => ipcRenderer.invoke('exports:preview-html', payload || {}),
    run: (payload) => ipcRenderer.invoke('exports:run', payload || {}),
    openFile: (file) => ipcRenderer.invoke('exports:open-file', { file }),
    showFile: (file) => ipcRenderer.invoke('exports:show-file', { file }),
  },
  backup: {
    list: () => ipcRenderer.invoke('backup:list'),
    create: () => ipcRenderer.invoke('backup:create'),
    export: () => ipcRenderer.invoke('backup:export'),
    import: () => ipcRenderer.invoke('backup:import'),
    restoreSnapshot: (name) => ipcRenderer.invoke('backup:restore-snapshot', { name }),
  },
  downloads: {
    info: () => ipcRenderer.invoke('downloads:info'),
    reveal: () => ipcRenderer.invoke('downloads:reveal'),
  },
  dashboard: {
    data: () => ipcRenderer.invoke('dashboard:data'),
  },
  clipboard: {
    read: () => ipcRenderer.invoke('clipboard:read'),
    write: (text) => ipcRenderer.invoke('clipboard:write', { text }),
  },
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    state: () => ipcRenderer.invoke('window:state'),
    onMaximized: (callback) => (allowedEvents.has('window:maximized') ? on('window:maximized', callback) : () => {}),
  },
  events: {
    onPtyData: (callback) => on('pty:data', callback),
    onPtyExit: (callback) => on('pty:exit', callback),
    onPtyCreated: (callback) => on('pty:created', callback),
    onPtyClosed: (callback) => on('pty:closed', callback),
    onPtyCwd: (callback) => on('pty:cwd', callback),
    onCommandCaptured: (callback) => on('capture:command', callback),
    onCommandUpdated: (callback) => on('capture:update', callback),
    onSessionUpdated: (callback) => on('session:updated', callback),
    onExportCompleted: (callback) => on('export:completed', callback),
  },
});
