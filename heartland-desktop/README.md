# Heartland Desktop

Offline Civil Engineering Laboratory LIMS. Electron + React + TypeScript + Vite + Tailwind, SQLite via `node:sqlite`.

## Run

```
npm install
npm run dev        # development
npm test           # vitest
npm run typecheck
npm run build && npx electron .   # run the production build
npm run dist:win   # Windows installer (NSIS)  - run on Windows
npm run dist:mac   # macOS dmg                 - must be run on macOS
```

> If `ELECTRON_RUN_AS_NODE` is set in your shell, unset it before launching Electron.
> `HEARTLAND_DATA_DIR` overrides the data directory (default: OS user-data folder).

## Architecture (Phase 1)

```
src/shared     permissions, zod schemas, IPC channel list and types (no Node/Electron imports)
src/main       Electron main process
  db/          connection, transaction helper, append-only migrations, seed
  services/    auth, users, permissions, audit, settings, backup, dashboard (pure; take a Db)
  ipc.ts       explicit handlers: zod validation + session + permission check on every call
src/preload    contextBridge with a whitelist of channels
src/renderer   React UI (no DB or Node access; talks only through window.heartland.invoke)
tests          vitest suites that run services against real temporary SQLite databases
```

### Decisions
- **SQLite = `node:sqlite`** (bundled with Electron's Node). No native module rebuilds, so tests (Node) and the
  app (Electron) run the same engine. It is flagged experimental by Node; the repository layer is isolated in
  `db/` and `services/` so it can be swapped for better-sqlite3 if required. Prisma was not used (needs generated
  engines, adds packaging weight; plain SQL migrations are explicit and reviewable).
- **Migrations** are an append-only list keyed on `PRAGMA user_version`, each in a transaction; DBs from newer
  app versions are refused. No destructive resets.
- **Auth**: scrypt (N=32768) with per-user salt; 5 failures lock the account 15 min; idle timeout; session token is
  held in the main process (renderer never sees it) and only its SHA-256 is stored. No default credentials:
  first launch creates the Director.
- **Permissions**: role defaults in DB (`role_permissions`) + per-user overrides (`user_permissions`); enforced in the main process.
- **Audit**: append-only (SQL triggers) and hash-chained; verifiable from the UI.
- **Backup**: SQLite backup API → verified (`integrity_check`, `foreign_key_check`, schema check) + SHA-256;
  restore verifies first, takes a PRE_RESTORE snapshot, swaps the file and re-migrates. Automatic backups with retention.
- **UI components** follow shadcn/ui conventions (Tailwind primitives) but were hand-written; the shadcn CLI will be used as Phase 2 forms need Radix primitives.

## Status
All 8 planned implementation phases are complete:
- **Phase 1**: Offline Electron + React + TypeScript + SQLite foundation, local scrypt auth, RBAC permissions, hash-chained audit logs, settings, and verified SQLite backups.
- **Phase 2**: Client directory, project management & workspaces, site locations, boreholes, sample register, and checksum-verified document/photo attachments.
- **Phases 3–4**: All 8 laboratory test modules (Sieve Analysis, Atterberg Limits, CBR, Proctor Compaction, Moisture Content, Specific Gravity, UCS, Concrete Cube Crushing) and all 4 field investigations (SPT, DCP, Sand Replacement FDT, Rebound Hammer).
- **Phase 5**: Modular Standards Registry (`BS`, `ASTM`, `AASHTO`, `EN`, `PROJECT`) with `VERIFIED` / `AWAITING_VERIFICATION` gating, versioned calculation provenance, ASTM D2487 combined USCS classification, specification compliance limits, engineering interpretations, and traceable DCP depth/DPI profiles from existing calculation results.
- **Phase 6**: Append-only QA workflow (`DRAFT → SUBMITTED → UNDER_REVIEW → CORRECTION_REQUESTED | APPROVED → RELEASED`), self-approval protection, and audited reopening.
- **Phase 7**: Offline PDFKit reporting engine with vector charts, individual lab/field reports, consolidated project reports, aggregate certificates and soil laboratory summaries combining the latest QA-approved results per sample and test type, sign-off blocks, and immutable report revisions with SHA-256 verification.
- **Phase 8**: Backup export and verified external restore, on-demand system health & integrity diagnostics, Electron security hardening, packaging configuration (`electron-builder`), and verification tests.

## Security & Offline Architecture
- Complete offline operation with zero network/cloud dependencies.
- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict Content-Security-Policy, denied renderer permission requests, disabled `<webview>` attachment, and trusted sender verification on every IPC channel.
- All session tokens remain in the main process memory and are hashed with SHA-256 in SQLite; password storage uses scrypt (`N=32768`) with per-user salts and account lockout after 5 failed attempts.

## Backup, Restore & Diagnostics
- Backups are created with SQLite's online `backup()` API, converted cleanly, SHA-256 checksummed, and checked with `PRAGMA integrity_check` and `PRAGMA foreign_key_check`.
- Verified backups can be exported externally and imported back via **Backup and Restore** (`PRE_RESTORE` snapshots are taken automatically before any restore).
- **System Health & Diagnostics** verifies database integrity, foreign keys, audit hash-chain continuity, attachment file checksums, report PDF checksums, and workstation storage usage.

## Packaging Installers
- Build unpacked desktop bundle: `npm run pack:dir` (outputs `release/win-unpacked/` on Windows).
- Build Windows NSIS installer: `npm run dist:win`
- Build macOS DMG installer: `npm run dist:mac`
