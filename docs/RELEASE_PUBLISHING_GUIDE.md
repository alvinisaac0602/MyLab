# Heartland Desktop — Developer Release & Auto-Update Publishing Guide

Heartland Desktop (`heartland-desktop`) uses **`electron-vite`** + **`electron-builder`** (`^26.18.0`) with **`electron-updater`** (`^6.x`) to distribute cryptographically hashed updates over **HTTPS** via **GitHub Releases** (`alvinisaac0602/MyLab`).

---

## 1. Architecture Overview

- **Packaging Config:** `heartland-desktop/electron-builder.yml`
  - **Windows:** NSIS installer (`oneClick: false`, `allowToChangeInstallationDirectory: true`) generating `Heartland Desktop-<version>-win-x64.exe`, `.blockmap`, and `latest.yml` / `beta.yml`.
  - **macOS:** Dual `dmg` + `zip` targets generating `.dmg`, `-mac.zip` (required by Squirrel.Mac / `electron-updater`), `.blockmap`, and `latest-mac.yml` / `beta-mac.yml`.
- **Main-Process Updater:** `heartland-desktop/src/main/services/updater.ts` (`UpdateManager`)
  - Enforces `autoDownload = false` (explicit background download driven by Settings) and `autoInstallOnAppQuit = false` (never force-restarts while laboratory work is open).
  - Enforces **HTTPS-only** feed URLs when a custom server URL is set.
  - Supports **Stable** (`latest`) and **Beta** (`beta`) channels.
- **Database Migration Safety:** `heartland-desktop/src/main/db/database.ts` + `migrations.ts` (v16)
  - Customer databases live under `app.getPath('userData')/db/heartland.sqlite` (outside the installer directory), so installer updates never overwrite data.
  - Before applying any pending schema migration on an existing database, `migrate()` automatically creates a self-contained SQLite snapshot via `VACUUM INTO` in `<userData>/backups/pre-migration/`, verifies `PRAGMA integrity_check`, runs migrations transactionally, validates `PRAGMA integrity_check` + `PRAGMA foreign_key_check`, and **automatically rolls back** to the snapshot if anything fails.

---

## 2. Release Channels

| Channel | Tag Format | Metadata File (`electron-updater`) | Target Audience |
| :--- | :--- | :--- | :--- |
| **Stable** | `vX.Y.Z` (e.g. `v0.2.0`) | `latest.yml`, `latest-mac.yml` | Production laboratory workstations |
| **Beta** | `vX.Y.Z-beta.N` (e.g. `v0.2.0-beta.1`) | `beta.yml`, `beta-mac.yml` | Internal validation / early adopters |

---

## 3. Publishing a New Release (Recommended: GitHub Actions)

The workflow `.github/workflows/release-desktop.yml` verifies TypeScript + all Vitest tests before building Windows & macOS installers and publishing to GitHub Releases.

### First-Time Update Feed Setup

The GitHub updater checks the public release feed without an embedded GitHub token. The repository must therefore be
public and have at least one published GitHub Release containing the generated update metadata and installer assets.
A private repository, or a repository with no published releases, returns 404 from `releases.atom`. If the source
repository must remain private, publish the update files to a public HTTPS server and configure that URL in
**Settings → Application Updates → Custom HTTPS Update Server** instead. Never put a GitHub token in the desktop app.

### Step-by-Step Checklist
1. **Verify Database Migrations & Tests:**
   - Append any new SQL schema changes to `migrations` in `heartland-desktop/src/main/db/migrations.ts` (never edit previously released migrations).
   - Run locally:
     ```bash
     npm --prefix heartland-desktop run typecheck
     npm --prefix heartland-desktop test
     ```
2. **Bump Application Version:**
   Update `"version"` in `heartland-desktop/package.json` (e.g. `"0.2.0"` for Stable or `"0.2.0-beta.1"` for Beta).
   - **Stable must use `X.Y.Z`**
   - **Beta must use `X.Y.Z-beta.N`** (matches `electron-builder`'s prerelease channel detection automatically).
3. **Commit & Tag:**
   ```bash
   git add -A
   git commit -m "chore(release): prepare v0.2.0"
   git tag v0.2.0
   git push origin main --tags
   ```
4. **Publish Release Notes:**
   Once `.github/workflows/release-desktop.yml` finishes building Windows & macOS artifacts and uploads `latest*.yml` / `beta*.yml` + `.exe` / `.dmg` / `.zip` + `.blockmap` to the GitHub Release, review/publish the release notes on GitHub. Installed clients polling GitHub Releases automatically detect the new version, display release notes, download in the background, and let users click **Install and Restart**.

---

## 4. Publishing Locally (Manual Fallback)

Set a GitHub Personal Access Token (`repo` scope) in `GH_TOKEN` and run:

```powershell
$env:GH_TOKEN = "<your-github-token>"
npm --prefix heartland-desktop run dist:win:publish
```

Or on macOS:

```bash
export GH_TOKEN="<your-github-token>"
npm --prefix heartland-desktop run dist:mac:publish
```

---

## 5. Code Signing & Security Recommendations

- **Never commit secrets** (`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `GH_TOKEN`) into the repository. Store them in **GitHub Repository Secrets**.
- Add Windows Authenticode certificate secrets (`WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`) and Apple Developer secrets (`MAC_CSC_LINK`, `MAC_CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) in GitHub Settings → Secrets and variables → Actions before shipping externally.
- If migrating update hosting from GitHub Releases to an internal server in the future:
  - Serve the generated `latest*.yml`, `.exe`, `.dmg`, `.zip`, and `.blockmap` files over **HTTPS** only.
  - Set the HTTPS base URL in **Settings → Application Updates → Custom HTTPS Update Server** (requires Director / `settings.manage` permission).
- **Downgrade & Integrity Guard:** Installed Heartland binaries refuse to open a SQLite database created by a newer schema version and automatically roll back failed schema upgrades using the verified pre-migration snapshot.
