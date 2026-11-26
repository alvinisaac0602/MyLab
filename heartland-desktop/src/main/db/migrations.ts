import type { Db } from './database'
import { PERMISSIONS, ROLES, ROLE_DEFAULTS, ROLE_LABELS } from '@shared/permissions'

export interface Migration {
  version: number
  name: string
  sql: string
}

/**
 * Append-only list. Never edit a released migration; add a new one.
 * Phase 2+ migrations (clients, projects, samples, ...) will be appended here.
 */
export const migrations: Migration[] = [
  {
    version: 1,
    name: 'foundation: roles, permissions, users, sessions, audit, settings, backups',
    sql: `
CREATE TABLE roles (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE CHECK (name IN ('DIRECTOR','ENGINEER','TECHNICIAN')),
  label       TEXT NOT NULL
);

CREATE TABLE permissions (
  id          INTEGER PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,
  label       TEXT NOT NULL,
  grp         TEXT NOT NULL
);

CREATE TABLE role_permissions (
  role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (
  id               INTEGER PRIMARY KEY,
  username         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name        TEXT NOT NULL,
  email            TEXT,
  role_id          INTEGER NOT NULL REFERENCES roles(id),
  password_hash    TEXT NOT NULL,
  is_active        INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  failed_attempts  INTEGER NOT NULL DEFAULT 0,
  locked_until     TEXT,
  last_login_at    TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_users_role ON users(role_id);

-- Granular per-user overrides on top of role defaults (granted=1 add, granted=0 deny)
CREATE TABLE user_permissions (
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  granted       INTEGER NOT NULL CHECK (granted IN (0,1)),
  PRIMARY KEY (user_id, permission_id)
);

-- Only a SHA-256 of the session token is stored.
CREATE TABLE sessions (
  id             INTEGER PRIMARY KEY,
  user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash     TEXT NOT NULL UNIQUE,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_activity  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  revoked_at     TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Append-only, hash-chained audit trail.
-- project_id / test_id are plain integers (no FK) so history survives later deletions/archival.
CREATE TABLE audit_logs (
  id              INTEGER PRIMARY KEY,
  user_id         INTEGER REFERENCES users(id),
  username        TEXT,
  action          TEXT NOT NULL,
  entity_type     TEXT,
  entity_id       TEXT,
  project_id      INTEGER,
  test_id         INTEGER,
  previous_value  TEXT,
  new_value       TEXT,
  reason          TEXT,
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  prev_hash       TEXT NOT NULL,
  hash            TEXT NOT NULL
);
CREATE INDEX idx_audit_created ON audit_logs(created_at);
CREATE INDEX idx_audit_user ON audit_logs(user_id);
CREATE INDEX idx_audit_project ON audit_logs(project_id);
CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);

CREATE TRIGGER audit_logs_no_update BEFORE UPDATE ON audit_logs
BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;
CREATE TRIGGER audit_logs_no_delete BEFORE DELETE ON audit_logs
BEGIN SELECT RAISE(ABORT, 'audit_logs is append-only'); END;

CREATE TABLE application_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE backup_records (
  id          INTEGER PRIMARY KEY,
  file_name   TEXT NOT NULL,
  file_path   TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  sha256      TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('MANUAL','AUTOMATIC','PRE_RESTORE')),
  status      TEXT NOT NULL CHECK (status IN ('VERIFIED','FAILED')),
  note        TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_backup_created ON backup_records(created_at);
`
  },
  {
    version: 2,
    name: 'project management: clients, projects, assignments, locations, boreholes, samples, attachments',
    sql: `
CREATE TABLE clients (
  id             INTEGER PRIMARY KEY,
  name           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  contact_person TEXT NOT NULL DEFAULT '',
  email          TEXT NOT NULL DEFAULT '',
  phone          TEXT NOT NULL DEFAULT '',
  address        TEXT NOT NULL DEFAULT '',
  notes          TEXT NOT NULL DEFAULT '',
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE projects (
  id                      INTEGER PRIMARY KEY,
  reference               TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name                    TEXT NOT NULL,
  client_id               INTEGER NOT NULL REFERENCES clients(id),
  location                TEXT NOT NULL,
  description             TEXT NOT NULL DEFAULT '',
  project_type            TEXT NOT NULL,
  consulting_engineer_id  INTEGER REFERENCES users(id),
  project_manager_id      INTEGER REFERENCES users(id),
  start_date              TEXT,
  completion_date         TEXT,
  status                  TEXT NOT NULL DEFAULT 'PLANNED'
                          CHECK (status IN ('PLANNED','ACTIVE','ON_HOLD','COMPLETED','ARCHIVED')),
  status_before_archive   TEXT,
  archived_at             TEXT,
  created_by              INTEGER REFERENCES users(id),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (start_date IS NULL OR completion_date IS NULL OR completion_date >= start_date),
  CHECK ((status = 'ARCHIVED') = (archived_at IS NOT NULL))
);
CREATE INDEX idx_projects_client ON projects(client_id);
CREATE INDEX idx_projects_status ON projects(status);
CREATE INDEX idx_projects_start ON projects(start_date);

CREATE TABLE project_assignments (
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  role        TEXT NOT NULL CHECK (role IN ('ENGINEER','TECHNICIAN')),
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_assignments_user ON project_assignments(user_id);

CREATE TABLE locations (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id),
  name        TEXT NOT NULL COLLATE NOCASE,
  description TEXT NOT NULL DEFAULT '',
  latitude    REAL CHECK (latitude  IS NULL OR latitude  BETWEEN -90 AND 90),
  longitude   REAL CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  elevation_m REAL,
  created_by  INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, name),
  UNIQUE (id, project_id)
);

-- Composite FKs guarantee a borehole's location (and a sample's borehole/location) belong to the same project.
CREATE TABLE boreholes (
  id                   INTEGER PRIMARY KEY,
  project_id           INTEGER NOT NULL REFERENCES projects(id),
  location_id          INTEGER NOT NULL,
  reference            TEXT NOT NULL COLLATE NOCASE,
  depth_m              REAL NOT NULL CHECK (depth_m > 0),
  diameter_mm          REAL CHECK (diameter_mm IS NULL OR diameter_mm > 0),
  drilling_method      TEXT NOT NULL DEFAULT '',
  ground_level_m       REAL,
  groundwater_depth_m  REAL CHECK (groundwater_depth_m IS NULL OR groundwater_depth_m >= 0),
  start_date           TEXT,
  end_date             TEXT,
  notes                TEXT NOT NULL DEFAULT '',
  created_by           INTEGER REFERENCES users(id),
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, reference),
  UNIQUE (id, project_id),
  FOREIGN KEY (location_id, project_id) REFERENCES locations(id, project_id),
  CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX idx_boreholes_location ON boreholes(location_id);

CREATE TABLE samples (
  id               INTEGER PRIMARY KEY,
  project_id       INTEGER NOT NULL REFERENCES projects(id),
  reference        TEXT NOT NULL COLLATE NOCASE,
  location_id      INTEGER,
  borehole_id      INTEGER,
  sample_type      TEXT NOT NULL CHECK (sample_type IN
                   ('DISTURBED','UNDISTURBED','BULK','SPT_SPLIT_SPOON','CORE','CONCRETE_CUBE','WATER','OTHER')),
  depth_from_m     REAL CHECK (depth_from_m IS NULL OR depth_from_m >= 0),
  depth_to_m       REAL CHECK (depth_to_m IS NULL OR depth_to_m >= 0),
  date_sampled     TEXT,
  sampled_by_id    INTEGER REFERENCES users(id),
  description      TEXT NOT NULL DEFAULT '',
  storage_location TEXT NOT NULL DEFAULT '',
  status           TEXT NOT NULL DEFAULT 'REGISTERED'
                   CHECK (status IN ('REGISTERED','IN_TESTING','TESTED','DISPOSED')),
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, reference),
  UNIQUE (id, project_id),
  FOREIGN KEY (location_id, project_id) REFERENCES locations(id, project_id),
  FOREIGN KEY (borehole_id, project_id) REFERENCES boreholes(id, project_id),
  CHECK (depth_from_m IS NULL OR depth_to_m IS NULL OR depth_to_m >= depth_from_m)
);
CREATE INDEX idx_samples_location ON samples(location_id);
CREATE INDEX idx_samples_borehole ON samples(borehole_id);
CREATE INDEX idx_samples_status ON samples(status);

-- Files live on disk under attachments/project-<id>/; the row stores the checksum. Removal is soft.
CREATE TABLE attachments (
  id            INTEGER PRIMARY KEY,
  project_id    INTEGER NOT NULL REFERENCES projects(id),
  entity_type   TEXT NOT NULL CHECK (entity_type IN ('PROJECT','LOCATION','BOREHOLE','SAMPLE')),
  entity_id     INTEGER NOT NULL,
  file_name     TEXT NOT NULL,
  stored_name   TEXT NOT NULL UNIQUE,
  mime_type     TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes    INTEGER NOT NULL CHECK (size_bytes >= 0),
  sha256        TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  uploaded_by   INTEGER REFERENCES users(id),
  uploaded_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  deleted_at    TEXT,
  deleted_by    INTEGER REFERENCES users(id),
  delete_reason TEXT
);
CREATE INDEX idx_attachments_project ON attachments(project_id);
CREATE INDEX idx_attachments_entity ON attachments(entity_type, entity_id);
`
  }
]

