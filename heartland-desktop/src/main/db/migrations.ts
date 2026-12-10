import type { Db } from './database'
import { PERMISSIONS, ROLES, ROLE_DEFAULTS, ROLE_LABELS } from '@shared/permissions'
import { IMPLEMENTED_LAB_TESTS, LAB_TEST_LABELS, LAB_TEST_SUBCATEGORIES, LAB_TEST_TYPES } from '@shared/lab'
import { FIELD_TEST_LABELS, FIELD_TEST_TYPES } from '@shared/field'
import { seedQmsReferenceData } from './qmsSeed'
import { seedHelInventoryData } from './inventorySeed'
import { seedEnvMonitoringData } from './environmentSeed'
import { seedBalanceVerificationData } from './balanceSeed'
import { seedEquipVerificationData } from './equipVerificationSeed'

export interface Migration {
  version: number
  name: string
  sql: string
  disableForeignKeys?: boolean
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
  },
  {
    version: 8,
    name: 'aggregate testing sub-categories and standard metadata',
    sql: `
ALTER TABLE test_types ADD COLUMN sub_category TEXT NOT NULL DEFAULT 'SOIL_CONCRETE'
  CHECK (sub_category IN ('SOIL_CONCRETE','FINE_AGGREGATE','COARSE_AGGREGATE','FIELD'));
ALTER TABLE standard_editions ADD COLUMN apparatus_notes TEXT NOT NULL DEFAULT '';
ALTER TABLE standard_editions ADD COLUMN specimen_prep_notes TEXT NOT NULL DEFAULT '';
`
  },
  {
    version: 9,
    name: 'quality & compliance phase 1: frameworks, requirements, controlled documents, equipment QMS, evidence repository',
    sql: `
CREATE TABLE compliance_frameworks (
  id            INTEGER PRIMARY KEY,
  code          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  edition       TEXT NOT NULL DEFAULT '',
  kind          TEXT NOT NULL CHECK (kind IN ('ACCREDITATION','RECOGNITION','TECHNICAL_STANDARD','REGULATORY','CONTRACTUAL')),
  authority     TEXT NOT NULL DEFAULT '',
  description   TEXT NOT NULL DEFAULT '',
  scope_notes   TEXT NOT NULL DEFAULT '',
  is_applicable INTEGER NOT NULL DEFAULT 1 CHECK (is_applicable IN (0,1)),
  is_system     INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0,1)),
  created_by    INTEGER REFERENCES users(id),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE compliance_requirements (
  id                         INTEGER PRIMARY KEY,
  framework_id               INTEGER NOT NULL REFERENCES compliance_frameworks(id) ON DELETE CASCADE,
  requirement_code           TEXT NOT NULL COLLATE NOCASE,
  clause_group               TEXT NOT NULL,
  clause_ref                 TEXT NOT NULL,
  title                      TEXT NOT NULL,
  description                TEXT NOT NULL DEFAULT '',
  applicable_scope           TEXT NOT NULL DEFAULT 'All testing activities',
  applicable_test_categories TEXT NOT NULL DEFAULT '[]',
  required_evidence          TEXT NOT NULL DEFAULT '',
  responsible_department     TEXT NOT NULL DEFAULT '',
  responsible_user_id        INTEGER REFERENCES users(id),
  implementation_status      TEXT NOT NULL DEFAULT 'NOT_ASSESSED'
                             CHECK (implementation_status IN ('NOT_ASSESSED','NONCOMPLIANT','PARTIALLY_COMPLIANT','COMPLIANT','NOT_APPLICABLE')),
  effectiveness_status       TEXT NOT NULL DEFAULT 'UNVERIFIED'
                             CHECK (effectiveness_status IN ('UNVERIFIED','INTERNALLY_VERIFIED','EXTERNALLY_VERIFIED')),
  formal_assessment_outcome  TEXT NOT NULL DEFAULT 'NOT_ASSESSED'
                             CHECK (formal_assessment_outcome IN ('NOT_ASSESSED','CONFORMING','OBSERVATION','MINOR_NC','MAJOR_NC')),
  assessment_notes           TEXT NOT NULL DEFAULT '',
  identified_gaps            TEXT NOT NULL DEFAULT '',
  corrective_action_summary  TEXT NOT NULL DEFAULT '',
  last_assessment_date       TEXT,
  review_date                TEXT,
  updated_by                 INTEGER REFERENCES users(id),
  created_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (framework_id, requirement_code)
);
CREATE INDEX idx_req_framework ON compliance_requirements(framework_id);
CREATE INDEX idx_req_group ON compliance_requirements(clause_group);
CREATE INDEX idx_req_status ON compliance_requirements(implementation_status);

CREATE TABLE qms_documents (
  id                      INTEGER PRIMARY KEY,
  document_number         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  title                   TEXT NOT NULL,
  category                TEXT NOT NULL CHECK (category IN (
    'QUALITY_MANUAL','QUALITY_POLICY','SOP','WORK_INSTRUCTION','TESTING_PROCEDURE',
    'EQUIPMENT_OPERATING','EQUIPMENT_MAINTENANCE','CALIBRATION_VERIFICATION',
    'SAMPLING_PROCEDURE','SAFETY_PROCEDURE','FORM_TEMPLATE','RISK_ASSESSMENT',
    'INTERNAL_AUDIT_PROCEDURE','OTHER'
  )),
  department              TEXT NOT NULL DEFAULT 'Quality',
  owner_user_id           INTEGER REFERENCES users(id),
  distribution_scope      TEXT NOT NULL DEFAULT 'ALL_STAFF'
                          CHECK (distribution_scope IN ('ALL_STAFF','ENGINEERS_AND_MANAGERS','TECHNICIANS','DIRECTORS_ONLY')),
  related_test_types      TEXT NOT NULL DEFAULT '[]',
  related_requirement_ids TEXT NOT NULL DEFAULT '[]',
  is_active               INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_by              INTEGER REFERENCES users(id),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_qms_docs_cat ON qms_documents(category);

CREATE TABLE qms_document_revisions (
  id                 INTEGER PRIMARY KEY,
  document_id        INTEGER NOT NULL REFERENCES qms_documents(id),
  revision_no        INTEGER NOT NULL CHECK (revision_no >= 1),
  version_label      TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'DRAFT'
                     CHECK (status IN ('DRAFT','SUBMITTED_FOR_REVIEW','REVIEWED','APPROVED','PUBLISHED','SUPERSEDED','WITHDRAWN')),
  effective_date     TEXT,
  review_date        TEXT,
  change_description TEXT NOT NULL DEFAULT '',
  file_name          TEXT,
  stored_name        TEXT UNIQUE,
  mime_type          TEXT,
  size_bytes         INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256             TEXT,
  prepared_by        INTEGER REFERENCES users(id),
  prepared_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reviewed_by        INTEGER REFERENCES users(id),
  reviewed_at        TEXT,
  approved_by        INTEGER REFERENCES users(id),
  approved_at        TEXT,
  published_by       INTEGER REFERENCES users(id),
  published_at       TEXT,
  withdrawn_by       INTEGER REFERENCES users(id),
  withdrawn_at       TEXT,
  UNIQUE (document_id, revision_no)
);
CREATE INDEX idx_qms_rev_doc ON qms_document_revisions(document_id);
CREATE INDEX idx_qms_rev_status ON qms_document_revisions(status);

CREATE TRIGGER qms_document_revisions_no_delete BEFORE DELETE ON qms_document_revisions
BEGIN SELECT RAISE(ABORT, 'qms_document_revisions cannot be deleted'); END;

CREATE TABLE qms_document_acknowledgements (
  id              INTEGER PRIMARY KEY,
  revision_id     INTEGER NOT NULL REFERENCES qms_document_revisions(id),
  user_id         INTEGER NOT NULL REFERENCES users(id),
  acknowledged_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  notes           TEXT NOT NULL DEFAULT '',
  UNIQUE (revision_id, user_id)
);
CREATE INDEX idx_qms_ack_rev ON qms_document_acknowledgements(revision_id);

CREATE TRIGGER qms_doc_ack_no_update BEFORE UPDATE ON qms_document_acknowledgements
BEGIN SELECT RAISE(ABORT, 'qms_document_acknowledgements is append-only'); END;
CREATE TRIGGER qms_doc_ack_no_delete BEFORE DELETE ON qms_document_acknowledgements
BEGIN SELECT RAISE(ABORT, 'qms_document_acknowledgements is append-only'); END;

CREATE TABLE equipment (
  id                            INTEGER PRIMARY KEY,
  equipment_code                TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name                          TEXT NOT NULL,
  category                      TEXT NOT NULL CHECK (category IN (
    'COMPRESSION_MACHINE','WEIGHING_BALANCE','SIEVES','DRYING_OVEN','CBR_APPARATUS',
    'COMPACTION_EQUIPMENT','PROCTOR_MOULD','PENETROMETER','CONCRETE_TESTING',
    'ENVIRONMENTAL_MONITORING','FIELD_TESTING','OTHER'
  )),
  manufacturer                  TEXT NOT NULL DEFAULT '',
  model                         TEXT NOT NULL DEFAULT '',
  serial_number                 TEXT NOT NULL DEFAULT '',
  location                      TEXT NOT NULL DEFAULT '',
  responsible_user_id           INTEGER REFERENCES users(id),
  date_acquired                 TEXT,
  commissioning_date            TEXT,
  measurement_range             TEXT NOT NULL DEFAULT '',
  accuracy_spec                 TEXT NOT NULL DEFAULT '',
  calibration_interval_days     INTEGER CHECK (calibration_interval_days IS NULL OR calibration_interval_days > 0),
  last_calibration_date         TEXT,
  next_calibration_date         TEXT,
  verification_interval_days    INTEGER CHECK (verification_interval_days IS NULL OR verification_interval_days > 0),
  last_verification_date        TEXT,
  next_verification_date        TEXT,
  maintenance_interval_days     INTEGER CHECK (maintenance_interval_days IS NULL OR maintenance_interval_days > 0),
  next_maintenance_date         TEXT,
  condition                     TEXT NOT NULL DEFAULT 'GOOD' CHECK (condition IN ('GOOD','FAIR','DEGRADED','FAULTY')),
  status                        TEXT NOT NULL DEFAULT 'IN_SERVICE'
                                CHECK (status IN ('IN_SERVICE','CALIBRATION_DUE','OUT_OF_SERVICE','UNDER_MAINTENANCE','RETIRED')),
  restriction_mode              TEXT NOT NULL DEFAULT 'WARN' CHECK (restriction_mode IN ('WARN','BLOCK')),
  operating_instructions_doc_id INTEGER REFERENCES qms_documents(id),
  applicable_test_types         TEXT NOT NULL DEFAULT '[]',
  notes                         TEXT NOT NULL DEFAULT '',
  created_by                    INTEGER REFERENCES users(id),
  created_at                    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_equipment_status ON equipment(status);
CREATE INDEX idx_equipment_cal_due ON equipment(next_calibration_date);

CREATE TABLE equipment_calibrations (
  id                 INTEGER PRIMARY KEY,
  equipment_id       INTEGER NOT NULL REFERENCES equipment(id),
  calibration_date   TEXT NOT NULL,
  due_date           TEXT,
  provider           TEXT NOT NULL,
  certificate_number TEXT NOT NULL,
  traceability_notes TEXT NOT NULL DEFAULT '',
  uncertainty_notes  TEXT NOT NULL DEFAULT '',
  result             TEXT NOT NULL CHECK (result IN ('PASS','PASS_WITH_ADJUSTMENT','FAIL')),
  file_name          TEXT,
  stored_name        TEXT UNIQUE,
  mime_type          TEXT,
  size_bytes         INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256             TEXT,
  recorded_by        INTEGER REFERENCES users(id),
  recorded_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_eq_cal_eq ON equipment_calibrations(equipment_id);

CREATE TABLE equipment_verifications (
  id                 INTEGER PRIMARY KEY,
  equipment_id       INTEGER NOT NULL REFERENCES equipment(id),
  verification_date  TEXT NOT NULL,
  next_due_date      TEXT,
  method_reference   TEXT NOT NULL,
  reference_standard TEXT NOT NULL DEFAULT '',
  result             TEXT NOT NULL CHECK (result IN ('PASS','FAIL')),
  notes              TEXT NOT NULL DEFAULT '',
  performed_by       INTEGER REFERENCES users(id),
  recorded_by        INTEGER REFERENCES users(id),
  recorded_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_eq_ver_eq ON equipment_verifications(equipment_id);

CREATE TABLE equipment_maintenance (
  id               INTEGER PRIMARY KEY,
  equipment_id     INTEGER NOT NULL REFERENCES equipment(id),
  maintenance_type TEXT NOT NULL CHECK (maintenance_type IN ('PREVENTIVE','CORRECTIVE','SERVICING')),
  maintenance_date TEXT NOT NULL,
  next_due_date    TEXT,
  performed_by     TEXT NOT NULL,
  description      TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED','OPEN')),
  recorded_by      INTEGER REFERENCES users(id),
  recorded_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_eq_maint_eq ON equipment_maintenance(equipment_id);

CREATE TABLE equipment_incidents (
  id                      INTEGER PRIMARY KEY,
  equipment_id            INTEGER NOT NULL REFERENCES equipment(id),
  reported_date           TEXT NOT NULL,
  description             TEXT NOT NULL,
  taken_out_of_service    INTEGER NOT NULL DEFAULT 1 CHECK (taken_out_of_service IN (0,1)),
  affected_from_date      TEXT,
  affected_to_date        TEXT,
  impact_review_status    TEXT NOT NULL DEFAULT 'PENDING_REVIEW'
                          CHECK (impact_review_status IN ('PENDING_REVIEW','NO_IMPACT','RETEST_REQUIRED','CLOSED')),
  impact_assessment_notes TEXT NOT NULL DEFAULT '',
  reviewed_by             INTEGER REFERENCES users(id),
  reviewed_at             TEXT,
  reported_by             INTEGER REFERENCES users(id),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_eq_inc_eq ON equipment_incidents(equipment_id);

CREATE TABLE lab_test_equipment (
  id           INTEGER PRIMARY KEY,
  lab_test_id  INTEGER NOT NULL REFERENCES laboratory_tests(id) ON DELETE CASCADE,
  equipment_id INTEGER NOT NULL REFERENCES equipment(id),
  recorded_by  INTEGER REFERENCES users(id),
  recorded_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (lab_test_id, equipment_id)
);
CREATE INDEX idx_lte_test ON lab_test_equipment(lab_test_id);
CREATE INDEX idx_lte_eq ON lab_test_equipment(equipment_id);

CREATE TABLE qms_evidence (
  id                    INTEGER PRIMARY KEY,
  evidence_code         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  title                 TEXT NOT NULL,
  category              TEXT NOT NULL CHECK (category IN (
    'CALIBRATION_CERTIFICATE','CONTROLLED_DOCUMENT','TRAINING_RECORD','QC_RECORD',
    'AUDIT_EVIDENCE','EQUIPMENT_VERIFICATION','FACILITY_RECORD','EXTERNAL_ASSESSMENT',
    'MANAGEMENT_RECORD','OTHER'
  )),
  owner_user_id         INTEGER REFERENCES users(id),
  approval_status       TEXT NOT NULL DEFAULT 'APPROVED' CHECK (approval_status IN ('DRAFT','APPROVED','EXPIRED','ARCHIVED')),
  effective_date        TEXT,
  review_date           TEXT,
  version_label         TEXT NOT NULL DEFAULT '1.0',
  notes                 TEXT NOT NULL DEFAULT '',
  linked_document_id    INTEGER REFERENCES qms_documents(id),
  linked_calibration_id INTEGER REFERENCES equipment_calibrations(id),
  file_name             TEXT,
  stored_name           TEXT UNIQUE,
  mime_type             TEXT,
  size_bytes            INTEGER CHECK (size_bytes IS NULL OR size_bytes >= 0),
  sha256                TEXT,
  uploaded_by           INTEGER REFERENCES users(id),
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE qms_evidence_links (
  id          INTEGER PRIMARY KEY,
  evidence_id INTEGER NOT NULL REFERENCES qms_evidence(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('REQUIREMENT','EQUIPMENT','TEST_TYPE')),
  target_id   INTEGER,
  target_code TEXT NOT NULL DEFAULT '',
  linked_by   INTEGER REFERENCES users(id),
  linked_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (evidence_id, target_type, target_id, target_code)
);
CREATE INDEX idx_qms_ev_link_ev ON qms_evidence_links(evidence_id);
CREATE INDEX idx_qms_ev_link_target ON qms_evidence_links(target_type, target_id);
`
  },
  {
    version: 10,
    name: 'inventory_register_and_stock_movements',
    sql: `
CREATE TABLE inventory_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  register_type TEXT NOT NULL CHECK (register_type IN ('EQUIPMENT','STATIONERY','OFFICE_EQUIPMENT')),
  item_no TEXT NOT NULL,
  item_name TEXT NOT NULL,
  code TEXT,
  model TEXT,
  serial_no TEXT,
  capacity_range TEXT,
  supplier TEXT,
  manufacturer TEXT,
  unit TEXT NOT NULL DEFAULT 'PC',
  previous_qty REAL NOT NULL DEFAULT 0 CHECK (previous_qty >= 0),
  current_qty REAL NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  reorder_level REAL NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  calibration_date TEXT,
  next_calibration_date TEXT,
  location TEXT,
  condition TEXT,
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (
    status IN (
      'AVAILABLE',
      'IN_USE',
      'LOW_STOCK',
      'OUT_OF_STOCK',
      'MAINTENANCE_DUE',
      'CALIBRATION_DUE',
      'DAMAGED',
      'DISPOSED'
    )
  ),
  remarks TEXT,
  linked_equipment_id INTEGER REFERENCES equipment(id) ON DELETE SET NULL,
  doc_no TEXT NOT NULL DEFAULT 'HEL/EI/31',
  issue_no TEXT NOT NULL DEFAULT '1',
  effective_date TEXT,
  revision_date TEXT,
  last_counted_at TEXT,
  last_counted_by INTEGER REFERENCES users(id),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_inv_register_arch ON inventory_items(register_type, archived);
CREATE INDEX idx_inv_status ON inventory_items(status);
CREATE INDEX idx_inv_code ON inventory_items(code);
CREATE INDEX idx_inv_linked_eq ON inventory_items(linked_equipment_id);

CREATE TABLE inventory_stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('RECEIPT','ISSUE','RETURN','AUDIT_ADJUSTMENT','TRANSFER','DAMAGED_WRITE_OFF')
  ),
  delta_qty REAL NOT NULL,
  previous_qty REAL NOT NULL,
  new_qty REAL NOT NULL CHECK (new_qty >= 0),
  reference_no TEXT,
  location_to TEXT,
  reason TEXT NOT NULL,
  performed_by INTEGER NOT NULL REFERENCES users(id),
  performed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_inv_mov_item ON inventory_stock_movements(inventory_item_id, performed_at);

CREATE TRIGGER inventory_stock_movements_no_update BEFORE UPDATE ON inventory_stock_movements
BEGIN
  SELECT RAISE(ABORT, 'inventory_stock_movements is append-only');
END;
CREATE TRIGGER inventory_stock_movements_no_delete BEFORE DELETE ON inventory_stock_movements
BEGIN
  SELECT RAISE(ABORT, 'inventory_stock_movements is append-only');
END;
`
  },
  {
    version: 11,
    name: 'env_temperature_humidity_monitoring',
    sql: `
CREATE TABLE env_monitoring_sheets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  year_month TEXT NOT NULL,
  location_name TEXT NOT NULL DEFAULT 'MAIN LABORATORY',
  equipment_code TEXT,
  doc_no TEXT NOT NULL DEFAULT 'HEL/F/20a',
  issue_no TEXT NOT NULL DEFAULT '3',
  rev_no TEXT NOT NULL DEFAULT '2',
  effective_date TEXT,
  revision_date TEXT,
  temp_min_c REAL NOT NULL DEFAULT 18,
  temp_max_c REAL NOT NULL DEFAULT 30,
  humidity_min_pct REAL NOT NULL DEFAULT 40,
  humidity_max_pct REAL NOT NULL DEFAULT 85,
  acceptance_remarks TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWED', 'APPROVED')),
  reviewed_by INTEGER REFERENCES users(id),
  reviewed_by_name TEXT,
  reviewed_at TEXT,
  approved_by INTEGER REFERENCES users(id),
  approved_by_name TEXT,
  approved_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (year_month, location_name)
);
CREATE INDEX idx_env_sheets_ym ON env_monitoring_sheets(year_month);

CREATE TABLE env_monitoring_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id INTEGER NOT NULL REFERENCES env_monitoring_sheets(id) ON DELETE CASCADE,
  reading_date TEXT NOT NULL,
  temp_0900 REAL,
  humidity_0900 REAL,
  temp_1530 REAL,
  humidity_1530 REAL,
  min_temp REAL,
  min_humidity REAL,
  max_temp REAL,
  max_humidity REAL,
  remarks TEXT,
  recorded_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (sheet_id, reading_date)
);
CREATE INDEX idx_env_readings_sheet ON env_monitoring_readings(sheet_id, reading_date);
`
  },
  {
    version: 12,
    name: 'balance_verification_control_cards',
    sql: `
CREATE TABLE balance_verification_sheets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  balance_name TEXT NOT NULL,
  equipment_code TEXT,
  calibration_mass_g REAL NOT NULL,
  year_month TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'g',
  active_masses_json TEXT NOT NULL,
  nominal_total_g REAL NOT NULL,
  doc_no TEXT NOT NULL DEFAULT 'HEL/F/15 C',
  issue_no TEXT NOT NULL DEFAULT '2',
  rev_no TEXT NOT NULL DEFAULT '1',
  effective_date TEXT,
  revision_date TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'REVIEWED', 'APPROVED')),
  prepared_by INTEGER REFERENCES users(id),
  prepared_by_name TEXT,
  prepared_at TEXT,
  approved_by INTEGER REFERENCES users(id),
  approved_by_name TEXT,
  approved_at TEXT,
  remarks TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (balance_name, year_month)
);
CREATE INDEX idx_bal_sheets_ym ON balance_verification_sheets(balance_name, year_month);

CREATE TABLE balance_verification_readings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id INTEGER NOT NULL REFERENCES balance_verification_sheets(id) ON DELETE CASCADE,
  reading_date TEXT NOT NULL,
  reading_time TEXT,
  temp_c REAL,
  initial_reading REAL NOT NULL DEFAULT 0,
  mass_50 REAL,
  mass_100 REAL,
  mass_200 REAL,
  mass_2000 REAL,
  mass_5000 REAL,
  total_g REAL,
  remarks TEXT,
  recorded_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (sheet_id, reading_date)
);
CREATE INDEX idx_bal_readings_sheet ON balance_verification_readings(sheet_id, reading_date);
`
  },
  {
    version: 13,
    name: 'equipment_dimensional_verification',
    sql: `
CREATE TABLE equip_verification_sheets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  apparatus_type TEXT NOT NULL,
  sheet_group TEXT NOT NULL,
  equipment_code TEXT NOT NULL,
  verification_date TEXT NOT NULL,
  verified_by_name TEXT,
  doc_no TEXT NOT NULL DEFAULT 'HEL/F/15d',
  issue_no TEXT NOT NULL DEFAULT '2',
  rev_no TEXT NOT NULL DEFAULT '1',
  effective_date TEXT,
  revision_date TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'APPROVED')),
  remarks TEXT NOT NULL DEFAULT '',
  approved_by INTEGER REFERENCES users(id),
  approved_by_name TEXT,
  approved_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (equipment_code, verification_date)
);
CREATE INDEX idx_ev_sheets_type ON equip_verification_sheets(apparatus_type, sheet_group);

CREATE TABLE equip_verification_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sheet_id INTEGER NOT NULL REFERENCES equip_verification_sheets(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL,
  component_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'mm',
  measured_value REAL,
  recommended_spec TEXT NOT NULL DEFAULT '',
  min_limit REAL,
  max_limit REAL,
  secondary_measured REAL,
  secondary_recommended TEXT,
  secondary_min REAL,
  secondary_max REAL,
  remarks TEXT,
  updated_by INTEGER REFERENCES users(id),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_ev_items_sheet ON equip_verification_items(sheet_id, sort_order);
`
  },
  {
    version: 14,
    name: 'project_centric_workflow_and_isolation',
    sql: `
CREATE TABLE organizations (
  id         INTEGER PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name       TEXT NOT NULL,
  is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE laboratories (
  id              INTEGER PRIMARY KEY,
  organization_id INTEGER NOT NULL REFERENCES organizations(id),
  code            TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name            TEXT NOT NULL,
  is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT OR IGNORE INTO organizations (id, code, name) VALUES (1, 'HEARTLAND', 'Heartland Engineering Laboratories');
INSERT OR IGNORE INTO laboratories (id, organization_id, code, name) VALUES (1, 1, 'HEL-MAIN', 'Heartland Main Laboratory');

ALTER TABLE users ADD COLUMN organization_id INTEGER NOT NULL DEFAULT 1 CHECK (organization_id > 0);
ALTER TABLE users ADD COLUMN laboratory_id INTEGER NOT NULL DEFAULT 1 CHECK (laboratory_id > 0);

ALTER TABLE projects ADD COLUMN organization_id INTEGER NOT NULL DEFAULT 1 CHECK (organization_id > 0);
ALTER TABLE projects ADD COLUMN laboratory_id INTEGER NOT NULL DEFAULT 1 CHECK (laboratory_id > 0);
ALTER TABLE projects ADD COLUMN scope_of_work TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN client_requirements TEXT NOT NULL DEFAULT '';
ALTER TABLE projects ADD COLUMN applicable_standards_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE projects ADD COLUMN testing_schedule_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE projects ADD COLUMN project_specifications TEXT NOT NULL DEFAULT '';
CREATE INDEX idx_projects_org_lab ON projects(organization_id, laboratory_id);

ALTER TABLE samples ADD COLUMN origin_field_test_id INTEGER REFERENCES field_tests(id) ON DELETE SET NULL;
ALTER TABLE samples ADD COLUMN received_at TEXT;
ALTER TABLE samples ADD COLUMN received_by_id INTEGER REFERENCES users(id);
ALTER TABLE samples ADD COLUMN assigned_lab_user_id INTEGER REFERENCES users(id);
CREATE INDEX idx_samples_origin_ft ON samples(origin_field_test_id);

CREATE TABLE project_workflows (
  id              INTEGER PRIMARY KEY,
  project_id      INTEGER NOT NULL UNIQUE REFERENCES projects(id) ON DELETE CASCADE,
  organization_id INTEGER NOT NULL DEFAULT 1 REFERENCES organizations(id),
  laboratory_id   INTEGER NOT NULL DEFAULT 1 REFERENCES laboratories(id),
  template_type   TEXT NOT NULL,
  version         INTEGER NOT NULL DEFAULT 1,
  status          TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED','ARCHIVED')),
  sync_uuid       TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE workflow_stages (
  id           INTEGER PRIMARY KEY,
  workflow_id  INTEGER NOT NULL REFERENCES project_workflows(id) ON DELETE CASCADE,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  stage_number INTEGER NOT NULL CHECK (stage_number BETWEEN 1 AND 7),
  stage_key    TEXT NOT NULL CHECK (stage_key IN (
                 'PROJECT_SETUP','FIELD_INVESTIGATIONS','SAMPLE_COLLECTION',
                 'LABORATORY_TESTING','QUALITY_ASSURANCE','ENGINEERING_ANALYSIS','FINAL_REPORT'
               )),
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  is_enabled   INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0,1)),
  sort_order   INTEGER NOT NULL,
  sync_uuid    TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (workflow_id, stage_key),
  UNIQUE (workflow_id, stage_number)
);
CREATE INDEX idx_wf_stages_proj ON workflow_stages(project_id, sort_order);

CREATE TABLE project_activities (
  id                      INTEGER PRIMARY KEY,
  workflow_id             INTEGER NOT NULL REFERENCES project_workflows(id) ON DELETE CASCADE,
  stage_id                INTEGER NOT NULL REFERENCES workflow_stages(id) ON DELETE CASCADE,
  project_id              INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  organization_id         INTEGER NOT NULL DEFAULT 1 REFERENCES organizations(id),
  laboratory_id           INTEGER NOT NULL DEFAULT 1 REFERENCES laboratories(id),
  activity_code           TEXT NOT NULL,
  name                    TEXT NOT NULL,
  description             TEXT NOT NULL DEFAULT '',
  category                TEXT NOT NULL CHECK (category IN ('SETUP','FIELD','SAMPLING','LABORATORY','QA','ANALYSIS','REPORTING')),
  test_type_code          TEXT,
  standard_edition_id     INTEGER REFERENCES standard_editions(id),
  standard_label          TEXT NOT NULL DEFAULT '',
  assigned_technician_id  INTEGER REFERENCES users(id),
  responsible_engineer_id INTEGER REFERENCES users(id),
  location_id             INTEGER REFERENCES locations(id) ON DELETE SET NULL,
  borehole_id             INTEGER REFERENCES boreholes(id) ON DELETE SET NULL,
  field_test_id           INTEGER REFERENCES field_tests(id) ON DELETE SET NULL,
  sample_id               INTEGER REFERENCES samples(id) ON DELETE SET NULL,
  lab_test_id             INTEGER REFERENCES laboratory_tests(id) ON DELETE SET NULL,
  report_id               INTEGER REFERENCES reports(id) ON DELETE SET NULL,
  start_date              TEXT,
  due_date                TEXT,
  priority                TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  status                  TEXT NOT NULL DEFAULT 'NOT_STARTED'
                          CHECK (status IN ('NOT_STARTED','ASSIGNED','IN_PROGRESS','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED')),
  observations            TEXT NOT NULL DEFAULT '',
  results_summary         TEXT NOT NULL DEFAULT '',
  rejection_reason        TEXT NOT NULL DEFAULT '',
  sort_order              INTEGER NOT NULL DEFAULT 0,
  is_auto_generated       INTEGER NOT NULL DEFAULT 1 CHECK (is_auto_generated IN (0,1)),
  sync_uuid               TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  created_by              INTEGER REFERENCES users(id),
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, activity_code)
);
CREATE INDEX idx_proj_act_stage ON project_activities(project_id, stage_id, sort_order);
CREATE INDEX idx_proj_act_status ON project_activities(status);
CREATE INDEX idx_proj_act_ft ON project_activities(field_test_id);
CREATE INDEX idx_proj_act_sample ON project_activities(sample_id);
CREATE INDEX idx_proj_act_lt ON project_activities(lab_test_id);

CREATE TABLE activity_dependencies (
  id                     INTEGER PRIMARY KEY,
  project_id             INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  activity_id            INTEGER NOT NULL REFERENCES project_activities(id) ON DELETE CASCADE,
  depends_on_activity_id INTEGER NOT NULL REFERENCES project_activities(id) ON DELETE CASCADE,
  dependency_type        TEXT NOT NULL DEFAULT 'FINISH_TO_START'
                         CHECK (dependency_type IN ('FINISH_TO_START','SAMPLE_REGISTERED','FIELD_COMPLETED')),
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (activity_id, depends_on_activity_id),
  CHECK (activity_id <> depends_on_activity_id)
);
CREATE INDEX idx_act_dep_act ON activity_dependencies(activity_id);
CREATE INDEX idx_act_dep_on ON activity_dependencies(depends_on_activity_id);

CREATE TABLE activity_attachments (
  activity_id   INTEGER NOT NULL REFERENCES project_activities(id) ON DELETE CASCADE,
  attachment_id INTEGER NOT NULL REFERENCES attachments(id) ON DELETE CASCADE,
  linked_by     INTEGER REFERENCES users(id),
  linked_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (activity_id, attachment_id)
);

CREATE TABLE activity_reviews (
  id               INTEGER PRIMARY KEY,
  project_id       INTEGER NOT NULL,
  activity_id      INTEGER NOT NULL,
  action           TEXT NOT NULL CHECK (action IN ('SUBMITTED','REVIEW_STARTED','APPROVED','REJECTED','REOPENED')),
  from_status      TEXT NOT NULL,
  to_status        TEXT NOT NULL,
  comments         TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT NOT NULL DEFAULT '',
  acted_by         INTEGER NOT NULL REFERENCES users(id),
  acted_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_act_rev_act ON activity_reviews(activity_id);

CREATE TRIGGER activity_reviews_no_update BEFORE UPDATE ON activity_reviews
BEGIN SELECT RAISE(ABORT, 'activity_reviews is append-only'); END;
CREATE TRIGGER activity_reviews_no_delete BEFORE DELETE ON activity_reviews
BEGIN SELECT RAISE(ABORT, 'activity_reviews is append-only'); END;

CREATE TABLE workflow_history (
  id           INTEGER PRIMARY KEY,
  project_id   INTEGER NOT NULL,
  workflow_id  INTEGER NOT NULL,
  activity_id  INTEGER,
  event_type   TEXT NOT NULL,
  from_status  TEXT,
  to_status    TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  acted_by     INTEGER REFERENCES users(id),
  acted_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_wf_hist_proj ON workflow_history(project_id, acted_at);

CREATE TRIGGER workflow_history_no_update BEFORE UPDATE ON workflow_history
BEGIN SELECT RAISE(ABORT, 'workflow_history is append-only'); END;
CREATE TRIGGER workflow_history_no_delete BEFORE DELETE ON workflow_history
BEGIN SELECT RAISE(ABORT, 'workflow_history is append-only'); END;

CREATE TABLE sync_outbox (
  id              INTEGER PRIMARY KEY,
  outbox_uuid     TEXT NOT NULL UNIQUE DEFAULT (lower(hex(randomblob(16)))),
  organization_id INTEGER NOT NULL DEFAULT 1 REFERENCES organizations(id),
  laboratory_id   INTEGER NOT NULL DEFAULT 1 REFERENCES laboratories(id),
  project_id      INTEGER,
  entity_type     TEXT NOT NULL,
  entity_id       TEXT NOT NULL,
  operation       TEXT NOT NULL CHECK (operation IN ('CREATE','UPDATE','DELETE','TRANSITION')),
  payload_json    TEXT NOT NULL,
  sync_status     TEXT NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING','EXPORTED','SYNCED','FAILED')),
  attempts        INTEGER NOT NULL DEFAULT 0,
  last_error      TEXT,
  created_by      INTEGER REFERENCES users(id),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  synced_at       TEXT
);
CREATE INDEX idx_sync_outbox_scope ON sync_outbox(organization_id, laboratory_id, sync_status, id);
`
  },
  {
    version: 15,
    name: 'separate_concrete_from_soil_subcategories',
    disableForeignKeys: true,
    sql: `
CREATE TABLE test_types_new (
  id             INTEGER PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  category       TEXT NOT NULL CHECK (category IN ('LABORATORY','FIELD')),
  is_implemented INTEGER NOT NULL DEFAULT 0 CHECK (is_implemented IN (0,1)),
  sub_category   TEXT NOT NULL DEFAULT 'SOIL'
                 CHECK (sub_category IN ('SOIL','CONCRETE','FINE_AGGREGATE','COARSE_AGGREGATE','FIELD'))
);

INSERT INTO test_types_new (id, code, name, category, is_implemented, sub_category)
SELECT id, code, name, category, is_implemented,
  CASE
    WHEN code = 'CUBE_CRUSHING' THEN 'CONCRETE'
    WHEN sub_category = 'SOIL_CONCRETE' THEN 'SOIL'
    ELSE sub_category
  END
FROM test_types;

DROP TABLE test_types;
ALTER TABLE test_types_new RENAME TO test_types;
`
  },
  {
    version: 16,
    name: 'auto_updates_history_and_migration_tracking',
    disableForeignKeys: true,
    sql: `
CREATE TABLE backup_records_new (
  id          INTEGER PRIMARY KEY,
  file_name   TEXT NOT NULL,
  file_path   TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL,
  sha256      TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('MANUAL','AUTOMATIC','PRE_RESTORE','PRE_MIGRATION','PRE_UPDATE')),
  status      TEXT NOT NULL CHECK (status IN ('VERIFIED','FAILED')),
  note        TEXT,
  created_by  TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

INSERT INTO backup_records_new (id, file_name, file_path, size_bytes, sha256, kind, status, note, created_by, created_at)
SELECT id, file_name, file_path, size_bytes, sha256, kind, status, note, created_by, created_at
FROM backup_records;

DROP TABLE backup_records;
ALTER TABLE backup_records_new RENAME TO backup_records;
CREATE INDEX idx_backup_created ON backup_records(created_at);

CREATE TABLE schema_migration_runs (
  id            INTEGER PRIMARY KEY,
  from_version  INTEGER NOT NULL,
  to_version    INTEGER NOT NULL,
  app_version   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL CHECK (status IN ('SUCCEEDED','FAILED','ROLLED_BACK')),
  backup_path   TEXT,
  backup_sha256 TEXT,
  integrity_ok  INTEGER NOT NULL DEFAULT 0 CHECK (integrity_ok IN (0,1)),
  error_message TEXT,
  duration_ms   INTEGER NOT NULL DEFAULT 0,
  executed_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_mig_runs_at ON schema_migration_runs(executed_at);

CREATE TABLE update_history (
  id            INTEGER PRIMARY KEY,
  event_type    TEXT NOT NULL,
  from_version  TEXT NOT NULL,
  to_version    TEXT,
  channel       TEXT NOT NULL CHECK (channel IN ('stable','beta')),
  release_notes TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL CHECK (status IN ('INFO','SUCCESS','FAILED')),
  error_message TEXT,
  acted_by      TEXT,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_update_history_at ON update_history(created_at);
`
  },
  {
    version: 17,
    name: 'aggregate certificate report kinds',
    disableForeignKeys: true,
    sql: `
CREATE TABLE reports_new (
  id               INTEGER PRIMARY KEY,
  project_id       INTEGER NOT NULL REFERENCES projects(id),
  report_kind      TEXT NOT NULL CHECK (report_kind IN ('INDIVIDUAL_LAB','INDIVIDUAL_FIELD','CONSOLIDATED_PROJECT','COARSE_AGGREGATE_CERTIFICATE','FINE_AGGREGATE_CERTIFICATE','SOIL_SUMMARY')),
  target_id        INTEGER,
  report_reference TEXT NOT NULL COLLATE NOCASE,
  title            TEXT NOT NULL,
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, report_reference)
);

INSERT INTO reports_new (id, project_id, report_kind, target_id, report_reference, title, created_by, created_at)
SELECT id, project_id, report_kind, target_id, report_reference, title, created_by, created_at
FROM reports;

DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX idx_reports_project ON reports(project_id);
`
  },
  {
    version: 18,
    name: 'monthly_inventory_audits_and_curing_tanks',
    sql: `
CREATE TABLE inventory_monthly_audits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period_ym TEXT NOT NULL UNIQUE,
  period_label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'IN_PROGRESS' CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
  started_by INTEGER NOT NULL REFERENCES users(id),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_by INTEGER REFERENCES users(id),
  completed_at TEXT,
  notes TEXT,
  total_items INTEGER NOT NULL DEFAULT 0,
  checked_items INTEGER NOT NULL DEFAULT 0,
  discrepancy_items INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_inv_audit_period ON inventory_monthly_audits(period_ym);

CREATE TABLE inventory_monthly_audit_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  audit_id INTEGER NOT NULL REFERENCES inventory_monthly_audits(id) ON DELETE CASCADE,
  inventory_item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
  register_type TEXT NOT NULL CHECK (register_type IN ('EQUIPMENT','STATIONERY','OFFICE_EQUIPMENT')),
  item_no TEXT NOT NULL,
  item_name TEXT NOT NULL,
  code TEXT,
  unit TEXT NOT NULL,
  expected_qty REAL NOT NULL DEFAULT 0,
  counted_qty REAL NOT NULL DEFAULT 0,
  previous_location TEXT,
  verified_location TEXT,
  previous_condition TEXT,
  verified_condition TEXT,
  previous_status TEXT NOT NULL,
  verified_status TEXT NOT NULL,
  remarks TEXT,
  checked INTEGER NOT NULL DEFAULT 0 CHECK (checked IN (0, 1)),
  checked_by INTEGER REFERENCES users(id),
  checked_at TEXT,
  UNIQUE (audit_id, inventory_item_id)
);
CREATE INDEX idx_inv_audit_lines_audit ON inventory_monthly_audit_lines(audit_id, checked);
CREATE INDEX idx_inv_audit_lines_item ON inventory_monthly_audit_lines(inventory_item_id);

ALTER TABLE env_monitoring_sheets
  ADD COLUMN monitor_type TEXT NOT NULL DEFAULT 'ROOM_TEMP_HUMIDITY'
  CHECK (monitor_type IN ('ROOM_TEMP_HUMIDITY', 'CURING_TANK'));
`
  },
  {
    version: 19,
    name: 'mould_metadata_and_approval_signatures',
    sql: `
ALTER TABLE equip_verification_sheets ADD COLUMN mould_label TEXT NOT NULL DEFAULT '';
ALTER TABLE equip_verification_sheets ADD COLUMN mould_weight_g REAL;
ALTER TABLE equip_verification_sheets ADD COLUMN mould_volume_cm3 REAL;
ALTER TABLE users ADD COLUMN signature_data_url TEXT;
ALTER TABLE users ADD COLUMN stamp_data_url TEXT;
`
  },
  {
    version: 20,
    name: 'laboratory_profiles_and_mylab_branding',
    sql: `
ALTER TABLE laboratories ADD COLUMN tagline TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN logo_data_url TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN address TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN physical_location TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN country TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN telephone TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN email TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN website TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN registration_number TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN accreditation_info TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN report_header TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN report_footer TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN report_id_prefix TEXT NOT NULL DEFAULT 'LAB';
ALTER TABLE laboratories ADD COLUMN report_disclaimer_1 TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN report_disclaimer_2 TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN show_signatures INTEGER NOT NULL DEFAULT 1 CHECK (show_signatures IN (0,1));
ALTER TABLE laboratories ADD COLUMN show_stamp INTEGER NOT NULL DEFAULT 1 CHECK (show_stamp IN (0,1));
ALTER TABLE laboratories ADD COLUMN stamp_data_url TEXT NOT NULL DEFAULT '';
ALTER TABLE laboratories ADD COLUMN use_legacy_crest INTEGER NOT NULL DEFAULT 0 CHECK (use_legacy_crest IN (0,1));
ALTER TABLE laboratories ADD COLUMN default_units_system TEXT NOT NULL DEFAULT 'SI' CHECK (default_units_system IN ('SI','IMPERIAL'));
ALTER TABLE laboratories ADD COLUMN enabled_modules_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE laboratories ADD COLUMN applicable_standards_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE laboratories ADD COLUMN date_format TEXT NOT NULL DEFAULT 'YYYY-MM-DD';
ALTER TABLE laboratories ADD COLUMN decimal_places INTEGER NOT NULL DEFAULT 2 CHECK (decimal_places >= 0 AND decimal_places <= 6);
ALTER TABLE laboratories ADD COLUMN report_preferences_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE laboratories ADD COLUMN updated_at TEXT NOT NULL DEFAULT '';

UPDATE laboratories
SET updated_at = COALESCE(NULLIF(updated_at, ''), strftime('%Y-%m-%dT%H:%M:%fZ','now'));

UPDATE laboratories
SET
  name = 'Heartland Engineering Services Laboratory',
  tagline = 'All technical solutions in the engineering disciplines',
  address = 'P.O. Box 104109 Kampala - Uganda',
  physical_location = 'Located in Mbalwa, Namugongo Adjacent to Spartan Security, 60m off Kigundu Road.',
  country = 'Uganda',
  telephone = '+256(0)772380024/0770770694',
  email = 'info@heartlandengineeringltd.com',
  website = 'www.heartlandengineeringltd.com',
  accreditation_info = 'UNBS/LRS/0046',
  report_header = 'HEARTLAND ENGINEERING SERVICES LABORATORY',
  report_footer = 'Heartland Engineering Services Laboratory',
  report_id_prefix = 'HEL',
  report_disclaimer_1 = '1 DISCLAIMER - The results provided herein apply only to the samples tested at Heartland Engineering Services Ltd located in Mbalwa Namugongo.',
  report_disclaimer_2 = '2 This test report shall not be reproduced except in full, and with written approval of Heartland Engineering Services Ltd located in Mbalwa, Namugongo.',
  use_legacy_crest = 1,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
WHERE id = 1 AND code = 'HEL-MAIN';

INSERT OR IGNORE INTO application_settings (key, value) VALUES ('app.activeLaboratoryId', '1');
`
  },
  {
    version: 21,
    name: 'engineering_analysis_foundation',
    sql: `
CREATE TABLE specification_sets (
  id                INTEGER PRIMARY KEY,
  project_id        INTEGER REFERENCES projects(id),
  name              TEXT NOT NULL,
  material_category TEXT NOT NULL DEFAULT 'GENERAL',
  standard_code     TEXT NOT NULL DEFAULT '',
  edition_year      TEXT NOT NULL DEFAULT '',
  description       TEXT NOT NULL DEFAULT '',
  is_active         INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
  created_by        INTEGER REFERENCES users(id),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_spec_sets_project ON specification_sets(project_id, material_category);

CREATE TABLE specification_grading_envelopes (
  id                   INTEGER PRIMARY KEY,
  specification_set_id INTEGER NOT NULL REFERENCES specification_sets(id) ON DELETE CASCADE,
  test_type_code       TEXT NOT NULL REFERENCES test_types(code),
  sieve_size_mm        REAL NOT NULL CHECK (sieve_size_mm > 0),
  min_passing_pct      REAL CHECK (min_passing_pct IS NULL OR (min_passing_pct >= 0 AND min_passing_pct <= 100)),
  max_passing_pct      REAL CHECK (max_passing_pct IS NULL OR (max_passing_pct >= 0 AND max_passing_pct <= 100)),
  notes                TEXT NOT NULL DEFAULT '',
  UNIQUE (specification_set_id, test_type_code, sieve_size_mm),
  CHECK (min_passing_pct IS NOT NULL OR max_passing_pct IS NOT NULL),
  CHECK (min_passing_pct IS NULL OR max_passing_pct IS NULL OR max_passing_pct >= min_passing_pct)
);
CREATE INDEX idx_spec_env_set ON specification_grading_envelopes(specification_set_id, test_type_code);

ALTER TABLE specification_limits ADD COLUMN specification_set_id INTEGER REFERENCES specification_sets(id) ON DELETE SET NULL;
ALTER TABLE specification_limits ADD COLUMN material_category TEXT NOT NULL DEFAULT '';
ALTER TABLE specification_limits ADD COLUMN standard_edition_id INTEGER REFERENCES standard_editions(id);
ALTER TABLE specification_limits ADD COLUMN comparison_mode TEXT NOT NULL DEFAULT 'RANGE';
ALTER TABLE specification_limits ADD COLUMN allowed_values_json TEXT NOT NULL DEFAULT '[]';

CREATE TABLE engineering_assessments (
  id                        INTEGER PRIMARY KEY,
  project_id                INTEGER NOT NULL REFERENCES projects(id),
  scope                     TEXT NOT NULL DEFAULT 'MATERIAL' CHECK (scope IN ('MATERIAL','PROJECT_WIDE')),
  material_category         TEXT NOT NULL DEFAULT 'PROJECT_WIDE',
  specification_set_id      INTEGER REFERENCES specification_sets(id) ON DELETE SET NULL,
  title                     TEXT NOT NULL,
  status                    TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','UNDER_REVIEW','REVISION_REQUESTED','APPROVED')),
  observations              TEXT NOT NULL DEFAULT '',
  findings                  TEXT NOT NULL DEFAULT '',
  recommendations           TEXT NOT NULL DEFAULT '',
  limitations               TEXT NOT NULL DEFAULT '',
  unsuitable_materials_note TEXT NOT NULL DEFAULT '',
  source_snapshot_json      TEXT NOT NULL DEFAULT '{}',
  calculation_versions_json TEXT NOT NULL DEFAULT '{}',
  prepared_by               INTEGER REFERENCES users(id),
  reviewed_by               INTEGER REFERENCES users(id),
  approved_by               INTEGER REFERENCES users(id),
  created_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at                TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  submitted_at              TEXT,
  reviewed_at               TEXT,
  approved_at               TEXT
);
CREATE INDEX idx_eng_assess_project ON engineering_assessments(project_id, material_category, status);

CREATE TABLE engineering_assessment_reviews (
  id            INTEGER PRIMARY KEY,
  assessment_id INTEGER NOT NULL REFERENCES engineering_assessments(id),
  project_id    INTEGER NOT NULL REFERENCES projects(id),
  action        TEXT NOT NULL CHECK (action IN ('CREATED','UPDATED','SUBMITTED','REVIEW_STARTED','REVISION_REQUESTED','APPROVED','REOPENED')),
  from_status   TEXT NOT NULL,
  to_status     TEXT NOT NULL,
  comments      TEXT NOT NULL DEFAULT '',
  acted_by      INTEGER NOT NULL REFERENCES users(id),
  acted_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX idx_eng_assess_rev_target ON engineering_assessment_reviews(assessment_id);
CREATE TRIGGER eng_assess_reviews_no_update BEFORE UPDATE ON engineering_assessment_reviews
BEGIN SELECT RAISE(ABORT, 'engineering_assessment_reviews is append-only'); END;
CREATE TRIGGER eng_assess_reviews_no_delete BEFORE DELETE ON engineering_assessment_reviews
BEGIN SELECT RAISE(ABORT, 'engineering_assessment_reviews is append-only'); END;
`
  },
  {
    version: 22,
    name: 'engineering analysis report kind',
    disableForeignKeys: true,
    sql: `
CREATE TABLE reports_new (
  id               INTEGER PRIMARY KEY,
  project_id       INTEGER NOT NULL REFERENCES projects(id),
  report_kind      TEXT NOT NULL CHECK (report_kind IN ('INDIVIDUAL_LAB','INDIVIDUAL_FIELD','CONSOLIDATED_PROJECT','COARSE_AGGREGATE_CERTIFICATE','FINE_AGGREGATE_CERTIFICATE','SOIL_SUMMARY','ENGINEERING_ANALYSIS')),
  target_id        INTEGER,
  report_reference TEXT NOT NULL COLLATE NOCASE,
  title            TEXT NOT NULL,
  created_by       INTEGER REFERENCES users(id),
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (project_id, report_reference)
);

INSERT INTO reports_new (id, project_id, report_kind, target_id, report_reference, title, created_by, created_at)
SELECT id, project_id, report_kind, target_id, report_reference, title, created_by, created_at
FROM reports;

DROP TABLE reports;
ALTER TABLE reports_new RENAME TO reports;
CREATE INDEX idx_reports_project ON reports(project_id);
`
  }
]

