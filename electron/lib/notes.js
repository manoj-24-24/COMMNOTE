'use strict';

/*
 * Built-in, offline command knowledge base. These short explanations are
 * delivered with the app; nothing is fetched and no AI service is required.
 */
const KNOWLEDGE = {
  docker: [
    { match: ['ps'], name: 'docker ps', syntax: 'docker ps [OPTIONS]', explanation: 'Lists running containers. Add -a to include stopped containers.', example: 'docker ps -a', category: 'Docker Basics' },
    { match: ['run'], name: 'docker run', syntax: 'docker run [OPTIONS] IMAGE [COMMAND]', explanation: 'Creates and starts a new container from an image. -d runs it detached and -p publishes ports.', example: 'docker run -d -p 8080:80 nginx', category: 'Docker Basics' },
    { match: ['images'], name: 'docker images', syntax: 'docker images [OPTIONS]', explanation: 'Lists locally stored images with tags and sizes.', example: 'docker images', category: 'Docker Basics' },
    { match: ['pull'], name: 'docker pull', syntax: 'docker pull IMAGE[:TAG]', explanation: 'Downloads an image from a registry to the local image store.', example: 'docker pull ubuntu:22.04', category: 'Docker Basics' },
    { match: ['build'], name: 'docker build', syntax: 'docker build -t NAME:TAG PATH', explanation: 'Builds an image from a Dockerfile and tags the result.', example: 'docker build -t myapp:1.0 .', category: 'Docker Basics' },
    { match: ['exec'], name: 'docker exec', syntax: 'docker exec [OPTIONS] CONTAINER COMMAND', explanation: 'Runs a command inside a running container. -it gives an interactive shell.', example: 'docker exec -it web bash', category: 'Docker Basics' },
    { match: ['logs'], name: 'docker logs', syntax: 'docker logs [OPTIONS] CONTAINER', explanation: 'Prints a container\'s standard output and error logs.', example: 'docker logs -f web', category: 'Docker Basics' },
    { match: ['stop'], name: 'docker stop', syntax: 'docker stop CONTAINER', explanation: 'Sends SIGTERM and stops one or more running containers.', example: 'docker stop web', category: 'Docker Basics' },
    { match: ['rm'], name: 'docker rm', syntax: 'docker rm CONTAINER', explanation: 'Removes a stopped container. Use -f to force removal of a running one.', example: 'docker rm web', category: 'Docker Basics' },
    { match: ['compose'], name: 'docker compose', syntax: 'docker compose [COMMAND]', explanation: 'Manages multi-container applications described in compose.yaml.', example: 'docker compose up -d', category: 'Docker Basics' },
  ],
  git: [
    { match: ['status'], name: 'git status', syntax: 'git status', explanation: 'Shows the working tree state: staged, modified and untracked files.', example: 'git status', category: 'Git Commands' },
    { match: ['add'], name: 'git add', syntax: 'git add <path>', explanation: 'Stages changes for the next commit. Use . to stage everything in the current directory.', example: 'git add src/app.js', category: 'Git Commands' },
    { match: ['commit'], name: 'git commit', syntax: 'git commit -m "message"', explanation: 'Records staged changes as a new commit in the repository history.', example: 'git commit -m "Fix login validation"', category: 'Git Commands' },
    { match: ['push'], name: 'git push', syntax: 'git push <remote> <branch>', explanation: 'Uploads local commits to a remote repository.', example: 'git push origin main', category: 'Git Commands' },
    { match: ['pull'], name: 'git pull', syntax: 'git pull <remote> <branch>', explanation: 'Fetches remote changes and merges them into the current branch.', example: 'git pull origin main', category: 'Git Commands' },
    { match: ['clone'], name: 'git clone', syntax: 'git clone <url> [directory]', explanation: 'Copies a remote repository to your computer and checks out its default branch.', example: 'git clone https://github.com/user/repo.git', category: 'Git Commands' },
    { match: ['branch'], name: 'git branch', syntax: 'git branch [name]', explanation: 'Lists branches, or creates a new branch when a name is given.', example: 'git branch feature/login', category: 'Git Commands' },
    { match: ['checkout'], name: 'git checkout', syntax: 'git checkout <branch|file>', explanation: 'Switches branches or restores files. Prefer git switch for branches in newer Git.', example: 'git checkout main', category: 'Git Commands' },
    { match: ['switch'], name: 'git switch', syntax: 'git switch <branch>', explanation: 'Switches to another branch. Add -c to create it first.', example: 'git switch -c feature/docs', category: 'Git Commands' },
    { match: ['log'], name: 'git log', syntax: 'git log [--oneline] [--graph]', explanation: 'Shows commit history. --oneline and --graph make it compact and readable.', example: 'git log --oneline --graph -10', category: 'Git Commands' },
    { match: ['diff'], name: 'git diff', syntax: 'git diff [--staged]', explanation: 'Shows unstaged changes; --staged shows changes already added.', example: 'git diff --staged', category: 'Git Commands' },
    { match: ['merge'], name: 'git merge', syntax: 'git merge <branch>', explanation: 'Joins another branch into the current one.', example: 'git merge feature/login', category: 'Git Commands' },
    { match: ['remote'], name: 'git remote', syntax: 'git remote -v', explanation: 'Lists the remote repositories configured for this project.', example: 'git remote -v', category: 'Git Commands' },
    { match: ['init'], name: 'git init', syntax: 'git init [directory]', explanation: 'Creates a new Git repository in the current or given directory.', example: 'git init my-project', category: 'Git Commands' },
  ],
  linux: [
    { match: ['ls', '-l', '-la', '-a', '-al', '-lh'], name: 'ls', syntax: 'ls [OPTIONS] [PATH]', explanation: 'Lists directory contents. -l is long format, -a includes hidden files, -h makes sizes readable.', example: 'ls -lah', category: 'Linux Basics' },
    { match: ['cd'], name: 'cd', syntax: 'cd <directory>', explanation: 'Changes the current working directory. cd ~ goes home, cd .. goes up one level.', example: 'cd /var/log', category: 'Linux Basics' },
    { match: ['pwd'], name: 'pwd', syntax: 'pwd', explanation: 'Prints the absolute path of the current working directory.', example: 'pwd', category: 'Linux Basics' },
    { match: ['mkdir'], name: 'mkdir', syntax: 'mkdir [-p] <directory>', explanation: 'Creates directories. -p creates missing parent directories too.', example: 'mkdir -p notes/docker', category: 'Linux Basics' },
    { match: ['cp'], name: 'cp', syntax: 'cp [-r] <source> <destination>', explanation: 'Copies files; -r copies directories recursively.', example: 'cp -r project project-backup', category: 'Linux Basics' },
    { match: ['mv'], name: 'mv', syntax: 'mv <source> <destination>', explanation: 'Moves or renames files and directories.', example: 'mv notes.txt archive/notes.txt', category: 'Linux Basics' },
    { match: ['rm'], name: 'rm', syntax: 'rm [-r] <path>', explanation: 'Deletes files; -r deletes directories recursively. There is no recycle bin.', example: 'rm -r old-build', category: 'Linux Basics' },
    { match: ['cat'], name: 'cat', syntax: 'cat <file>', explanation: 'Prints file contents to the terminal.', example: 'cat /etc/hosts', category: 'Linux Basics' },
    { match: ['grep'], name: 'grep', syntax: 'grep [OPTIONS] PATTERN [FILE...]', explanation: 'Searches text for a pattern. -i ignores case, -r searches directories, -n shows line numbers.', example: 'grep -rn "TODO" src/', category: 'Linux Basics' },
    { match: ['chmod'], name: 'chmod', syntax: 'chmod MODE FILE', explanation: 'Changes file permissions. 755 gives the owner write access and everyone read/execute.', example: 'chmod +x deploy.sh', category: 'Linux Basics' },
    { match: ['chown'], name: 'chown', syntax: 'chown USER[:GROUP] FILE', explanation: 'Changes the owner and optionally the group of a file.', example: 'chown www-data:www-data app.log', category: 'Linux Basics' },
    { match: ['df'], name: 'df', syntax: 'df -h', explanation: 'Reports disk space usage per filesystem; -h uses human-readable units.', example: 'df -h', category: 'Linux Basics' },
    { match: ['du'], name: 'du', syntax: 'du -sh <path>', explanation: 'Summarises disk usage. -s totals a directory, -h is human readable.', example: 'du -sh node_modules', category: 'Linux Basics' },
    { match: ['find'], name: 'find', syntax: 'find <path> -name "pattern"', explanation: 'Walks a directory tree and prints files matching the given tests.', example: 'find . -name "*.log"', category: 'Linux Basics' },
    { match: ['ps'], name: 'ps', syntax: 'ps aux', explanation: 'Lists running processes with their users, IDs and CPU/memory usage.', example: 'ps aux | grep node', category: 'Linux Basics' },
    { match: ['tar'], name: 'tar', syntax: 'tar -czf archive.tar.gz <path>', explanation: 'Creates (-c) or extracts (-x) tar archives; -z gzips, -f names the archive.', example: 'tar -czf backup.tar.gz project/', category: 'Linux Basics' },
    { match: ['systemctl'], name: 'systemctl', syntax: 'systemctl <status|start|stop|enable> SERVICE', explanation: 'Controls systemd services and units.', example: 'sudo systemctl status ssh', category: 'Linux Basics' },
    { match: ['sudo'], name: 'sudo', syntax: 'sudo <command>', explanation: 'Runs a single command as another user, usually root. CommandNotes never elevates on its own.', example: 'sudo apt update', category: 'Linux Basics' },
  ],
  python: [
    { match: ['--version', '-V'], name: 'python --version', syntax: 'python --version', explanation: 'Prints the installed Python interpreter version.', example: 'python --version', category: 'Python Practice' },
    { match: ['-m', 'venv'], name: 'python -m venv', syntax: 'python -m venv .venv', explanation: 'Creates an isolated virtual environment in .venv.', example: 'python -m venv .venv', category: 'Python Practice' },
    { match: ['-m', 'pip'], name: 'python -m pip', syntax: 'python -m pip install PACKAGE', explanation: 'Runs pip for the active interpreter to install or list packages.', example: 'python -m pip install requests', category: 'Python Practice' },
    { match: ['-m', 'pytest'], name: 'python -m pytest', syntax: 'python -m pytest [path]', explanation: 'Runs the pytest test runner against the given test path.', example: 'python -m pytest tests/', category: 'Python Practice' },
    { match: ['-m', 'http.server'], name: 'python -m http.server', syntax: 'python -m http.server PORT', explanation: 'Serves the current directory over HTTP for quick local testing.', example: 'python -m http.server 8000', category: 'Python Practice' },
    { match: [], name: 'python', syntax: 'python script.py [args]', explanation: 'Runs a Python script with the system interpreter.', example: 'python hello.py', category: 'Python Practice' },
  ],
  pip: [{ match: [], name: 'pip', syntax: 'pip install PACKAGE', explanation: 'Installs Python packages from PyPI into the active environment.', example: 'pip install requests', category: 'Python Practice' }],
  cmd: [
    { match: ['dir'], name: 'dir', syntax: 'dir [path]', explanation: 'Lists the files and folders in a directory on Windows.', example: 'dir C:\\Projects', category: 'Windows CMD' },
    { match: ['cd', 'chdir'], name: 'cd', syntax: 'cd [path]', explanation: 'Changes the current directory. cd without arguments shows the current path.', example: 'cd %USERPROFILE%\\Documents', category: 'Windows CMD' },
    { match: ['copy'], name: 'copy', syntax: 'copy <source> <destination>', explanation: 'Copies one or more files to another location.', example: 'copy report.txt backup\\report.txt', category: 'Windows CMD' },
    { match: ['move'], name: 'move', syntax: 'move <source> <destination>', explanation: 'Moves or renames files and directories.', example: 'move old.txt archive\\old.txt', category: 'Windows CMD' },
    { match: ['del', 'erase'], name: 'del', syntax: 'del <file>', explanation: 'Deletes files from the current or given path without sending them to the Recycle Bin.', example: 'del temp.log', category: 'Windows CMD' },
    { match: ['ipconfig'], name: 'ipconfig', syntax: 'ipconfig [/all]', explanation: 'Shows Windows network adapter configuration; /all adds MAC, DHCP and DNS details.', example: 'ipconfig /all', category: 'Networking' },
    { match: ['ping'], name: 'ping', syntax: 'ping <host>', explanation: 'Sends ICMP echo requests to test reachability and latency.', example: 'ping 8.8.8.8', category: 'Networking' },
    { match: ['netstat'], name: 'netstat', syntax: 'netstat -ano', explanation: 'Lists active network connections and listening ports with owning process IDs.', example: 'netstat -ano', category: 'Networking' },
    { match: ['tasklist'], name: 'tasklist', syntax: 'tasklist', explanation: 'Lists running processes with PIDs and memory usage.', example: 'tasklist', category: 'Windows CMD' },
    { match: ['taskkill'], name: 'taskkill', syntax: 'taskkill /PID <pid> /F', explanation: 'Ends a process by PID or image name.', example: 'taskkill /PID 4242 /F', category: 'Windows CMD' },
    { match: ['cls'], name: 'cls', syntax: 'cls', explanation: 'Clears the Command Prompt screen.', example: 'cls', category: 'Windows CMD' },
    { match: ['where'], name: 'where', syntax: 'where <program>', explanation: 'Locates an executable using the Windows PATH.', example: 'where python', category: 'Windows CMD' },
    { match: ['systeminfo'], name: 'systeminfo', syntax: 'systeminfo', explanation: 'Prints detailed Windows version, hardware and hotfix information.', example: 'systeminfo', category: 'Windows CMD' },
  ],
  powershell: [
    { match: ['Get-ChildItem', 'gci', 'ls', 'dir'], name: 'Get-ChildItem', syntax: 'Get-ChildItem [-Path] <path>', explanation: 'Lists items in a location, like ls. Alias: gci.', example: 'Get-ChildItem -Path C:\\Projects', category: 'PowerShell' },
    { match: ['Get-Process', 'gps', 'ps'], name: 'Get-Process', syntax: 'Get-Process [-Name] <name>', explanation: 'Lists running processes as objects with CPU and memory properties.', example: 'Get-Process -Name node', category: 'PowerShell' },
    { match: ['Get-Service', 'gsv'], name: 'Get-Service', syntax: 'Get-Service [-Name] <name>', explanation: 'Lists Windows services and their status.', example: 'Get-Service -Name wuauserv', category: 'PowerShell' },
    { match: ['Start-Service'], name: 'Start-Service', syntax: 'Start-Service <name>', explanation: 'Starts a stopped Windows service. Usually needs an elevated shell.', example: 'Start-Service -Name spooler', category: 'PowerShell' },
    { match: ['New-Item', 'mkdir', 'md'], name: 'New-Item', syntax: 'New-Item -ItemType File|Directory -Path <path>', explanation: 'Creates files, directories or registry entries.', example: 'New-Item -ItemType Directory -Path notes\\git', category: 'PowerShell' },
    { match: ['Remove-Item', 'rm', 'del'], name: 'Remove-Item', syntax: 'Remove-Item <path> [-Recurse]', explanation: 'Deletes files or folders. -Recurse is required for non-empty folders.', example: 'Remove-Item .\\temp -Recurse', category: 'PowerShell' },
    { match: ['Get-Command', 'gcm'], name: 'Get-Command', syntax: 'Get-Command <name>', explanation: 'Shows where a command comes from: alias, function, cmdlet or executable.', example: 'Get-Command python', category: 'PowerShell' },
    { match: ['Get-Help', 'help', 'man'], name: 'Get-Help', syntax: 'Get-Help <command> -Examples', explanation: 'Displays PowerShell help for a command, with examples.', example: 'Get-Help Get-ChildItem -Examples', category: 'PowerShell' },
    { match: ['Get-Content', 'cat', 'type'], name: 'Get-Content', syntax: 'Get-Content <path>', explanation: 'Reads a file line by line.', example: 'Get-Content .\\README.md', category: 'PowerShell' },
    { match: ['Set-Content'], name: 'Set-Content', syntax: 'Set-Content -Path <path> -Value <value>', explanation: 'Writes or replaces file content.', example: 'Set-Content -Path notes.txt -Value "practice"', category: 'PowerShell' },
    { match: ['Select-String', 'sls'], name: 'Select-String', syntax: 'Select-String -Path <path> -Pattern <regex>', explanation: 'Searches text and files for a pattern, like grep.', example: 'Select-String -Path *.md -Pattern TODO', category: 'PowerShell' },
    { match: ['Test-NetConnection', 'tnc'], name: 'Test-NetConnection', syntax: 'Test-NetConnection <host> -Port <port>', explanation: 'Tests network reachability and TCP port connectivity.', example: 'Test-NetConnection example.com -Port 443', category: 'Networking' },
  ],
  sql: [
    { match: ['select'], name: 'SELECT', syntax: 'SELECT columns FROM table WHERE condition;', explanation: 'Reads rows from a table. Use LIMIT to restrict the result size.', example: 'SELECT id, name FROM users WHERE active = 1 LIMIT 10;', category: 'SQL Commands' },
    { match: ['insert'], name: 'INSERT', syntax: 'INSERT INTO table (columns) VALUES (...);', explanation: 'Adds new rows to a table.', example: "INSERT INTO users (name) VALUES ('Ada');", category: 'SQL Commands' },
    { match: ['update'], name: 'UPDATE', syntax: 'UPDATE table SET column = value WHERE condition;', explanation: 'Modifies existing rows. Always include a WHERE clause unless you mean all rows.', example: "UPDATE users SET active = 1 WHERE id = 7;", category: 'SQL Commands' },
    { match: ['delete'], name: 'DELETE', syntax: 'DELETE FROM table WHERE condition;', explanation: 'Removes rows matching the condition.', example: 'DELETE FROM users WHERE id = 7;', category: 'SQL Commands' },
    { match: ['create', 'table'], name: 'CREATE TABLE', syntax: 'CREATE TABLE name (columns...);', explanation: 'Defines a new table and its columns with types and constraints.', example: 'CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT);', category: 'SQL Commands' },
    { match: ['join'], name: 'JOIN', syntax: 'SELECT ... FROM a JOIN b ON a.id = b.a_id;', explanation: 'Combines rows from two tables based on a related column.', example: 'SELECT o.id, c.name FROM orders o JOIN customers c ON c.id = o.customer_id;', category: 'SQL Commands' },
  ],
  mysql: [{ match: [], name: 'mysql', syntax: 'mysql -u USER -p DATABASE', explanation: 'Opens the MySQL command-line client. Avoid typing passwords directly on the command line.', example: 'mysql -u root -p mydb', category: 'SQL Commands' }],
  psql: [{ match: [], name: 'psql', syntax: 'psql -U USER -d DATABASE', explanation: 'Opens the PostgreSQL interactive terminal.', example: 'psql -U postgres -d app', category: 'SQL Commands' }],
  sqlite3: [{ match: [], name: 'sqlite3', syntax: 'sqlite3 FILE.sqlite', explanation: 'Opens a local SQLite database file in an interactive shell.', example: 'sqlite3 notes.db', category: 'SQL Commands' }],
  network: [
    { match: ['ping'], name: 'ping', syntax: 'ping <host>', explanation: 'Sends ICMP echo requests and reports round-trip times and packet loss.', example: 'ping 1.1.1.1', category: 'Networking' },
    { match: ['curl'], name: 'curl', syntax: 'curl [OPTIONS] URL', explanation: 'Transfers data over HTTP and other protocols; -I fetches headers, -X sets the method.', example: 'curl -I https://example.com', category: 'Networking' },
    { match: ['wget'], name: 'wget', syntax: 'wget URL', explanation: 'Downloads files over HTTP, HTTPS and FTP.', example: 'wget https://example.com/file.zip', category: 'Networking' },
    { match: ['nslookup'], name: 'nslookup', syntax: 'nslookup <domain>', explanation: 'Queries DNS records for a domain.', example: 'nslookup example.com', category: 'Networking' },
    { match: ['tracert', 'traceroute'], name: 'traceroute', syntax: 'traceroute <host>', explanation: 'Lists the routers a packet passes through on the way to a host.', example: 'traceroute example.com', category: 'Networking' },
    { match: ['ssh'], name: 'ssh', syntax: 'ssh user@host', explanation: 'Opens an encrypted remote shell session.', example: 'ssh deploy@192.168.1.20', category: 'Networking' },
    { match: ['scp'], name: 'scp', syntax: 'scp <source> <destination>', explanation: 'Copies files over SSH between local and remote paths.', example: 'scp notes.md user@host:/tmp/', category: 'Networking' },
    { match: ['netstat'], name: 'netstat', syntax: 'netstat -tulpn', explanation: 'Shows listening sockets and active connections with process ownership.', example: 'netstat -tulpn', category: 'Networking' },
    { match: ['ip', 'addr'], name: 'ip addr', syntax: 'ip addr show', explanation: 'Displays network interfaces and their IP addresses on Linux.', example: 'ip addr show', category: 'Networking' },
    { match: ['ifconfig'], name: 'ifconfig', syntax: 'ifconfig', explanation: 'Legacy tool showing interface addresses and statistics.', example: 'ifconfig', category: 'Networking' },
  ],
  generic: [
    { match: ['echo'], name: 'echo', syntax: 'echo <text>', explanation: 'Prints text to standard output.', example: 'echo "hello"', category: 'General' },
    { match: ['clear'], name: 'clear', syntax: 'clear', explanation: 'Clears the terminal screen.', example: 'clear', category: 'General' },
    { match: ['exit'], name: 'exit', syntax: 'exit [code]', explanation: 'Ends the current shell session, optionally with an exit code.', example: 'exit 0', category: 'General' },
    { match: ['man'], name: 'man', syntax: 'man <command>', explanation: 'Opens the local manual page for a command.', example: 'man ls', category: 'General' },
  ],
};

