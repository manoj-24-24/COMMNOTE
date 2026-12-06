'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

/*
 * Shell integration hooks are written as line arrays so that backslash escapes
 * survive into the generated scripts exactly once. Scripts are generated inside
 * CommandNotes' own storage folder and only source the user's config — they are
 * never written into the user's dotfiles.
 */
const INTEGRATION_BASH = [
  '# CommandNotes bash integration (generated, session only)',
  'if [ -f "$HOME/.bashrc" ]; then . "$HOME/.bashrc"; fi',
  "__cn_osc() { printf '\\033]%s\\007' \"$1\"; }",
  "__cn_mark() { printf '\\033]133;%s\\007' \"$1\"; }",
  '__cn_status=0',
  '__cn_armed=0',
  '__cn_prompt_command() {',
  // ConPTY batches painted text into frames but forwards OSC sequences as soon
  // as they are written, so the exit marker can overtake the command's last
  // output line. A short pause lets that frame flush first.
  '  sleep 0.02 2>/dev/null',
  '  __cn_mark "D;$__cn_status"',
  '  __cn_osc "7;file://${HOSTNAME:-localhost}$PWD"',
  '  __cn_mark "A"',
  '  __cn_mark "B"',
  '  __cn_armed=1',
  '}',
  // PS0 only exists in bash 4.4+, and macOS still ships bash 3.2. A DEBUG trap
  // armed by the prompt works on every interactive bash, so the pre-exec marker
  // is emitted for both.
  '__cn_debug() {',
  '  if [ "$__cn_armed" = "1" ]; then',
  '    __cn_armed=0',
  '    __cn_mark "C"',
  '  fi',
  '}',
  "trap '__cn_debug' DEBUG",
  '__cn_prev_prompt_command="${PROMPT_COMMAND:-}"',
  'if [ -n "$__cn_prev_prompt_command" ]; then',
  '  PROMPT_COMMAND="__cn_status=\\$?; $__cn_prev_prompt_command; __cn_prompt_command"',
  'else',
  '  PROMPT_COMMAND="__cn_status=\\$?; __cn_prompt_command"',
  'fi',
  '',
].join('\n');

const INTEGRATION_ZSH = [
  '# CommandNotes zsh integration (generated, session only)',
  'if [ -f "$HOME/.zshrc" ]; then source "$HOME/.zshrc"; fi',
  "__cn_osc() { printf '\\033]%s\\007' \"$1\"; }",
  "__cn_mark() { printf '\\033]133;%s\\007' \"$1\"; }",
  '__cn_precmd() {',
  '  local __cn_status=$?',
  '  __cn_mark "D;$__cn_status"',
  '  __cn_osc "7;file://${HOST:-localhost}$PWD"',
  '  __cn_mark "A"',
  '  __cn_mark "B"',
  '  return $__cn_status',
  '}',
  '__cn_preexec() { __cn_mark "C"; }',
  'autoload -Uz add-zsh-hook',
  'add-zsh-hook precmd __cn_precmd',
  'add-zsh-hook preexec __cn_preexec',
  '',
].join('\n');

const ZSH_ENV = [
  '# CommandNotes zsh environment bridge (generated, session only)',
  'if [ -f "$HOME/.zshenv" ]; then source "$HOME/.zshenv"; fi',
  '',
].join('\n');

const ZSH_PROFILE = [
  '# CommandNotes zsh profile bridge (generated, session only)',
  'if [ -f "$HOME/.zprofile" ]; then source "$HOME/.zprofile"; fi',
  '',
].join('\n');

