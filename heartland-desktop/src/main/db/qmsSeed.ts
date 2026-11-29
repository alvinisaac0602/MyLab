import type { Db } from './database'
import type { FrameworkKind } from '@shared/qms'

interface SeedFrameworkDef {
  code: string
  name: string
  edition: string
  kind: FrameworkKind
  authority: string
  description: string
  scopeNotes: string
  isApplicable: number
  requirements: {
    code: string
    clauseGroup: string
    clauseRef: string
    title: string
    description: string
    requiredEvidence: string
    dept: string
  }[]
}

const FRAMEWORKS: SeedFrameworkDef[] = [
  {
    code: 'ISO-17025-2017',
    name: 'ISO/IEC 17025:2017 — General Requirements for Testing Laboratories',
    edition: '2017',
    kind: 'ACCREDITATION',
    authority: 'ISO / IEC (verify exact clause text against licensed standard)',
    description:
      'Operational clause structure for laboratory competence, impartiality and consistent operation. Heartland provides clause organization and evidence tracking only; verify normative wording against your lawfully obtained copy of ISO/IEC 17025:2017.',
    scopeNotes: 'Civil engineering soils, aggregates, concrete and field testing operations',
    isApplicable: 1,
    requirements: [
      {
        code: 'ISO-4.1',
        clauseGroup: '4. General Requirements',
        clauseRef: '4.1',
        title: 'Impartiality',
        description: 'Verify ongoing commitment to impartiality, structural independence and identification/mitigation of impartiality risks across testing and reporting activities (verify wording against licensed ISO/IEC 17025:2017).',
        requiredEvidence: 'Signed Impartiality Policy, impartiality risk assessment register, staff conflict-of-interest declarations',
        dept: 'Management'
      },
      {
        code: 'ISO-4.2',
        clauseGroup: '4. General Requirements',
        clauseRef: '4.2',
        title: 'Confidentiality',
        description: 'Verify legally enforceable commitments and operational controls to safeguard client data, test results and proprietary information (verify wording against licensed ISO/IEC 17025:2017).',
        requiredEvidence: 'Confidentiality agreements (staff & external contractors), access-control records, client communication policy',
        dept: 'Management'
      },
      {
        code: 'ISO-5.1-5.4',
        clauseGroup: '5. Structural Requirements',
        clauseRef: '5.1 – 5.4',
        title: 'Legal Entity, Management Responsibility & Regulatory Conformance',
        description: 'Confirm legal registration in Uganda, named laboratory management with overall responsibility, defined testing scope excluding external claims, and conformance to UNBS/customer/regulatory expectations.',
        requiredEvidence: 'Certificate of Incorporation, trading license, management appointment letters, defined laboratory scope statement',
        dept: 'Administration'
      },
      {
        code: 'ISO-5.5-5.7',
        clauseGroup: '5. Structural Requirements',
        clauseRef: '5.5 – 5.7',
        title: 'Organization Structure, Authority, Communication & Integrity',
        description: 'Document organizational chart, deputy roles, personnel responsibilities/authorities, QMS communication channels and protection of QMS integrity during operational changes.',
        requiredEvidence: 'Organization chart, job descriptions with authorities, internal communication minutes',
        dept: 'Quality'
      },
      {
        code: 'ISO-6.1-6.2',
        clauseGroup: '6. Resource Requirements',
        clauseRef: '6.1 – 6.2',
        title: 'Personnel Competence, Training & Authorization',
        description: 'Ensure all internal and external personnel affecting laboratory activities act impartially, are competent, and hold documented authorizations for specific test methods, equipment operation and result sign-off.',
        requiredEvidence: 'Personnel files, academic/training certificates, competency assessments, written authorization matrix',
        dept: 'Quality / Technical'
      },
      {
        code: 'ISO-6.3',
        clauseGroup: '6. Resource Requirements',
        clauseRef: '6.3',
        title: 'Facilities & Environmental Conditions',
        description: 'Define, monitor, control and record environmental conditions (e.g. curing tank temperature 20±2 °C, oven/balance conditions, dust/vibration isolation) needed for valid civil materials testing.',
        requiredEvidence: 'Daily curing tank & laboratory temperature/humidity logs, facility layout & contamination control records',
        dept: 'Laboratory'
      },
      {
        code: 'ISO-6.4',
        clauseGroup: '6. Resource Requirements',
        clauseRef: '6.4',
        title: 'Equipment Management & Calibration Status',
        description: 'Maintain equipment register, operating instructions, calibration/verification schedules, status labels, out-of-service controls and documented impact review when equipment malfunctions.',
        requiredEvidence: 'Equipment register, calibration/verification records, maintenance logs, out-of-service & impact assessment records',
        dept: 'Technical'
      },
      {
        code: 'ISO-6.5',
        clauseGroup: '6. Resource Requirements',
        clauseRef: '6.5',
        title: 'Metrological Traceability',
        description: 'Maintain an unbroken chain of calibrations to SI units through competent calibration laboratories (e.g. UNBS metrology or ISO/IEC 17025 accredited calibration providers).',
        requiredEvidence: 'Calibration certificates showing traceability to national/SI standards and measurement uncertainty',
        dept: 'Technical'
      },
      {
        code: 'ISO-6.6',
        clauseGroup: '6. Resource Requirements',
        clauseRef: '6.6',
        title: 'Externally Provided Products & Services',
        description: 'Define criteria for evaluating, selecting and monitoring external suppliers of calibration services, consumables, reference materials and subcontracted testing.',
        requiredEvidence: 'Approved supplier list, vendor evaluation records, incoming inspection / verification logs',
        dept: 'Administration / Quality'
      },
      {
        code: 'ISO-7.1',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.1',
        title: 'Review of Requests, Tenders & Contracts',
        description: 'Verify laboratory capability, selected test methods/standards, decision rules when compliance statements are requested, and documented agreement with clients before testing begins.',
        requiredEvidence: 'Sample intake / contract review checklist, decision rule SOP, client variation approvals',
        dept: 'Client Services / Technical'
      },
      {
        code: 'ISO-7.2',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.2',
        title: 'Selection, Verification & Validation of Test Methods',
        description: 'Use current appropriate editions of BS, BS EN, ASTM, AASHTO and Uganda National Standards (US); document verification of standard method performance and validate non-standard methods.',
        requiredEvidence: 'Master list of controlled test methods & standards, method verification reports',
        dept: 'Technical'
      },
      {
        code: 'ISO-7.3',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.3',
        title: 'Sampling Plan & Field Records',
        description: 'Maintain sampling procedures (soil, aggregates, fresh concrete, in-situ testing), representative sub-sampling controls and complete field sampling documentation.',
        requiredEvidence: 'Controlled sampling SOPs, field sampling logs, chain-of-custody records',
        dept: 'Field / Laboratory'
      },
      {
        code: 'ISO-7.4',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.4',
        title: 'Handling, Identification & Storage of Test Items',
        description: 'Uniquely identify samples upon reception, record condition/deviations, and protect samples against deterioration, loss or damage through disposal.',
        requiredEvidence: 'Sample register, unique sample labels, storage condition & disposal logs',
        dept: 'Laboratory'
      },
      {
        code: 'ISO-7.5',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.5',
        title: 'Technical Records & Audit Trail',
        description: 'Record original raw observations, calculations, equipment used and responsible staff contemporaneously; retain full audit trail when amending errors without obscuring original entries.',
        requiredEvidence: 'Immutable Heartland measurement revisions, calculation run logs, equipment linkage records',
        dept: 'Technical'
      },
      {
        code: 'ISO-7.6',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.6',
        title: 'Evaluation of Measurement Uncertainty',
        description: 'Identify uncertainty contributions (balance resolution, gauge accuracy, repeatability, temperature) and evaluate measurement uncertainty where relevant to tests or compliance decisions.',
        requiredEvidence: 'Uncertainty budgets for critical test methods (e.g. cube crushing, CBR, specific gravity, sieve)',
        dept: 'Technical'
      },
      {
        code: 'ISO-7.7',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.7',
        title: 'Ensuring the Validity of Results (QC / PT / ILC)',
        description: 'Monitor result validity through planned internal quality control (duplicates, control charts, check standards) and external proficiency testing / interlaboratory comparisons where available.',
        requiredEvidence: 'QC procedure, replicate/repeatability check records, PT / ILC participation & evaluation reports',
        dept: 'Quality / Technical'
      },
      {
        code: 'ISO-7.8',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.8',
        title: 'Reporting of Results',
        description: 'Review and authorize reports prior to release; include accurate client/sample/method identification, deviations, non-accreditation/recognition disclaimers where required, and controlled revision tracking.',
        requiredEvidence: 'Reviewed test approvals, controlled PDF report revisions, report review checklist',
        dept: 'Technical / Management'
      },
      {
        code: 'ISO-7.9',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.9',
        title: 'Complaints Handling',
        description: 'Maintain a documented process to receive, acknowledge, investigate independently and resolve customer complaints with transparent communication.',
        requiredEvidence: 'Complaints procedure, complaint register, investigation & customer response records',
        dept: 'Quality'
      },
      {
        code: 'ISO-7.10',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.10',
        title: 'Nonconforming Work Control',
        description: 'Define responsibilities and actions when testing or results do not conform to procedures or client requirements, including work halt, impact evaluation, client notification and resumption authorization.',
        requiredEvidence: 'Nonconforming work SOP, NC records, impact evaluations & client notifications',
        dept: 'Quality / Technical'
      },
      {
        code: 'ISO-7.11',
        clauseGroup: '7. Process Requirements',
        clauseRef: '7.11',
        title: 'Control of Data & Information Management',
        description: 'Validate LIMS calculations/software workflows, safeguard electronic records against unauthorized modification, verify backups offline, and maintain integrity checks.',
        requiredEvidence: 'Spreadsheet/LIMS calculation verification records, Heartland DB integrity diagnostics, verified backups',
        dept: 'Administration / Technical'
      },
      {
        code: 'ISO-8.1-8.2',
        clauseGroup: '8. Management System Requirements',
        clauseRef: '8.1 – 8.2',
        title: 'Management System Documentation, Policies & Objectives',
        description: 'Establish and maintain documented QMS policies and measurable quality objectives aligned with ISO/IEC 17025 Option A or Option B.',
        requiredEvidence: 'Quality Manual, signed Quality Policy, annual Quality Objectives tracker',
        dept: 'Management / Quality'
      },
      {
        code: 'ISO-8.3-8.4',
        clauseGroup: '8. Management System Requirements',
        clauseRef: '8.3 – 8.4',
        title: 'Control of Management System Documents & Records',
        description: 'Ensure QMS documents are reviewed/approved prior to issue, periodically reviewed, protected from unintended use when obsolete, and records are retained securely with legible audit trails.',
        requiredEvidence: 'Master Document Control register, revision approvals, staff read acknowledgements, retention schedule',
        dept: 'Quality'
      },
      {
        code: 'ISO-8.5-8.6',
        clauseGroup: '8. Management System Requirements',
        clauseRef: '8.5 – 8.6',
        title: 'Actions to Address Risks & Opportunities and Improvement',
        description: 'Identify and mitigate QMS risks/opportunities proportionally and seek continual improvement through feedback, QC trends and audit insights.',
        requiredEvidence: 'Risk & opportunity register, continual improvement log, customer feedback summaries',
        dept: 'Quality / Management'
      },
      {
        code: 'ISO-8.7',
        clauseGroup: '8. Management System Requirements',
        clauseRef: '8.7',
        title: 'Corrective Actions',
        description: 'Investigate root causes of nonconformities, implement proportionate corrective actions, verify implementation and review effectiveness to prevent recurrence.',
        requiredEvidence: 'Corrective action register with root cause analysis and documented effectiveness reviews',
        dept: 'Quality'
      },
      {
        code: 'ISO-8.8',
        clauseGroup: '8. Management System Requirements',
        clauseRef: '8.8',
        title: 'Internal Audits',
        description: 'Plan and execute periodic internal audits covering technical and management clauses using independent personnel, tracking findings to closure.',
        requiredEvidence: 'Annual audit programme, clause checklists, internal audit reports, closed audit findings',
        dept: 'Quality'
      },
      {
        code: 'ISO-8.9',
        clauseGroup: '8. Management System Requirements',
        clauseRef: '8.9',
        title: 'Management Reviews',
        description: 'Conduct planned management reviews examining audit results, complaints, QC/PT outcomes, resource adequacy, risks and objectives, tracking action items to completion.',
        requiredEvidence: 'Management review agendas, attendance records, minutes and action tracking logs',
        dept: 'Management'
      }
    ]
  },
  {
    code: 'UNBS-LRS',
    name: 'UNBS Laboratory Recognition Scheme (LRS)',
    edition: 'Current UNBS LRS Requirements',
    kind: 'RECOGNITION',
    authority: 'Uganda National Bureau of Standards (UNBS) — Distinct from UGANAS Accreditation',
    description:
      'Framework for tracking readiness and documented evidence against UNBS Laboratory Recognition Scheme (LRS) requirements in Uganda. Recognition under UNBS LRS is distinct from UGANAS accreditation; verify all criteria against current official UNBS LRS documentation.',
    scopeNotes: 'Scope of civil materials testing offered for UNBS Laboratory Recognition in Uganda',
    isApplicable: 1,
    requirements: [
      {
        code: 'LRS-01',
        clauseGroup: 'Scope & Recognition Eligibility',
        clauseRef: 'LRS §1',
        title: 'Legal Status, Premises & Defined Recognition Scope',
        description: 'Verify current Ugandan legal registration, physical facility documentation and exact list of test parameters and standards applied for under UNBS LRS (verify criteria against current UNBS LRS manual).',
        requiredEvidence: 'UNBS LRS application scope list, legal registration, facility lease/title and floor plan',
        dept: 'Administration'
      },
      {
        code: 'LRS-02',
        clauseGroup: 'Technical Resources & Calibration',
        clauseRef: 'LRS §2',
        title: 'Equipment Calibration Traceable to National / SI Standards',
        description: 'Ensure all critical measuring and testing equipment within the recognized scope has current calibration traceable to UNBS Metrology or accredited laboratories.',
        requiredEvidence: 'Valid calibration certificates repository linked to each test method and balance/compression machine',
        dept: 'Technical'
      },
      {
        code: 'LRS-03',
        clauseGroup: 'Personnel & Supervision',
        clauseRef: 'LRS §3',
        title: 'Qualified Technical Signatories & Competent Analysts',
        description: 'Document qualifications, training and authorization of laboratory analysts and designated technical signatories.',
        requiredEvidence: 'Technical signatory approvals, staff CVs, training records and test authorizations',
        dept: 'Quality / Technical'
      },
      {
        code: 'LRS-04',
        clauseGroup: 'Test Methods & Quality Control',
        clauseRef: 'LRS §4',
        title: 'Controlled SOPs, Applicable Standards & QC / PT Participation',
        description: 'Maintain controlled SOPs referencing valid Uganda National / international standards and maintain regular quality control and interlaboratory/PT participation records.',
        requiredEvidence: 'Published test SOPs, current standards access proof, QC & PT participation records',
        dept: 'Quality / Technical'
      },
      {
        code: 'LRS-05',
        clauseGroup: 'Records & Reporting',
        clauseRef: 'LRS §5',
        title: 'Accurate Raw Records, Report Formatting & Assessment Readiness',
        description: 'Verify complete sample-to-report traceability, approved test reports clearly stating scope (without misrepresenting recognition as accreditation) and resolution of past UNBS assessment findings.',
        requiredEvidence: 'Sample chain-of-custody, approved reports, previous UNBS assessment closure records',
        dept: 'Quality'
      }
    ]
  },
  {
    code: 'UGANAS-ACC',
    name: 'UGANAS Accreditation Programme',
    edition: 'ISO/IEC 17025:2017 Based',
    kind: 'ACCREDITATION',
    authority: 'Uganda National Accreditation Service (UGANAS) — Distinct from UNBS LRS',
    description:
      'Optional accreditation readiness framework for laboratories pursuing formal ISO/IEC 17025 accreditation through UGANAS. Kept separate from UNBS LRS; enable when applying for or maintaining UGANAS accreditation.',
    scopeNotes: 'Enable only if pursuing or maintaining UGANAS accreditation',
    isApplicable: 0,
    requirements: [
      {
        code: 'UGANAS-01',
        clauseGroup: 'UGANAS Accreditation Readiness',
        clauseRef: 'UGANAS-R1',
        title: 'UGANAS Scope Definition, PT Plan & Measurement Uncertainty',
        description: 'Prepare UGANAS accreditation application scope, 4-year Proficiency Testing participation plan and uncertainty budgets per UGANAS policies (verify against current UGANAS published documents).',
        requiredEvidence: 'UGANAS scope schedule, PT plan & reports, uncertainty budgets, full internal audit & management review cycle',
        dept: 'Quality / Management'
      }
    ]
  },
  {
    code: 'UGANDA-US',
    name: 'Uganda National Standards (US) — Civil Engineering Scope',
    edition: 'Applicable UNBS Gazetted Editions',
    kind: 'TECHNICAL_STANDARD',
    authority: 'Uganda National Bureau of Standards (UNBS)',
    description:
      'Configurable register for applicable Uganda National Standards (US) and referenced BS/EN/ASTM/AASHTO standards used in testing. Maintain lawfully obtained standard copies and document revision transitions here.',
    scopeNotes: 'Soils, aggregates, concrete and pavement construction materials',
    isApplicable: 1,
    requirements: [
      {
        code: 'US-CONC-01',
        clauseGroup: 'Concrete & Aggregates Standards',
        clauseRef: 'US / BS EN 12390-3 / BS 812',
        title: 'Controlled Editions of Concrete & Aggregate Test Standards',
        description: 'Confirm controlled access to current Uganda National Standards / referenced BS, EN and ASTM standards for concrete cubes, aggregates and cementitious testing.',
        requiredEvidence: 'Standards register with edition verification, controlled testing SOPs mapped to each standard',
        dept: 'Technical'
      },
      {
        code: 'US-SOIL-01',
        clauseGroup: 'Geotechnical & Pavement Standards',
        clauseRef: 'US / BS 1377 / EN ISO 17892 / ASTM',
        title: 'Controlled Editions of Soil, Compaction, CBR & Field Test Standards',
        description: 'Confirm controlled access to current standards for PSD, Atterberg limits, Proctor compaction, CBR, FDT, DCP and SPT testing.',
        requiredEvidence: 'Verified standard editions in Heartland, controlled worksheets & calculation verifications',
        dept: 'Technical'
      }
    ]
  }
]

export function seedQmsReferenceData(db: Db): void {
  const hasQms = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='compliance_frameworks'").get()
  if (!hasQms) return

  const insFw = db.prepare(
    `INSERT OR IGNORE INTO compliance_frameworks
     (code, name, edition, kind, authority, description, scope_notes, is_applicable, is_system)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`
  )
  const getFwId = db.prepare('SELECT id FROM compliance_frameworks WHERE code = ?')
  const insReq = db.prepare(
    `INSERT OR IGNORE INTO compliance_requirements
     (framework_id, requirement_code, clause_group, clause_ref, title, description, required_evidence, responsible_department)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )

  for (const fw of FRAMEWORKS) {
    insFw.run(fw.code, fw.name, fw.edition, fw.kind, fw.authority, fw.description, fw.scopeNotes, fw.isApplicable)
    const fwRow = getFwId.get(fw.code) as { id: number } | undefined
    if (!fwRow) continue
    for (const r of fw.requirements) {
      insReq.run(fwRow.id, r.code, r.clauseGroup, r.clauseRef, r.title, r.description, r.requiredEvidence, r.dept)
    }
  }
}