const PROGRAM_ALIASES = {
  'python3.12': 'python',
  'python3.11': 'python',
  'python3.10': 'python',
  'python3': 'python',
  py: 'python',
  ifconfig: 'network',
  traceroute: 'network',
  tracert: 'network',
  nslookup: 'network',
  ip: 'network',
  ping: 'network',
  curl: 'network',
  wget: 'network',
  ssh: 'network',
  scp: 'network',
  netstat: 'network',
};

function normalizeCommand(command) {
  let text = String(command || '').trim();
  text = text.replace(/^(?:sudo|doas)\s+/i, '');
  text = text.replace(/^[A-Za-z_][A-Za-z0-9_]*=\S*\s+/, '');
  return text;
}

function firstToken(command) {
  const clean = normalizeCommand(command);
  const match = clean.match(/^[^\s]+/);
  return match ? match[0].toLowerCase() : '';
}

function entriesFor(program) {
  const key = PROGRAM_ALIASES[program] || program;
  if (KNOWLEDGE[key]) return { key, entries: KNOWLEDGE[key] };
  if (key === 'ls' || key === 'cd' || key === 'pwd') return { key: 'linux', entries: KNOWLEDGE.linux };
  return { key: 'generic', entries: [] };
}

function explainCommand(command) {
  const normalized = normalizeCommand(command);
  const program = firstToken(normalized);
  if (!program) {
    return { name: 'Untitled', syntax: '', explanation: '', example: '', category: 'General', known: false };
  }
  const tokens = normalized.split(/\s+/);
  const { key, entries } = entriesFor(program);

  // SQL statements passed through a client such as mysql -e "SELECT ..."
  const sqlMatch = normalized.match(/\b(select|insert|update|delete|create\s+table|join)\b/i);
  if (sqlMatch && ['mysql', 'psql', 'sqlite3'].includes(program)) {
    const verb = sqlMatch[1].toLowerCase().replace(/\s+/g, ' ');
    const sqlEntry = KNOWLEDGE.sql.find((entry) => entry.match[0] === verb);
    if (sqlEntry) return { ...sqlEntry, known: true };
  }

  if (key === 'sql' || /^(select|insert|update|delete)\b/i.test(normalized)) {
    const verb = normalized.split(/\s+/)[0].toLowerCase();
    const sqlEntry = KNOWLEDGE.sql.find((entry) => entry.match[0] === verb);
    if (sqlEntry) return { ...sqlEntry, known: true };
  }

  const rest = tokens.slice(1).map((token) => token.toLowerCase());
  if (entries.length) {
    let best = null;
    let bestScore = 0;
    for (const entry of entries) {
      if (!entry.match || entry.match.length === 0) {
        if (bestScore < 1) {
          best = entry;
          bestScore = 1;
        }
        continue;
      }
      const hit = entry.match.every((needle) => {
        const lower = needle.toLowerCase();
        return rest.some((token) => token === lower || token.startsWith(lower) || lower.startsWith(token));
      });
      if (hit) {
        const score = 2 + entry.match.length;
        if (score > bestScore) {
          best = entry;
          bestScore = score;
        }
      }
    }
    if (best) return { ...best, known: bestScore > 1 };
  }

  const pretty = program.replace(/\.exe$/, '');
  return {
    name: pretty,
    syntax: normalized,
    explanation: `No built-in explanation is available for "${pretty}" yet. Add your own explanation below — CommandNotes never invents documentation.`,
    example: normalized,
    category: 'Uncategorised',
    known: false,
  };
}

