import type { Db } from './database'
import { PERMISSIONS, ROLES, ROLE_DEFAULTS, ROLE_LABELS } from '@shared/permissions'
import { LAB_TEST_LABELS, LAB_TEST_TYPES, IMPLEMENTED_LAB_TESTS } from '@shared/lab'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'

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
  },
  {
    version: 3,
    name: 'laboratory testing: standards, standard_editions, test_types, laboratory_tests, test_measurements, test_results',
    sql: `
CREATE TABLE standards (
  id          INTEGER PRIMARY KEY,
  code        TEXT NOT NULL UNIQUE COLLATE NOCASE,
  body        TEXT NOT NULL CHECK (body IN ('BS','ASTM','AASHTO','EN','PROJECT')),
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT ''
);

CREATE TABLE test_types (
  id             INTEGER PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL CHECK (category IN ('LABORATORY','FIELD')),
  is_implemented INTEGER NOT NULL DEFAULT 0 CHECK (is_implemented IN (0,1))
);

CREATE TABLE standard_editions (
  id                  INTEGER PRIMARY KEY,
  standard_id         INTEGER NOT NULL REFERENCES standards(id),
  test_type_code      TEXT NOT NULL REFERENCES test_types(code),
  edition_year        TEXT NOT NULL,
  test_method         TEXT NOT NULL,
  units_system        TEXT NOT NULL DEFAULT 'SI',
  verification_status TEXT NOT NULL DEFAULT 'AWAITING_VERIFICATION'
                      CHECK (verification_status IN ('VERIFIED','AWAITING_VERIFICATION')),
  reference_notes     TEXT NOT NULL DEFAULT '',
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  UNIQUE (standard_id, test_type_code, edition_year, test_method)
);
CREATE INDEX idx_std_editions_type ON standard_editions(test_type_code);

CREATE TABLE laboratory_tests (
  id                  INTEGER PRIMARY KEY,
  project_id          INTEGER NOT NULL REFERENCES projects(id),
  sample_id           INTEGER NOT NULL,
  test_type_code      TEXT NOT NULL REFERENCES test_types(code),
  standard_edition_id INTEGER NOT NULL REFERENCES standard_editions(id),
  test_reference      TEXT NOT NULL COLLATE NOCASE,
  test_date           TEXT,
  technician_id       INTEGER REFERENCES users(id),
  status              TEXT NOT NULL DEFAULT 'DRAFT'
                      CHECK (status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','CORRECTION_REQUESTED','APPROVED','RELEASED')),
  notes               TEXT NOT NULL DEFAULT '',
  created_by          INTEGER REFERENCES users(id),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, test_reference),
  FOREIGN KEY (sample_id, project_id) REFERENCES samples(id, project_id)
);
CREATE INDEX idx_lab_tests_project ON laboratory_tests(project_id);
CREATE INDEX idx_lab_tests_sample ON laboratory_tests(sample_id);
CREATE INDEX idx_lab_tests_status ON laboratory_tests(status);

-- Append-only raw measurement revisions.
CREATE TABLE test_measurements (
  id          INTEGER PRIMARY KEY,
  lab_test_id INTEGER NOT NULL REFERENCES laboratory_tests(id),
  revision_no INTEGER NOT NULL CHECK (revision_no >= 1),
  raw_json    TEXT NOT NULL,
  entered_by  INTEGER REFERENCES users(id),
  entered_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (lab_test_id, revision_no)
);
CREATE INDEX idx_test_meas_test ON test_measurements(lab_test_id);

-- Immutable calculation runs; previous runs are preserved with is_current = 0.
CREATE TABLE test_results (
  id                  INTEGER PRIMARY KEY,
  lab_test_id         INTEGER NOT NULL REFERENCES laboratory_tests(id),
  measurement_id      INTEGER NOT NULL REFERENCES test_measurements(id),
  run_no              INTEGER NOT NULL CHECK (run_no >= 1),
  calculation_version TEXT NOT NULL,
  standard_edition_id INTEGER NOT NULL REFERENCES standard_editions(id),
  results_json        TEXT NOT NULL,
  units_json          TEXT NOT NULL,
  validation_json     TEXT NOT NULL,
  is_current          INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0,1)),
  calculated_by       INTEGER REFERENCES users(id),
  calculated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (lab_test_id, run_no)
);
CREATE INDEX idx_test_res_test ON test_results(lab_test_id);
`
  },
  {
    version: 4,
    name: 'field investigations: field_tests, field_test_measurements, field_test_results',
    sql: `
CREATE TABLE field_tests (
  id                  INTEGER PRIMARY KEY,
  project_id          INTEGER NOT NULL REFERENCES projects(id),
  location_id         INTEGER NOT NULL,
  borehole_id         INTEGER,
  test_type_code      TEXT NOT NULL REFERENCES test_types(code),
  standard_edition_id INTEGER NOT NULL REFERENCES standard_editions(id),
  test_reference      TEXT NOT NULL COLLATE NOCASE,
  test_date           TEXT,
  technician_id       INTEGER REFERENCES users(id),
  status              TEXT NOT NULL DEFAULT 'DRAFT'
                      CHECK (status IN ('DRAFT','SUBMITTED','UNDER_REVIEW','CORRECTION_REQUESTED','APPROVED','RELEASED')),
  notes               TEXT NOT NULL DEFAULT '',
  created_by          INTEGER REFERENCES users(id),
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, test_reference),
  FOREIGN KEY (location_id, project_id) REFERENCES locations(id, project_id),
  FOREIGN KEY (borehole_id, project_id) REFERENCES boreholes(id, project_id)
);
CREATE INDEX idx_field_tests_project ON field_tests(project_id);
CREATE INDEX idx_field_tests_location ON field_tests(location_id);
CREATE INDEX idx_field_tests_borehole ON field_tests(borehole_id);
CREATE INDEX idx_field_tests_status ON field_tests(status);

-- Append-only raw field measurement revisions.
CREATE TABLE field_test_measurements (
  id            INTEGER PRIMARY KEY,
  field_test_id INTEGER NOT NULL REFERENCES field_tests(id),
  revision_no   INTEGER NOT NULL CHECK (revision_no >= 1),
  raw_json      TEXT NOT NULL,
  entered_by    INTEGER REFERENCES users(id),
  entered_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (field_test_id, revision_no)
);
CREATE INDEX idx_field_meas_test ON field_test_measurements(field_test_id);

-- Immutable field calculation runs; previous runs are preserved with is_current = 0.
CREATE TABLE field_test_results (
  id                  INTEGER PRIMARY KEY,
  field_test_id       INTEGER NOT NULL REFERENCES field_tests(id),
  measurement_id      INTEGER NOT NULL REFERENCES field_test_measurements(id),
  run_no              INTEGER NOT NULL CHECK (run_no >= 1),
  calculation_version TEXT NOT NULL,
  standard_edition_id INTEGER NOT NULL REFERENCES standard_editions(id),
  results_json        TEXT NOT NULL,
  units_json          TEXT NOT NULL,
  validation_json     TEXT NOT NULL,
  is_current          INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0,1)),
  calculated_by       INTEGER REFERENCES users(id),
  calculated_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (field_test_id, run_no)
);
CREATE INDEX idx_field_res_test ON field_test_results(field_test_id);
`
  },
  {
    version: 5,
    name: 'standards registry, calculation versions, specification limits and engineering interpretations',
    sql: `
CREATE TABLE calculation_versions (
  id          INTEGER PRIMARY KEY,
  module_code TEXT NOT NULL UNIQUE,
  version     TEXT NOT NULL,
  description TEXT NOT NULL,
  verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE specification_limits (
  id                 INTEGER PRIMARY KEY,
  project_id         INTEGER REFERENCES projects(id),
  name               TEXT NOT NULL,
  test_type_code     TEXT NOT NULL REFERENCES test_types(code),
  parameter_key      TEXT NOT NULL,
  min_value          REAL,
  max_value          REAL,
  units              TEXT NOT NULL DEFAULT '',
  standard_reference TEXT NOT NULL DEFAULT '',
  notes              TEXT NOT NULL DEFAULT '',
  created_by         INTEGER REFERENCES users(id),
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (min_value IS NOT NULL OR max_value IS NOT NULL),
  CHECK (min_value IS NULL OR max_value IS NULL OR max_value >= min_value)
);
CREATE INDEX idx_spec_limits_proj_type ON specification_limits(project_id, test_type_code);

CREATE TABLE engineering_interpretations (
  id             INTEGER PRIMARY KEY,
  project_id     INTEGER NOT NULL REFERENCES projects(id),
  test_category  TEXT NOT NULL DEFAULT 'PROJECT' CHECK (test_category IN ('PROJECT','LAB','FIELD')),
  test_id        INTEGER,
  summary        TEXT NOT NULL,
  recommendation TEXT NOT NULL DEFAULT '',
  interpreted_by INTEGER REFERENCES users(id),
  interpreted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_interp_project ON engineering_interpretations(project_id);
`
  },
  {
    version: 6,
    name: 'quality assurance: append-only approvals table',
    sql: `
CREATE TABLE approvals (
  id                      INTEGER PRIMARY KEY,
  project_id              INTEGER NOT NULL REFERENCES projects(id),
  test_category           TEXT NOT NULL CHECK (test_category IN ('LAB','FIELD')),
  test_id                 INTEGER NOT NULL,
  result_id               INTEGER,
  action                  TEXT NOT NULL CHECK (action IN ('SUBMITTED','REVIEW_STARTED','CORRECTION_REQUESTED','APPROVED','RELEASED','REOPENED')),
  from_status             TEXT NOT NULL,
  to_status               TEXT NOT NULL,
  comments                TEXT NOT NULL DEFAULT '',
  self_approval_exception INTEGER NOT NULL DEFAULT 0 CHECK (self_approval_exception IN (0,1)),
  acted_by                INTEGER NOT NULL REFERENCES users(id),
  acted_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_approvals_project ON approvals(project_id);
CREATE INDEX idx_approvals_target ON approvals(test_category, test_id);

CREATE TRIGGER approvals_no_update BEFORE UPDATE ON approvals
BEGIN SELECT RAISE(ABORT, 'approvals is append-only'); END;
CREATE TRIGGER approvals_no_delete BEFORE DELETE ON approvals
BEGIN SELECT RAISE(ABORT, 'approvals is append-only'); END;
`
  },
  {
    version: 7,
    name: 'reports: reports and immutable report_revisions',
    sql: `
CREATE TABLE reports (
  id               INTEGER PRIMARY KEY,
  project_id       INTEGER NOT NULL REFERENCES projects(id),
  report_kind      TEXT NOT NULL CHECK (report_kind IN ('INDIVIDUAL_LAB','INDIVIDUAL_FIELD','CONSOLIDATED_PROJECT')),
  target_id        INTEGER,
  report_reference TEXT NOT NULL COLLATE NOCASE,
  title            TEXT NOT NULL,
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, report_reference)
);
CREATE INDEX idx_reports_project ON reports(project_id);

CREATE TABLE report_revisions (
  id               INTEGER PRIMARY KEY,
  report_id        INTEGER NOT NULL REFERENCES reports(id),
  revision_no      INTEGER NOT NULL CHECK (revision_no >= 1),
  status           TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','ISSUED','SUPERSEDED')),
  file_name        TEXT NOT NULL,
  stored_name      TEXT NOT NULL UNIQUE,
  size_bytes       INTEGER NOT NULL CHECK (size_bytes >= 0),
  sha256           TEXT NOT NULL,
  prepared_by_name TEXT NOT NULL,
  checked_by_name  TEXT NOT NULL DEFAULT '',
  approved_by_name TEXT NOT NULL DEFAULT '',
  notes            TEXT NOT NULL DEFAULT '',
  generated_by     INTEGER REFERENCES users(id),
  generated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  issued_by        INTEGER REFERENCES users(id),
  issued_at        TEXT,
  UNIQUE (report_id, revision_no)
);
CREATE INDEX idx_report_rev_report ON report_revisions(report_id);

CREATE TRIGGER report_revisions_no_delete BEFORE DELETE ON report_revisions
BEGIN SELECT RAISE(ABORT, 'report_revisions cannot be deleted'); END;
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

    // Seed laboratory test types & verified reference standards (schema v3+)
    const hasLab = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='test_types'").get()
    if (hasLab) {
      const implementedSet = new Set<string>(IMPLEMENTED_LAB_TESTS)
      const insType = db.prepare(
        `INSERT INTO test_types (code, name, category, is_implemented) VALUES (?, ?, ?, ?)
         ON CONFLICT(code) DO UPDATE SET is_implemented = excluded.is_implemented`
      )
      for (const code of LAB_TEST_TYPES) {
        insType.run(code, LAB_TEST_LABELS[code], 'LABORATORY', implementedSet.has(code) ? 1 : 0)
      }
      for (const code of FIELD_TEST_TYPES) {
        insType.run(code, FIELD_TEST_LABELS[code], 'FIELD', 1)
      }

      const standards: [string, 'BS' | 'ASTM' | 'AASHTO' | 'EN' | 'PROJECT', string][] = [
        ['BS EN ISO 17892-4', 'EN', 'Geotechnical investigation and testing — Laboratory testing of soil — Part 4: Determination of particle size distribution'],
        ['BS EN ISO 17892-12', 'EN', 'Geotechnical investigation and testing — Laboratory testing of soil — Part 12: Determination of liquid and plastic limits'],
        ['BS 1377-2', 'BS', 'Methods of test for soils for civil engineering purposes — Classification tests'],
        ['ASTM D2216', 'ASTM', 'Standard Test Methods for Laboratory Determination of Water (Moisture) Content of Soil and Rock by Mass'],
        ['ASTM D6913', 'ASTM', 'Standard Test Methods for Particle-Size Distribution (Gradation) of Soils Using Sieve Analysis'],
        ['ASTM D4318', 'ASTM', 'Standard Test Methods for Liquid Limit, Plastic Limit, and Plasticity Index of Soils'],
        ['BS 1377-4', 'BS', 'Methods of test for soils for civil engineering purposes — Compaction-related tests'],
        ['ASTM D1883', 'ASTM', 'Standard Test Method for California Bearing Ratio (CBR) of Laboratory-Compacted Soils'],
        ['BS EN 12390-3', 'EN', 'Testing hardened concrete — Compressive strength of test specimens'],
        ['BS 1881-116', 'BS', 'Testing concrete — Method for determination of compressive strength of concrete cubes'],
        ['ASTM D698', 'ASTM', 'Standard Test Methods for Laboratory Compaction Characteristics of Soil Using Standard Effort'],
        ['ASTM D1557', 'ASTM', 'Standard Test Methods for Laboratory Compaction Characteristics of Soil Using Modified Effort'],
        ['AASHTO T 180', 'AASHTO', 'Standard Method of Test for Moisture-Density Relations of Soils Using a 4.54-kg (10-lb) Rammer'],
        ['ASTM D854', 'ASTM', 'Standard Test Methods for Specific Gravity of Soil Solids by Water Pycnometer'],
        ['BS 1377-7', 'BS', 'Methods of test for soils for civil engineering purposes — Shear strength tests (total stress)'],
        ['ASTM D2166', 'ASTM', 'Standard Test Method for Unconfined Compressive Strength of Cohesive Soil'],
        ['BS 1377-9', 'BS', 'Methods of test for soils for civil engineering purposes — In-situ tests'],
        ['ASTM D1586', 'ASTM', 'Standard Test Method for Standard Penetration Test (SPT) and Split-Barrel Sampling of Soils'],
        ['ASTM D6951', 'ASTM', 'Standard Test Method for Use of the Dynamic Cone Penetrometer in Shallow Pavement Applications'],
        ['TRL ORN 8', 'PROJECT', 'TRL Overseas Road Note 8 — A User\'s Manual for a Program to Analyse Dynamic Cone Penetrometer Data'],
        ['ASTM D1556', 'ASTM', 'Standard Test Method for Density and Unit Weight of Soil in Place by Sand-Cone Method'],
        ['BS EN 12504-2', 'EN', 'Testing concrete in structures — Non-destructive testing — Determination of rebound number'],
        ['ASTM C805', 'ASTM', 'Standard Test Method for Rebound Number of Hardened Concrete']
      ]
      const insStd = db.prepare('INSERT OR IGNORE INTO standards (code, body, title) VALUES (?, ?, ?)')
      for (const [code, body, title] of standards) insStd.run(code, body, title)

      const stdId = db.prepare('SELECT id FROM standards WHERE code = ?')
      const insEd = db.prepare(
        `INSERT OR IGNORE INTO standard_editions
         (standard_id, test_type_code, edition_year, test_method, units_system, verification_status, reference_notes)
         VALUES (?, ?, ?, ?, 'SI', 'VERIFIED', ?)`
      )
      const editions: [string, string, string, string, string][] = [
        ['BS 1377-2', 'MOISTURE_CONTENT', '2022', 'Determination of natural moisture content (oven-drying)', 'w = (m2 - m3) / (m3 - m1) * 100'],
        ['BS 1377-2', 'MOISTURE_CONTENT', '1990', 'Oven-drying method (105–110 °C)', 'w = (m2 - m3) / (m3 - m1) * 100'],
        ['ASTM D2216', 'MOISTURE_CONTENT', '2019', 'Oven-drying method (110 ± 5 °C)', 'w = (Mcws - Mcds) / (Mcds - Mc) * 100'],
        ['BS EN ISO 17892-4', 'SIEVE_ANALYSIS', '2016', 'Wet / dry sieving method (HEL/TF/1-A)', 'BS EN ISO 17892-4 particle size distribution with wash loss, GM, FM and ISO 14688 fractions'],
        ['BS 1377-2', 'SIEVE_ANALYSIS', '1990', 'Dry / wet sieving method', 'Percentage retained and passing by dry mass'],
        ['ASTM D6913', 'SIEVE_ANALYSIS', '2017', 'Mechanical sieve analysis', 'Composite/single-set sieve gradation'],
        ['BS EN ISO 17892-12', 'ATTERBERG_LIMITS', '2018', 'Cone penetrometer method & linear shrinkage (HEL/TF/1-B)', 'Linear regression of cone penetration (mm) vs moisture (%) at 20 mm; linear shrinkage, PM and SP'],
        ['BS 1377-2', 'ATTERBERG_LIMITS', '1990', 'Casagrande percussion & thread rolling', '4-point flow curve at N = 25 blows'],
        ['ASTM D4318', 'ATTERBERG_LIMITS', '2017e1', 'Multipoint liquid limit & plastic limit', 'Flow curve log-linear regression at N = 25 blows'],
        ['BS 1377-2', 'CBR', '2022', '3-point CBR with proving ring, density & swell (HEL/TF/1-D)', 'Reference loads: 13.24 kN at 2.5 mm, 19.96 kN at 5.0 mm; 62/30 blows (4.5 kg) & 62 blows (2.5 kg)'],
        ['BS 1377-4', 'CBR', '1990', 'Standard plunger (13.2 kN / 20.0 kN)', 'Reference loads: 13.2 kN at 2.5 mm, 20.0 kN at 5.0 mm'],
        ['ASTM D1883', 'CBR', '2021', 'Standard plunger (13.34 kN / 20.02 kN)', 'Reference loads: 13.34 kN (6.9 MPa) at 2.54 mm / 20.02 kN (10.3 MPa) at 5.08 mm'],
        ['BS EN 12390-3', 'CUBE_CRUSHING', '2019', 'Compressive strength of hardened concrete cubes', 'fc = F / Ac (MPa)'],
        ['BS 1881-116', 'CUBE_CRUSHING', '1983', 'Determination of compressive strength of concrete cubes', 'fc = F / Ac (MPa)'],
        ['BS 1377-2', 'PROCTOR', '2022', 'Dry density / moisture content relationship (HEL/TF/1-C)', 'BS 1377: Part 2:2022 or AASHTO T 180 compaction curve (kg/m³ & Mg/m³)'],
        ['AASHTO T 180', 'PROCTOR', '2022', 'Modified effort compaction (4.54 kg rammer)', 'MDD and OMC from dry density vs moisture curve'],
        ['BS 1377-4', 'PROCTOR', '1990', '2.5 kg / 4.5 kg rammer compaction', 'MDD and OMC from dry density vs moisture curve'],
        ['ASTM D698', 'PROCTOR', '2012', 'Standard effort compaction (600 kN-m/m³)', 'MDD and OMC from quadratic curve fit'],
        ['ASTM D1557', 'PROCTOR', '2012', 'Modified effort compaction (2700 kN-m/m³)', 'MDD and OMC from quadratic curve fit'],
        ['BS 1377-2', 'SPECIFIC_GRAVITY', '1990', 'Small/large pycnometer method', 'Gs = (m2 - m1) / ((m4 - m1) - (m3 - m2))'],
        ['ASTM D854', 'SPECIFIC_GRAVITY', '2014', 'Water pycnometer method', 'Specific gravity of soil solids'],
        ['BS 1377-7', 'UCS', '1990', 'Unconfined compression test', 'qu with area correction A = A0 / (1 - strain); cu = qu / 2'],
        ['ASTM D2166', 'UCS', '2016', 'Unconfined compressive strength of cohesive soil', 'qu and su = qu / 2 using right-circular cylinder correction'],
        ['BS 1377-9', 'SPT', '1990', 'Split-barrel sampler (450 mm drive)', 'N = N150-300 + N300-450; 0-150 mm seating drive'],
        ['ASTM D1586', 'SPT', '2018', 'Standard Penetration Test (N and optional N60)', 'N = sum of second and third 150 mm increments; N60 computed only when ER is measured'],
        ['ASTM D6951', 'DCP', '2018', '8 kg Dynamic Cone Penetrometer (60° cone)', 'Penetration index (mm/blow) and optional USACE empirical CBR correlation'],
        ['TRL ORN 8', 'DCP', '1993', '8 kg TRL Dynamic Cone Penetrometer', 'Penetration rate (mm/blow) vs depth profile'],
        ['BS 1377-9', 'FDT', '1990', 'Sand replacement method (pouring cylinder)', 'In-situ dry density and % compaction relative to MDD'],
        ['ASTM D1556', 'FDT', '2015', 'Sand-cone method', 'In-situ wet/dry density using calibrated dry sand'],
        ['BS EN 12504-2', 'REBOUND_HAMMER', '2021', 'Rebound number determination', 'Median rebound number; surface hardness index only'],
        ['ASTM C805', 'REBOUND_HAMMER', '2018', 'Rebound number of hardened concrete', 'Mean rebound number with +/-6 unit outlier check; surface index only']
      ]
      for (const [code, testType, year, method, notes] of editions) {
        const sid = (stdId.get(code) as { id: number }).id
        insEd.run(sid, testType, year, method, notes)
      }

      const hasCalcVer = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='calculation_versions'").get()
      if (hasCalcVer) {
        const insCv = db.prepare(
          `INSERT INTO calculation_versions (module_code, version, description) VALUES (?, ?, ?)
           ON CONFLICT(module_code) DO UPDATE SET version = excluded.version, description = excluded.description`
        )
        insCv.run('lab-engine', '1.0.0', 'Sieve, Atterberg, CBR, Proctor, Moisture, Specific Gravity, UCS, Cube Crushing')
        insCv.run('field-engine', '1.0.0', 'SPT, DCP, Sand Replacement FDT, Rebound Hammer')
        insCv.run('uscs-classifier', '1.0.0', 'ASTM D2487 combined Sieve Analysis + Atterberg Limits USCS classification')
      }
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
