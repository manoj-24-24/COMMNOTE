# Publishing CommandNotes

Two separate jobs:

1. **GitHub** — holds the source and the downloadable installers (Releases).
2. **Render** — hosts the small static landing page in `site/`, which links to those installers.

Render cannot run CommandNotes itself: the app is Electron + a real pseudo-terminal (`node-pty`),
so it needs a normal desktop OS. There is no server-side version to host.

---

## 1. Publish on GitHub

### 1.1 Create the repository (once)

1. Open <https://github.com/new>.
2. Name: `CommandNotes`. Visibility: **Public** (or Private). Do **not** tick "Add a README" — the project already has one.
3. Click **Create repository**. Copy the HTTPS URL it shows, e.g. `https://github.com/manoj-24-24/COMMNOTE.git`.

### 1.2 Push the project from this folder

Run these in the project folder (`.../Commnotes`):

```bash
git init
git add .
git commit -m "CommandNotes 1.0.0: real terminal capture, collections, PDF/MD/TXT/JSON export"
git branch -M main
git remote add origin https://github.com/manoj-24-24/COMMNOTE.git
git push -u origin main
```

If Git asks who you are the first time:

```bash
git config user.name "manoj-24-24"
git config user.email "manojkmanish124@gmail.com"
```

`node_modules/`, `dist/` and `release/` are already ignored by `.gitignore`, so the push stays small.
Afterwards, every change is:

```bash
git add .
git commit -m "Describe the change"
git push
```

### 1.3 Publish the Windows installer as a Release

1. Build the installer on this Windows machine:

   ```bash
   npm run dist:win
   ```

   The installer is written to `release/CommandNotes-1.0.0-Setup-x64.exe`.
   (The code-signing step needs administrator rights; if the build stops on
   `Cannot create symbolic link`, run
   `npx electron-builder --win --config.win.signAndEditExecutable=false` instead.
   The installer works the same, it is just not code-signed, so Windows SmartScreen
   may show "More info → Run anyway" the first time.)

2. On GitHub open **Releases → Draft a new release**.
3. Tag: `v1.0.0`, title `CommandNotes 1.0.0`, target branch `main`.
4. Drag `release/CommandNotes-1.0.0-Setup-x64.exe` into the assets box.
5. Description: paste the feature list, click **Publish release**.

The landing page's **Download for Windows** button already points at
`https://github.com/manoj-24-24/COMMNOTE/releases/latest/download/CommandNotes-1.0.0-Setup-x64.exe`, so it starts working as soon as
the release is public.

macOS DMG and Linux AppImage/DEB must be built on macOS and Linux respectively
(`npm run dist:mac`, `npm run dist:linux`); they cannot be produced from Windows.

---

## 2. Publish the landing page on Render

The page lives in `site/index.html` and is configured by `render.yaml`
(static site, publish path `./site`).

### Option A — Blueprint (uses `render.yaml`)

1. Push the project to GitHub first (section 1.2).
2. Open <https://dashboard.render.com/> → **New → Blueprint**.
3. Pick the `CommandNotes` repository, branch `main`, and click **Apply**.
4. Render reads `render.yaml`, creates the `commandnotes` static site and publishes it at
   `https://commandnotes.onrender.com` (the exact name is shown in the dashboard).
5. Every `git push` to `main` redeploys automatically.

### Option B — Dashboard only

1. <https://dashboard.render.com/> → **New → Static Site**.
2. Connect GitHub and choose the `CommandNotes` repository.
3. Branch: `main`. Build command: leave empty. Publish directory: `site`.
4. Click **Create Static Site**.

### Custom domain (optional)

Render dashboard → the site → **Settings → Custom Domains → Add domain**, then add the CNAME
record Render shows at your domain registrar.

---

## 3. Demo scripts

| Command | What it does |
| --- | --- |
| `npm run demo` | Installs dependencies the first time, then opens the app with Vite + Electron. |
| `npm run demo:seed` | Writes three realistic demo sessions (Docker, Git, Linux) with real-looking output and notes into your CommandNotes data folder. Existing sessions are kept. |
| `npm run demo -- --seed` | Seed, then launch — the app opens with content ready to show and export. |
| `CN_DATA_DIR=/tmp/cn-demo npm run demo:seed` | Seeds a throwaway folder instead of your real data (useful when recording). |
| `npm run smoke` | Runs the 50-check backend end-to-end suite. |
| `npm run dist:win` | Builds the Windows installer into `release/`. |

Suggested demo flow: `npm run demo -- --seed` → Dashboard → Collections (open *Docker Basics*) →
Saved Notes (open a note, show the captured output) → Export (PDF, then Markdown/TXT/JSON).
