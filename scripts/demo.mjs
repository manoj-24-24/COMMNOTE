#!/usr/bin/env node
/**
 * One command to prepare and launch a demo of CommandNotes.
 *
 *   npm run demo            install if needed, start Vite + Electron
 *   npm run demo -- --seed  also load the demo sessions/notes first
 *
 * Everything runs locally on this computer; nothing is uploaded.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const seed = process.argv.includes('--seed');

function run(args) {
  const result = spawnSync(npm, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!existsSync(path.join(root, 'node_modules', 'electron'))) {
  console.log('Installing dependencies (first run only)…');
  run(['install']);
}

if (seed) {
  console.log('Loading demo sessions and notes…');
  run(['run', 'demo:seed']);
}

console.log('Starting CommandNotes (Vite dev server + Electron window)…');
run(['run', 'dev']);