/** Idempotent reference data. Existing role grants are never removed. */
export function seedReferenceData(db: Db): void {
  db.exec('BEGIN IMMEDIATE')
  try {
    const insRole = db.prepare('INSERT OR IGNORE INTO roles (name, label) VALUES (?, ?)')
    for (const r of ROLES) insRole.run(r, ROLE_LABELS[r])
    const insPerm = db.prepare('INSERT OR IGNORE INTO permissions (key, label, grp) VALUES (?, ?, ?)')
    for (const p of PERMISSIONS) insPerm.run(p.key, p.label, p.group)

    const roleId = db.prepare('SELECT id FROM roles WHERE name = ?')
    const permId = db.prepare('SELECT id FROM permissions WHERE key = ?')
    const insRp = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)')
    const seeded = db.prepare("SELECT value FROM application_settings WHERE key = 'seed.rolePermissions'")
    // Role defaults are applied once per permission catalogue size so that an admin
    // revoking a default in future tooling is not silently undone on every start.
    const marker = `${PERMISSIONS.length}`
    const current = (seeded.get() as { value: string } | undefined)?.value
    if (current !== marker) {
      for (const role of ROLES) {
        const rid = (roleId.get(role) as { id: number }).id
        for (const key of ROLE_DEFAULTS[role]) {
          insRp.run(rid, (permId.get(key) as { id: number }).id)
        }
      }
      db.prepare(
        "INSERT INTO application_settings (key, value) VALUES ('seed.rolePermissions', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
      ).run(marker)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