const INTEGRATION_POWERSHELL = [
  '# CommandNotes PowerShell integration (generated, session only)',
  '$global:__cn_escape = [char]27',
  '$global:__cn_bel = [char]7',
  '$global:__cn_lastHistoryId = -1',
  'function global:prompt {',
  '  $cnOk = $?',
  '  $cnText = "PS $($PWD.Path)> "',
  "  $cnHost = if ($env:COMPUTERNAME) { $env:COMPUTERNAME } else { 'localhost' }",
  "  $cnPath = ($PWD.Path -replace '\\\\', '/')",
  "  if ($cnPath -match '^[A-Za-z]:') { $cnPath = '/' + $cnPath }",
  "  $cnCmd = ''",
  '  try {',
  '    $cnHistory = Get-History -Count 1 -ErrorAction SilentlyContinue',
  '    if ($cnHistory -and $cnHistory.Id -ne $global:__cn_lastHistoryId) {',
  '      $global:__cn_lastHistoryId = $cnHistory.Id',
  '      $cnCmd = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$cnHistory.CommandLine))',
  '    }',
  "  } catch { $cnCmd = '' }",
  '  $cnLast = 0',
  '  try {',
  '    if (-not $cnOk) {',
  '      $cnLast = 1',
  '      $cnNative = $false',
  '      try {',
  '        if ($cnHistory) {',
  "          $cnFirst = ([string]$cnHistory.CommandLine).Trim().Split(' ')[0]",
  '          if ($cnFirst) {',
  '            $cnInfo = Get-Command $cnFirst -ErrorAction SilentlyContinue',
  "            if ($cnInfo -and $cnInfo.CommandType -eq 'Application') { $cnNative = $true }",
  '          }',
  '        }',
  '      } catch { $cnNative = $false }',
  "      if ($cnNative -and $global:LASTEXITCODE -is [int] -and $global:LASTEXITCODE -ne 0) {",
  '        $cnLast = [int]$global:LASTEXITCODE',
  '      }',
  '    }',
  '  } catch { $cnLast = 0 }',
  '  $cnOsc = "$($global:__cn_escape)]"',
  '  $cnBel = $global:__cn_bel',
  "  $cnE = ''",
  '  if ($cnCmd) { $cnE = "$($cnOsc)133;E;$cnCmd$cnBel" }',
  '  return "$cnE$($cnOsc)133;D;$cnLast$cnBel$($cnOsc)7;file://$cnHost$cnPath$cnBel$($cnOsc)133;A$cnBel$cnText$($cnOsc)133;B$cnBel"',
  '}',
  '',
].join('\n');