export interface SeedReferenceOptions {
  skipHeartlandOperationalSeeds?: boolean
}

/** Idempotent reference data. Existing role grants are never removed. */
export function seedReferenceData(db: Db, options: SeedReferenceOptions = {}): void {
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
      const hasSubCat = (
        db.prepare("SELECT 1 AS ok FROM pragma_table_info('test_types') WHERE name = 'sub_category'").get() as
          | { ok: number }
          | undefined
      )?.ok
      const implementedSet = new Set<string>(IMPLEMENTED_LAB_TESTS)
      if (hasSubCat) {
        const insType = db.prepare(
          `INSERT INTO test_types (code, name, category, sub_category, is_implemented) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(code) DO UPDATE SET name = excluded.name, sub_category = excluded.sub_category, is_implemented = excluded.is_implemented`
        )
        for (const code of LAB_TEST_TYPES) {
          insType.run(code, LAB_TEST_LABELS[code], 'LABORATORY', LAB_TEST_SUBCATEGORIES[code], implementedSet.has(code) ? 1 : 0)
        }
        for (const code of FIELD_TEST_TYPES) {
          insType.run(code, FIELD_TEST_LABELS[code], 'FIELD', 'FIELD', 1)
        }
      } else {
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
        ['AASHTO T 84', 'AASHTO', 'Standard Method of Test for Specific Gravity and Absorption of Fine Aggregate'],
        ['AASHTO T 11', 'AASHTO', 'Standard Method of Test for Materials Finer Than 75-µm (No. 200) / 0.063 mm Sieve in Mineral Aggregates by Washing'],
        ['ASTM D854', 'ASTM', 'Standard Test Methods for Specific Gravity of Soil Solids by Water Pycnometer'],
        ['BS 1377-7', 'BS', 'Methods of test for soils for civil engineering purposes — Shear strength tests (total stress)'],
        ['ASTM D2166', 'ASTM', 'Standard Test Method for Unconfined Compressive Strength of Cohesive Soil'],
        ['BS 1377-9', 'BS', 'Methods of test for soils for civil engineering purposes — In-situ tests'],
        ['ASTM D1586', 'ASTM', 'Standard Test Method for Standard Penetration Test (SPT) and Split-Barrel Sampling of Soils'],
        ['ASTM D6951', 'ASTM', 'Standard Test Method for Use of the Dynamic Cone Penetrometer in Shallow Pavement Applications'],
        ['TRL ORN 8', 'PROJECT', 'TRL Overseas Road Note 8 — A User\'s Manual for a Program to Analyse Dynamic Cone Penetrometer Data'],
        ['ASTM D1556', 'ASTM', 'Standard Test Method for Density and Unit Weight of Soil in Place by Sand-Cone Method'],
        ['BS EN 12504-2', 'EN', 'Testing concrete in structures — Non-destructive testing — Determination of rebound number'],
        ['ASTM C805', 'ASTM', 'Standard Test Method for Rebound Number of Hardened Concrete'],
        ['BS 812-103.1', 'BS', 'Testing aggregates — Method for determination of particle size distribution (sieve tests)'],
        ['BS 812-105.1', 'BS', 'Testing aggregates — Methods for determination of particle shape — Flakiness index'],
        ['BS 812-105.2', 'BS', 'Testing aggregates — Methods for determination of particle shape — Elongation index'],
        ['BS 812-110', 'BS', 'Testing aggregates — Methods for determination of aggregate crushing value (ACV)'],
        ['BS 812-111', 'BS', 'Testing aggregates — Methods for determination of ten per cent fines value (TFV)'],
        ['BS 812-112', 'BS', 'Testing aggregates — Methods for determination of aggregate impact value (AIV)'],
        ['BS EN 933-1', 'EN', 'Tests for geometrical properties of aggregates — Determination of particle size distribution — Sieving method'],
        ['BS EN 933-3', 'EN', 'Tests for geometrical properties of aggregates — Determination of particle shape — Flakiness index'],
        ['BS EN 1097-2', 'EN', 'Tests for mechanical and physical properties of aggregates — Methods for the determination of resistance to fragmentation'],
        ['BS EN 1097-3', 'EN', 'Tests for mechanical and physical properties of aggregates — Determination of loose bulk density and voids'],
        ['BS EN 1097-5', 'EN', 'Tests for mechanical and physical properties of aggregates — Determination of water content by drying in a ventilated oven'],
        ['BS EN 1097-6', 'EN', 'Tests for mechanical and physical properties of aggregates — Determination of particle density and water absorption'],
        ['ASTM C136', 'ASTM', 'Standard Test Method for Sieve Analysis of Fine and Coarse Aggregates'],
        ['ASTM C117', 'ASTM', 'Standard Test Method for Materials Finer than 75-µm (No. 200) Sieve in Mineral Aggregates by Washing'],
        ['ASTM C127', 'ASTM', 'Standard Test Method for Relative Density (Specific Gravity) and Absorption of Coarse Aggregate'],
        ['ASTM C128', 'ASTM', 'Standard Test Method for Relative Density (Specific Gravity) and Absorption of Fine Aggregate'],
        ['ASTM C29', 'ASTM', 'Standard Test Method for Bulk Density ("Unit Weight") and Voids in Aggregate'],
        ['ASTM C131', 'ASTM', 'Standard Test Method for Resistance to Degradation of Small-Size Coarse Aggregate by Abrasion and Impact in the Los Angeles Machine'],
        ['ASTM C535', 'ASTM', 'Standard Test Method for Resistance to Degradation of Large-Size Coarse Aggregate by Abrasion and Impact in the Los Angeles Machine'],
        ['ASTM C566', 'ASTM', 'Standard Test Method for Total Evaporable Moisture Content of Aggregate by Drying'],
        ['ASTM C40', 'ASTM', 'Standard Test Method for Organic Impurities in Fine Aggregates for Concrete'],
        ['IS 2386-3', 'PROJECT', 'Methods of test for aggregates for concrete — Part 3: Specific gravity, density, voids, absorption and bulking']
      ]
      const insStd = db.prepare('INSERT OR IGNORE INTO standards (code, body, title) VALUES (?, ?, ?)')
      for (const [code, body, title] of standards) insStd.run(code, body, title)

      const stdId = db.prepare('SELECT id FROM standards WHERE code = ?')
      const hasAppCols = (
        db.prepare("SELECT 1 AS ok FROM pragma_table_info('standard_editions') WHERE name = 'apparatus_notes'").get() as
          | { ok: number }
          | undefined
      )?.ok
      const insEd = hasAppCols
        ? db.prepare(
            `INSERT INTO standard_editions
             (standard_id, test_type_code, edition_year, test_method, units_system, verification_status, reference_notes, apparatus_notes, specimen_prep_notes)
             VALUES (?, ?, ?, ?, 'SI', 'VERIFIED', ?, ?, ?)
             ON CONFLICT(standard_id, test_type_code, edition_year, test_method) DO UPDATE SET
               apparatus_notes = CASE WHEN apparatus_notes = '' THEN excluded.apparatus_notes ELSE apparatus_notes END,
               specimen_prep_notes = CASE WHEN specimen_prep_notes = '' THEN excluded.specimen_prep_notes ELSE specimen_prep_notes END`
          )
        : db.prepare(
            `INSERT OR IGNORE INTO standard_editions
             (standard_id, test_type_code, edition_year, test_method, units_system, verification_status, reference_notes)
             VALUES (?, ?, ?, ?, 'SI', 'VERIFIED', ?)`
          )

      const editions: [string, string, string, string, string, string?, string?][] = [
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
        ['ASTM C805', 'REBOUND_HAMMER', '2018', 'Rebound number of hardened concrete', 'Mean rebound number with +/-6 unit outlier check; surface index only'],
        // Fine Aggregate Tests
        ['ASTM C136', 'FA_SIEVE_ANALYSIS', '2019', 'Sieve analysis of fine aggregate', 'FM = sum(cum % retained on 4.75..0.150 mm) / 100', 'Standard 4.75–0.075 mm sieve stack, shaker, balance (0.1 g)', 'Oven-dry at 110 ± 5 °C to constant mass; quarter sample'],
        ['BS EN 933-1', 'FA_SIEVE_ANALYSIS', '2012', 'Washing and dry sieving for fine aggregate', '% retained, cumulative % passing, % passing 0.075 mm', 'Test sieves 4.75–0.075 mm, balance, drying oven', 'Wash if fines present, oven-dry at 110 ± 5 °C'],
        ['BS 812-103.1', 'FA_SIEVE_ANALYSIS', '1985', 'Sieve test for fine aggregate', '% retained and % passing by dry mass', 'BS test sieves, mechanical shaker, balance', 'Quarter and dry test portion at 105 ± 5 °C'],
        ['ASTM C128', 'FA_SPECIFIC_GRAVITY', '2022', 'Pycnometer relative density & absorption (fine)', 'Bulk OD = A/(B+C-D); SSD = B/(B+C-D); App = A/(A+C-D); Abs = ((B-A)/A)*100', 'Pycnometer (500 ml), conical mould & tamper, balance (0.1 g)', 'Soak sample 24 h; bring to SSD cone slump state'],
        ['AASHTO T 84', 'FA_SPECIFIC_GRAVITY', '2022', 'Pycnometer specific gravity & water absorption (HEL/TF/3-B)', 'Bulk OD = D/(A+C-B); SSD = A/(A+C-B); App = D/(D+C-B); Abs = ((A-D)/D)*100 (HEL/TF/3-B)', '500 ml pycnometer, conical mould & tamper, balance (0.1 g), drying oven (110 ± 5 °C)', 'Soak fine aggregate 24 h; bring to SSD cone slump state; test in duplicate pycnometers (HEL/TF/3-B)'],
        ['BS EN 1097-6', 'FA_SPECIFIC_GRAVITY', '2022', 'Pycnometer particle density & water absorption (0.063–4 mm)', 'Pycnometer oven-dry, SSD and apparent density/SG + water absorption', 'Pycnometer, fan/cone mould, balance (0.1 g)', 'Soak 24 h in water; air-dry gently to SSD'],
        ['ASTM C566', 'FA_MOISTURE_CONTENT', '2019', 'Total evaporable moisture content of fine aggregate', 'w = ((W_wet - W_dry) / W_dry) * 100', 'Drying oven (110 ± 5 °C), metal containers, balance', 'Representative damp sample weighed immediately'],
        ['BS EN 1097-5', 'FA_MOISTURE_CONTENT', '2008', 'Oven drying moisture content of fine aggregate', 'w = ((m_wet - m_dry) / m_dry) * 100', 'Ventilated drying oven (110 ± 5 °C), balance', 'Minimum test portion mass per nominal size'],
        ['ASTM C117', 'FA_SILT_CLAY', '2023', 'Material finer than 75 µm by washing', '% finer than 75 µm = ((Initial - Final) / Initial) * 100', '75 µm & 1.18 mm nested sieves, wash container, oven (110 ± 5 °C)', 'Oven-dry initial sample; agitate and decant over 75 µm sieve until clear'],
        ['AASHTO T 11', 'FA_PASSING_0063', '2020', 'Retained and passing 0.063 mm sieve by washing (HEL/TF/3-D)', 'Weight passing = A - B; % Passing = ((A - B) / A) * 100; % Retained = (B / A) * 100 (HEL/TF/3-D)', 'BS 0.063 mm test sieve, protective 1.18 mm sieve, washing container, drying oven (110 ± 5 °C), balance (0.1 g)', 'Oven-dry test portion (A), wash over 0.063 mm sieve until wash water is clear, oven-dry retained portion (B); run duplicate tests (1 & 2)'],
        ['IS 2386-3', 'FA_BULKING', '1963', 'Bulking of fine aggregate (saturated volume method)', 'Bulking (%) = ((V_wet - V_sat) / V_sat) * 100', 'Graduated glass cylinder (250/500 ml), stirring rod', 'Pour loose damp sand into cylinder, saturate with water & settle'],
        ['ASTM C40', 'FA_ORGANIC_IMPURITIES', '2020', 'NaOH colorimetric organic impurities test', 'Qualitative colour comparison against Gardner/Organic Plate No. 3', '3% NaOH solution, clear graduated glass bottle, standard colour chart', 'Allow undisturbed 24 h reaction before comparing colour'],
        // Coarse Aggregate Tests
        ['ASTM C136', 'CA_SIEVE_ANALYSIS', '2019', 'Sieve analysis of coarse aggregate', 'Configurable coarse sieve series, % retained, % passing, mass recovery', 'Coarse sieve series (75–0.075 mm), heavy balance', 'Oven-dry at 110 ± 5 °C to constant mass'],
        ['BS EN 933-1', 'CA_SIEVE_ANALYSIS', '2012', 'Washing and dry sieving for coarse aggregate', '% retained, cumulative % passing, mass loss check', 'ISO test sieves (63–0.075 mm), balance', 'Riffle-split representative coarse sample and dry to constant mass'],
        ['BS 812-103.1', 'CA_SIEVE_ANALYSIS', '1985', 'Sieve test for coarse aggregate', '% retained and % passing by dry mass', 'BS test sieves, mechanical shaker, balance', 'Dry at 105 ± 5 °C before sieving'],
        ['ASTM C127', 'CA_SPECIFIC_GRAVITY', '2015', 'Wire basket relative density & absorption (coarse)', 'Bulk OD = A/(B-C); SSD = B/(B-C); App = A/(A-C); Abs = ((B-A)/A)*100', 'Wire mesh basket, water tank, balance (0.5 g)', 'Soak 24 h; towel-dry to SSD then weigh submerged'],
        ['BS EN 1097-6', 'CA_SPECIFIC_GRAVITY', '2013', 'Pycnometer / Vessel particle density & water absorption (HEL/TF/2-B)', 'Bulk OD = D/[A-(B-C)]; SSD = A/[A-(B-C)]; App = D/[D-(B-C)]; Abs = ((A-D)/D)*100', 'Pycnometer vessel, water bath, balance (0.1 g), ventilated oven (110 ± 5 °C)', 'Wash, soak 24 h, blot dry to SSD; test in duplicate vessels (HEL/TF/2-B)'],
        ['BS EN 1097-6', 'CA_SPECIFIC_GRAVITY', '2022', 'Wire basket particle density & absorption (4–31.5 mm)', 'Bulk OD, SSD, apparent SG and 24 h water absorption', 'Perforated wire basket, immersion tank, balance', 'Wash, soak 24 h, blot dry to SSD'],
        ['BS 812-110', 'CA_ACV', '1990', 'Aggregate Crushing Value (10–14 mm fraction, 400 kN)', 'ACV (%) = (Mass passing 2.36 mm / Original dry mass) * 100', '150 mm steel cylinder & plunger, compression machine (400 kN), 2.36 mm sieve', '10–14 mm surface-dry aggregate compacted in 3 layers (25 tamps each)'],
        ['BS 812-112', 'CA_AIV', '1990', 'Aggregate Impact Value (10–14 mm fraction, 15 blows)', 'AIV (%) = (Mass passing 2.36 mm / Original dry mass) * 100', 'AIV impact apparatus (13.5–14.0 kg hammer, 380 mm drop), 2.36 mm sieve', '10–14 mm oven-dry aggregate compacted in 3 layers (25 tamps each)'],
        ['BS 812-111', 'CA_TFV', '1990', 'Ten per cent fines value — Dry and Soaked (HEL/TF/2-F)', 'F = (14 * f) / (m + 4); Wet/Dry (%) = (F_soaked / F_dry) * 100; 7.5%–12.5% fines validity window', '150 mm steel cylinder & plunger, compression machine (500 kN), 2.36 mm sieve, balance (1 g)', '10–14 mm fraction compacted in 3 layers (25 tamps each); dry test + 24 h soaked test'],
        ['BS EN 933-3', 'CA_FLAKINESS', '2012', 'Flakiness Index using bar sieves', 'FI (%) = (Total mass passing bar/slot gauges / Total tested mass) * 100', 'Standard test sieves & bar slot gauges per size fraction', 'Wash and oven-dry; discard >63 mm and <4 mm before fractioning'],
        ['BS 812-105.1', 'CA_FLAKINESS', '1989', 'Flakiness Index using thickness gauge', 'FI (%) = (Total mass passing thickness gauge / Total mass tested) * 100', 'BS sieves and metal thickness gauge', 'Divide sample into BS size fractions (6.3–63 mm)'],
        ['BS 812-105.2', 'CA_ELONGATION', '1990', 'Elongation Index using length gauge', 'EI (%) = (Total mass retained on length gauge / Total mass tested) * 100', 'BS sieves and metal length gauge', 'Gauge individual particles in each fraction (6.3–50 mm)'],
        ['ASTM C131', 'CA_LA_ABRASION', '2020', 'Los Angeles abrasion (Gradings A–D, 500 revolutions)', 'LA Loss (%) = ((Initial - Retained 1.70 mm) / Initial) * 100', 'Los Angeles drum, steel spheres (6–12), 1.70 mm sieve', 'Wash & oven-dry graded 5000 g charge per Grading A/B/C/D'],
        ['ASTM C535', 'CA_LA_ABRASION', '2016', 'Los Angeles abrasion large-size coarse aggregate (Gradings 1–3, 1000 rev)', 'LA Loss (%) = ((Initial - Retained 1.70 mm) / Initial) * 100', 'Los Angeles drum, 12 steel spheres (~5000 g), 1.70 mm sieve', 'Wash & oven-dry 10000 g charge per Grading 1/2/3'],
        ['BS EN 1097-2', 'CA_LA_ABRASION', '2020', 'Resistance to fragmentation (Los Angeles test)', 'LA coefficient = ((Initial - Retained 1.6 mm) / Initial) * 100', 'Los Angeles drum, 500 revolutions, 1.6 mm sieve', '10–14 mm oven-dry test portion'],
        ['ASTM C566', 'CA_MOISTURE_CONTENT', '2019', 'Total evaporable moisture content of coarse aggregate', 'w = ((W_wet - W_dry) / W_dry) * 100', 'Drying oven (110 ± 5 °C), sample trays, balance', 'Weigh wet mass immediately, dry to constant mass'],
        ['BS EN 1097-5', 'CA_MOISTURE_CONTENT', '2008', 'Oven drying moisture content of coarse aggregate', 'w = ((m_wet - m_dry) / m_dry) * 100', 'Ventilated drying oven (110 ± 5 °C), balance', 'Representative sample per nominal aggregate size'],
        ['ASTM C29', 'CA_BULK_DENSITY_VOIDS', '2023', 'Loose shoveling & rodded bulk density and voids', 'M = (G - T) / V; Voids (%) = (1 - M / (S * rho_w)) * 100', 'Calibrated cylindrical metal measure, tamping rod (16 mm), balance', 'Fill measure in 3 equal layers (25 strokes/layer) for compacted or shovel loose'],
        ['BS EN 1097-3', 'CA_BULK_DENSITY_VOIDS', '1998', 'Loose bulk density and voids of aggregate', 'rho_b = (m2 - m1) / V; % voids using particle density', 'Calibrated container, straightedge, balance', 'Oven-dry test portion; pour steadily without segregation']
      ]
      for (const [code, testType, year, method, notes, apparatus, prep] of editions) {
        const sid = (stdId.get(code) as { id: number }).id
        if (hasAppCols) insEd.run(sid, testType, year, method, notes, apparatus ?? '', prep ?? '')
        else insEd.run(sid, testType, year, method, notes)
      }

      const hasCalcVer = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='calculation_versions'").get()
      if (hasCalcVer) {
        const insCv = db.prepare(
          `INSERT INTO calculation_versions (module_code, version, description) VALUES (?, ?, ?)
           ON CONFLICT(module_code) DO UPDATE SET version = excluded.version, description = excluded.description`
        )
        insCv.run(
          'lab-engine',
          '1.2.0',
          'Soils (7 tests) + Concrete (1 test) + Fine Aggregate (7 tests) + Coarse Aggregate (10 tests)'
        )
        insCv.run('field-engine', '1.0.0', 'SPT, DCP, Sand Replacement FDT, Rebound Hammer')
        insCv.run('uscs-classifier', '1.0.0', 'ASTM D2487 combined Sieve Analysis + Atterberg Limits USCS classification')
        insCv.run(
          'engineering-analysis-core',
          '1.0.0',
          'Core Engineering Analysis framework, material registry, specification sets & assessment workflow'
        )
        insCv.run('aashto-classifier', '1.0.0', 'AASHTO M 145 / ASTM D3282 soil classification and Group Index')
        insCv.run(
          'soil-analysis-engine',
          '1.0.0',
          'Geotechnical & Soil Analysis: USCS, AASHTO M 145, Phase Relations, Compaction, CBR Subgrade, DCP Layering & Foundation summaries'
        )
        insCv.run(
          'fine-aggregate-analysis-engine',
          '1.0.0',
          'Fine Aggregate Analysis: PSD, FM, < 75 µm & < 0.063 mm fines, SG/Absorption, SSD moisture balance, bulking & organic impurities'
        )
        insCv.run(
          'coarse-aggregate-analysis-engine',
          '1.0.0',
          'Coarse Aggregate Analysis: PSD, SG/Absorption, bulk density & voids, FI/EI shape, ACV, AIV, Dry/Soaked TFV & LA Abrasion'
        )
        insCv.run(
          'concrete-analysis-engine',
          '1.0.0',
          'Concrete Analysis: Cube compressive strength by grade/mix/date/age/location, curing-age development, low-strength flags & separate Rebound Hammer NDT index'
        )
        insCv.run(
          'road-materials-analysis-engine',
          '1.0.0',
          'Road Base, Sub-base & Earthworks composite analysis across soil classification, compaction, CBR, FDT, DCP & crushed stone strength'
        )
        insCv.run(
          'project-assessment-engine',
          '1.0.0',
          'Site-wide & project-wide cross-location comparison, property variation, unsuitable-material & investigation-gap synthesis'
        )
      }
    }
    if (!options.skipHeartlandOperationalSeeds) {
      seedQmsReferenceData(db)
      seedHelInventoryData(db)
      seedEnvMonitoringData(db)
      seedBalanceVerificationData(db)
      seedEquipVerificationData(db)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
