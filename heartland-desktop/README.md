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
Phases 1–7 (desktop foundation, project management, laboratory testing, field investigations, standards & engineering analysis, quality assurance & approvals, and PDF report generation) complete:
- Schema v2 adds `clients`, `projects`, `project_assignments`, `locations`, `boreholes`, `samples`, and `attachments` with composite foreign keys and audit logging.
- Schema v3 adds `standards`, `standard_editions`, `test_types`, `laboratory_tests`, `test_measurements`, and `test_results`.
- Schema v4 adds `field_tests`, `field_test_measurements`, and `field_test_results` for SPT, DCP, Sand Replacement FDT, and Rebound Hammer.
- Schema v5 adds `calculation_versions`, `specification_limits`, and `engineering_interpretations`; completes all 8 laboratory modules and ASTM D2487 combined USCS classification.
- Schema v6 adds append-only `approvals` with full `DRAFT → SUBMITTED → UNDER_REVIEW → CORRECTION_REQUESTED | APPROVED → RELEASED` workflow, self-approval protection, and controlled reopening.
- Schema v7 adds `reports` and immutable `report_revisions` backed by an offline PDFKit engine (individual lab/field reports + consolidated project reports, vector charts, sign-off blocks, and SHA-256 verification).
- Phase 8 (backup/restore polish, security/performance verification, installers, and documentation) appears in navigation with its phase labelled; it contains no placeholder data or controls.