function candidateShells() {
  const platform = process.platform;
  const win = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  if (platform === 'win32') {
    return [
      {
        key: 'powershell',
        label: 'Windows PowerShell',
        path: path.join(win, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
        args: [],
        integration: 'powershell',
      },
      { key: 'cmd', label: 'Command Prompt', path: process.env.ComSpec || path.join(win, 'System32', 'cmd.exe'), args: [], integration: null },
      { key: 'pwsh', label: 'PowerShell 7+', path: 'pwsh.exe', args: [], integration: 'powershell', optional: true },
      { key: 'gitbash', label: 'Git Bash', path: 'C:\\Program Files\\Git\\bin\\bash.exe', args: ['-i'], integration: 'bash', optional: true },
      { key: 'wsl', label: 'WSL (bash)', path: path.join(win, 'System32', 'wsl.exe'), args: [], integration: null, optional: true },
    ];
  }
  if (platform === 'darwin') {
    return [
      { key: 'zsh', label: 'Zsh', path: '/bin/zsh', args: ['-i'], integration: 'zsh' },
      { key: 'bash', label: 'Bash', path: '/bin/bash', args: ['-i'], integration: 'bash' },
      { key: 'fish', label: 'Fish', path: '/opt/homebrew/bin/fish', args: ['-i'], integration: null, optional: true },
      { key: 'fish', label: 'Fish', path: '/usr/local/bin/fish', args: ['-i'], integration: null, optional: true },
      { key: 'sh', label: 'POSIX sh', path: '/bin/sh', args: ['-i'], integration: null, optional: true },
    ];
  }
  return [
    { key: 'bash', label: 'Bash', path: '/bin/bash', args: ['-i'], integration: 'bash' },
    { key: 'bash', label: 'Bash', path: '/usr/bin/bash', args: ['-i'], integration: 'bash', optional: true },
    { key: 'zsh', label: 'Zsh', path: '/usr/bin/zsh', args: ['-i'], integration: 'zsh', optional: true },
    { key: 'zsh', label: 'Zsh', path: '/bin/zsh', args: ['-i'], integration: 'zsh', optional: true },
    { key: 'fish', label: 'Fish', path: '/usr/bin/fish', args: ['-i'], integration: null, optional: true },
    { key: 'sh', label: 'POSIX sh', path: '/bin/sh', args: ['-i'], integration: null, optional: true },
  ];
}

function resolveShellPath(spec) {
  if (!spec.path) return null;
  if (path.isAbsolute(spec.path)) {
    try {
      return fs.existsSync(spec.path) ? spec.path : null;
    } catch {
      return null;
    }
  }
  const dirs = (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean);
  for (const dir of dirs) {
    const full = path.join(dir, spec.path);
    try {
      if (fs.existsSync(full)) return full;
    } catch {
      /* ignore */
    }
  }
  return null;
}

function userDefaultShell() {
  try {
    const info = os.userInfo();
    return process.platform === 'win32' ? null : info.shell || null;
  } catch {
    return null;
  }
}

function detectShells() {
  const seen = new Set();
  const found = [];
  for (const spec of candidateShells()) {
    const resolved = resolveShellPath(spec);
    if (!resolved) continue;
    // Candidate entries can share a key (Bash in /bin and /usr/bin); only the
    // first existing one is kept.
    if (seen.has(spec.key)) continue;
    seen.add(spec.key);
    found.push({
      id: spec.key,
      label: spec.label,
      path: resolved,
      args: spec.args,
      integration: spec.integration,
      platform: process.platform,
    });
  }

  const preferred = userDefaultShell();
  if (preferred) {
    const index = found.findIndex((shell) => shell.path === preferred || path.basename(shell.path) === path.basename(preferred));
    if (index > 0) found.unshift(found.splice(index, 1)[0]);
  }
  return found;
}

function integrationDir(storageRoot) {
  const dir = path.join(storageRoot, 'shell-integration');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/*
 * Apps launched from Finder, Spotlight or a Linux desktop start with a minimal
 * PATH, so the user's tools are often missing. The shell's own login files add
 * their PATH next, but keep the usual install locations available too.
 */
function augmentPath(env) {
  if (process.platform === 'win32') return env;
  const home = os.homedir();
  const extras = [
    path.join(home, '.local', 'bin'),
    path.join(home, 'bin'),
    '/opt/homebrew/bin',
    '/opt/homebrew/sbin',
    '/usr/local/bin',
    '/usr/local/sbin',
    '/opt/local/bin',
    '/opt/local/sbin',
    '/snap/bin',
    '/usr/bin',
    '/bin',
    '/usr/sbin',
    '/sbin',
  ];
  const merged = [];
  const seen = new Set();
  for (const dir of `${env.PATH || ''}`.split(path.delimiter).concat(extras)) {
    if (!dir || seen.has(dir)) continue;
    seen.add(dir);
    merged.push(dir);
  }
  env.PATH = merged.join(path.delimiter);
  if (!env.LANG) env.LANG = process.platform === 'darwin' ? 'en_US.UTF-8' : 'C.UTF-8';
  return env;
}

function buildLaunchPlan(shell, storageRoot) {
  const env = augmentPath({ ...process.env });
  env.TERM = 'xterm-256color';
  env.COLORTERM = 'truecolor';
  env.CN_SESSION = '1';
  let args = [...shell.args];
  let integrationMode = shell.integration;

  if (shell.platform === 'win32') {
    if (shell.id === 'powershell' || shell.id === 'pwsh') {
      const dir = integrationDir(storageRoot);
      const scriptPath = path.join(dir, 'commandnotes-powershell.ps1');
      fs.writeFileSync(scriptPath, INTEGRATION_POWERSHELL, 'utf8');
      args = ['-NoLogo', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
    } else if (shell.id === 'cmd') {
      args = ['/k'];
      integrationMode = null;
    } else if (shell.id === 'gitbash') {
      const dir = integrationDir(storageRoot);
      const rcPath = path.join(dir, 'commandnotes-bashrc');
      fs.writeFileSync(rcPath, INTEGRATION_BASH, 'utf8');
      // GNU long options must come before short ones or bash exits with
      // "--: invalid option".
      args = ['--rcfile', rcPath, '-i'];
    } else if (shell.id === 'wsl') {
      args = [];
      integrationMode = null;
    }
  } else if (shell.integration === 'bash') {
    const dir = integrationDir(storageRoot);
    const rcPath = path.join(dir, 'commandnotes-bashrc');
    fs.writeFileSync(rcPath, INTEGRATION_BASH, 'utf8');
    // A login shell reads the same profile files a Terminal window would, which
    // is where macOS users usually add Homebrew and other PATH entries. Bash
    // requires long options (--rcfile) before short ones (-l, -i).
    args = ['--rcfile', rcPath, '-l', '-i'];
  } else if (shell.integration === 'zsh') {
    const dir = path.join(integrationDir(storageRoot), 'zsh');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '.zshenv'), ZSH_ENV, 'utf8');
    fs.writeFileSync(path.join(dir, '.zprofile'), ZSH_PROFILE, 'utf8');
    fs.writeFileSync(path.join(dir, '.zshrc'), INTEGRATION_ZSH, 'utf8');
    env.ZDOTDIR = dir;
    args = ['-l', '-i'];
  }

  return { file: shell.path, args, env, cwd: os.homedir(), integrationMode };
}

module.exports = {
  detectShells,
  buildLaunchPlan,
  candidateShells,
  augmentPath,
  INTEGRATION_BASH,
  INTEGRATION_ZSH,
  INTEGRATION_POWERSHELL,
  ZSH_ENV,
  ZSH_PROFILE,
};
