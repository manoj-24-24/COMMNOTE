'use strict';

/* Simple dev runner: starts Vite, waits for it, then launches Electron. */
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

const url = 'http://127.0.0.1:5173';
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const vite = spawn(npmCmd, ['exec', '--', 'vite', '--host', '127.0.0.1', '--port', '5173'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

let electron = null;
let attempts = 0;

function waitForServer() {
  attempts += 1;
  const request = http.get(url, (response) => {
    response.resume();
    launch();
  });
  request.on('error', () => {
    if (attempts > 100) {
      console.error('Vite did not start in time.');
      vite.kill();
      process.exit(1);
    }
    setTimeout(waitForServer, 300);
  });
}

function launch() {
  const electronPath = require('electron');
  electron = spawn(electronPath, ['.'], {
    env: { ...process.env, VITE_DEV_SERVER_URL: url },
    stdio: 'inherit',
  });
  electron.on('exit', (code) => {
    vite.kill();
    process.exit(code || 0);
  });
}

vite.on('exit', (code) => {
  if (!electron) {
    console.error('Vite exited before Electron started:', code);
    process.exit(code || 1);
  }
});

waitForServer();
