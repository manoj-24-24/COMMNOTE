#!/usr/bin/env node
/**
 * Seeds CommandNotes with a few realistic practice sessions so the app looks
 * populated during a demo, screen recording or walkthrough.
 *
 * Usage:
 *   npm run demo:seed
 *   CN_DATA_DIR=/tmp/commandnotes-demo npm run demo:seed   (throwaway data folder)
 *
 * Existing sessions are never deleted; demo sessions are rewritten in place.
 */
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const storage = require('../electron/lib/storage');
const sessions = require('../electron/lib/sessions');

const dir = process.env.CN_DATA_DIR ? path.resolve(process.env.CN_DATA_DIR) : null;
if (dir) {
  storage.setAppDataDir(dir);
  const saved = storage.saveSettings({ storageDir: dir });
  if (saved.storageDir !== dir) throw new Error(`Could not point storage at ${dir}`);
}

const shell = (id, label, kind) => ({ id, label, kind });
const CMD = shell('cmd', 'Command Prompt', 'cmd');
const GIT = shell('bash', 'Git Bash', 'bash');

const now = Date.now();
const at = (minutesAgo) => new Date(now - minutesAgo * 60 * 1000).toISOString();

function command(index, text, output, minutesAgo, cwd) {
  return {
    id: `demo-${index}`,
    command: text,
    output: String(output).trimEnd(),
    exitCode: 0,
    startedAt: at(minutesAgo),
    cwd,
  };
}

const DEMO = [
  {
    id: 'demo-docker-session',
    name: 'Docker basics practice',
    topic: 'Docker Basics',
    shell: CMD,
    cwd: 'C:\\Users\\demo\\projects\\api',
    minutesAgo: 90,
    commands: [
      command(
        1,
        'docker --version',
        'Docker version 27.3.1, build ce12230',
        92,
        'C:\\Users\\demo\\projects\\api'
      ),
      command(
        2,
        'docker ps',
        [
          'CONTAINER ID   IMAGE          COMMAND                  CREATED         STATUS         PORTS                    NAMES',
          '7f3c9a1b2d44   nginx:latest   "/docker-entrypoint.…"   12 minutes ago  Up 12 minutes  0.0.0.0:8080->80/tcp     web',
          'b81d5e0f6a12   redis:7        "docker-entrypoint.s…"   12 minutes ago  Up 12 minutes  6379/tcp                 cache',
        ].join('\n'),
        90,
        'C:\\Users\\demo\\projects\\api'
      ),
      command(
        3,
        'docker images',
        [
          'REPOSITORY   TAG       IMAGE ID       CREATED         SIZE',
          'nginx        latest    9bea9f1c0d5e   2 weeks ago     187MB',
          'redis        7         4b3f2d1c8a77   3 weeks ago     117MB',
          'postgres     16        8a1c4f6e2b90   4 weeks ago     432MB',
        ].join('\n'),
        88,
        'C:\\Users\\demo\\projects\\api'
      ),
    ],
  },
  {
    id: 'demo-git-session',
    name: 'Git branching drill',
    topic: 'Git Commands',
    shell: GIT,
    cwd: '/c/Users/demo/projects/api',
    minutesAgo: 240,
    commands: [
      command(
        4,
        'git status',
        [
          'On branch feature/api-auth',
          'Your branch is up to date with \'origin/feature/api-auth\'.',
          '',
          'Changes not staged for commit:',
          '  (use "git add <file>..." to update what will be committed)',
          '        modified:   src/auth/session.js',
          '        modified:   src/routes/login.js',
          '',
          'no changes added to commit (use "git add" and/or "git commit -a")',
        ].join('\n'),
        245,
        '/c/Users/demo/projects/api'
      ),
      command(
        5,
        'git log --oneline -5',
        [
          'a41f9c2 feat(auth): add refresh token rotation',
          '7d2e0b8 test(auth): cover expired sessions',
          'c93b1f4 fix(routes): return 401 for missing token',
          '18a7d30 chore: bump express to 4.21',
          '55c1e69 docs: describe the login flow',
        ].join('\n'),
        242,
        '/c/Users/demo/projects/api'
      ),
      command(6, 'git branch', ['  feature/api-auth', '* main', '  release/1.4'].join('\n'), 240, '/c/Users/demo/projects/api'),
    ],
  },
  {
    id: 'demo-linux-session',
    name: 'Linux permissions lab',
    topic: 'Linux Basics',
    shell: GIT,
    cwd: '/home/demo/lab',
    minutesAgo: 420,
    commands: [
      command(
        7,
        'ls -l',
        [
          'total 24',
          '-rw-r--r-- 1 demo demo  412 Nov 26 09:12 deploy.sh',
          '-rwxr-xr-x 1 demo demo  980 Nov 26 09:10 healthcheck.sh',
          'drwxr-xr-x 4 demo demo 4096 Nov 26 09:05 logs',
        ].join('\n'),
        425,
        '/home/demo/lab'
      ),
      command(8, 'chmod +x deploy.sh', '', 423, '/home/demo/lab'),
      command(
        9,
        'ls -l deploy.sh',
        '-rwxr-xr-x 1 demo demo 412 Nov 26 09:12 deploy.sh',
        420,
        '/home/demo/lab'
      ),
    ],
  },
];

let created = 0;
for (const demo of DEMO) {
  const existing = sessions.getSession(demo.id);
  const session = existing || { id: demo.id, transcript: [] };
  session.name = demo.name;
  session.topic = demo.topic;
  session.shell = demo.shell;
  session.os = process.platform;
  session.cwd = demo.cwd;
  session.createdAt = at(demo.minutesAgo + 10);
  session.startedAt = at(demo.minutesAgo + 10);
  session.updatedAt = at(demo.minutesAgo);
  session.status = 'finished';
  session.recording = 'stopped';
  session.endedAt = at(demo.minutesAgo);
  session.transcript = [];
  session.commands = demo.commands;
  session.notes = [];
  sessions.refreshNotes(session);
  sessions.saveSession(session);
  created += 1;
}

console.log(`Seeded ${created} demo sessions into ${storage.dataDir()}`);
console.log('Launch the app with: npm run demo');