function buildNote(command, { session, index = 0 } = {}) {
  const knowledge = explainCommand(command.command);
  const failed = typeof command.exitCode === 'number' && command.exitCode !== 0;
  const note = {
    id: command.id ? `note-${command.id}` : `note-${Date.now()}-${index}`,
    commandId: command.id || null,
    title: `${index + 1}. ${knowledge.name}`,
    command: command.command,
    name: knowledge.name,
    syntax: knowledge.syntax || command.command,
    explanation: knowledge.explanation,
    example: knowledge.example || command.command,
    output: command.output || '',
    exitStatus: typeof command.exitCode === 'number' ? command.exitCode : null,
    error: failed
      ? `Command exited with status ${command.exitCode}. Output is shown below; the terminal combines stdout and stderr.`
      : '',
    personalNotes: '',
    practiceDate: new Date(command.startedAt || session?.createdAt || Date.now()).toISOString(),
    category: session?.topic || knowledge.category || 'General',
    known: knowledge.known,
    redacted: Boolean(command.redacted),
    source: 'builtin',
  };
  return note;
}

function generateNotesForSession(session) {
  const commands = Array.isArray(session.commands) ? session.commands : [];
  return commands.map((command, index) => buildNote(command, { session, index }));
}

function markdownForSession(session) {
  const lines = [];
  lines.push(`# ${session.name || 'Practice Session'}`);
  lines.push('');
  lines.push(`- Topic: ${session.topic || 'General'}`);
  lines.push(`- Shell: ${session.shell ? session.shell.label : 'Unknown'}`);
  lines.push(`- Operating system: ${session.os || 'Unknown'}`);
  lines.push(`- Practice date: ${new Date(session.createdAt || Date.now()).toISOString().slice(0, 10)}`);
  lines.push(`- Commands practised: ${(session.commands || []).length}`);
  lines.push('');
  const notes = session.notes && session.notes.length ? session.notes : generateNotesForSession(session);
  for (const note of notes) {
    lines.push(`## ${note.title}`);
    lines.push('');
    if (note.explanation) lines.push(note.explanation, '');
    lines.push('```' + (session.shell && session.shell.kind === 'powershell' ? 'powershell' : 'bash'));
    lines.push(note.command || '');
    lines.push('```', '');
    if (note.syntax) lines.push(`**Syntax:** \`${note.syntax}\``, '');
    if (note.example && note.example !== note.command) lines.push(`**Example:** \`${note.example}\``, '');
    if (note.output) {
      lines.push('**Captured output:**', '', '```text', note.output, '```', '');
    }
    lines.push(`**Exit status:** ${note.exitStatus === null || note.exitStatus === undefined ? 'not available' : note.exitStatus}`, '');
    if (note.error) lines.push(`**Error information:** ${note.error}`, '');
    if (note.personalNotes) lines.push('**Personal notes:**', '', note.personalNotes, '');
  }
  return lines.join('\n');
}

module.exports = { KNOWLEDGE, explainCommand, generateNotesForSession, buildNote, markdownForSession, normalizeCommand };
