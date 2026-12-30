// maestro-assess-report — Workflow chunk C of the Cassiopeia security assessment.
// ============================================================================
// Chunk C is the sequential tail: cross-validation, second chain touch,
// severity calibration, cloud analysis, compliance, and the report pipeline.
//   - 4    crossval-qa        (exploit-validate + cross-validate + SAST enrich)
//   - 4.5  chain-analysis     (Touch 2 — validate hypotheses vs exploit results)
//   - 4.6  (lead)             (post-exploitation; script stops for it when in scope)
//   - 4.7  verifier           (Verdict Gate — every assessment)
//   - 4.75 severity-calibrator(re-rate by exploitation outcome)
//   - 4.8  cloud-analysis     (Cloud Companion Report; cloud scope only)
//   - 4.85 identity-analysis, 4.9 ai-analysis, 4.92 post-exploit-analysis (in scope only)
//   - 5a   compliance         (OWASP/NIST/PCI/CVSS mapping)
//   - 5b   report-writer      (full markdown report; writes in its own 6 chunks)
//   - 5b.5 report-enrichment  (validate quality, fill gaps, re-fetch evidence)
//   - 5c   pdf-renderer        (markdown → PDF, bind to assessment row)
//
// Invoked by the interactive `/assess` lead after it re-authenticates (the
// post-3.5 refresh). Every agent reads chunk A+B checkpoints off disk. The
// report agents do NOT write reports/{agent}-results.json (checkpoint_file is
// null in team-assessment.yml); they emit markdown/PDF, captured via REPORT_SCHEMA.
//
// args: chunk A/B shape PLUS:
//   reports: { main: "reports/acme-assessment-2026-06-03.md",
//              sast: "reports/acme-sast-2026-06-03.md",
//              cloud:"reports/acme-cloud-2026-06-03.md" | null,
//              identity, ai, campaign: same pattern, null when not in scope }
//   authRole:           role from get_auth_role (severity Rule 8)
//   authContexts:       the real sign-ins for each role, for the verifier
//   postExploitInScope: true when post_exploitation is set; the script then stops
//                       after phase 4.5 so the lead can run phase 4.6
//   postExploitRan:     true only when phase 4.6 really ran
//   startAt:            "verifier" to resume after a stop; leave out otherwise
//   expectedCounts: { "crossval-qa":15, "chain-analysis":4 }  // chain Touch 2
// ============================================================================

export const meta = {
  name: 'maestro-assess-report',
  description: 'Cassiopeia assessment chunk C — crossval, chain-validate, verdict gate, severity calibration, companion analyses, compliance, report, PDF',
  phases: [
    { title: 'Cross-Validation' }, { title: 'Chain Validate' }, { title: 'Verdict Gate' }, { title: 'Severity Calibration' },
    { title: 'Cloud Analysis' }, { title: 'Identity Analysis' }, { title: 'AI Analysis' }, { title: 'Post-Exploitation Analysis' }, { title: 'Compliance' }, { title: 'Report' },
    { title: 'Report Enrichment' }, { title: 'PDF' },
  ],
}

// Worker agents that report tests + write a checkpoint JSON.
const AGENT_RESULT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['agent', 'status', 'test_results', 'finding_ids', 'summary', 'results_file'],
  properties: {
    agent: { type: 'string' },
    status: { type: 'string', enum: ['COMPLETE', 'AUTH_EXPIRED', 'BLOCKED'] },
    test_results: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['test_id', 'status', 'finding_count', 'notes'],
        properties: {
          test_id: { type: 'string' },
          status: { type: 'string', enum: ['PASS', 'FAIL', 'N_A', 'BLOCKED'] },
          finding_count: { type: 'integer' }, notes: { type: 'string' },
        },
      },
    },
    finding_ids: { type: 'array', items: { type: 'string' } },
    summary: {
      type: 'object', additionalProperties: false,
      required: ['total', 'pass', 'fail', 'n_a', 'blocked'],
      properties: {
        total: { type: 'integer' }, pass: { type: 'integer' }, fail: { type: 'integer' },
        n_a: { type: 'integer' }, blocked: { type: 'integer' },
      },
    },
    results_file: { type: 'string' },
  },
}

// The verifier runs no numbered tests, so it reports verdicts instead.
const VERIFIER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['agent', 'status', 'verified_finding_ids', 'refuted_finding_ids', 'candidate_finding_ids', 'results_file', 'notes'],
  properties: {
    agent: { type: 'string' },
    status: { type: 'string', enum: ['COMPLETE', 'AUTH_EXPIRED', 'BLOCKED'] },
    verified_finding_ids: { type: 'array', items: { type: 'string' } },
    refuted_finding_ids: { type: 'array', items: { type: 'string' } },
    candidate_finding_ids: { type: 'array', items: { type: 'string' } },
    results_file: { type: 'string' },
    notes: { type: 'string' },
  },
}

// Reporting agents that emit markdown/PDF artifacts instead of a test checkpoint.
const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['agent', 'status', 'outputs', 'notes'],
  properties: {
    agent: { type: 'string' },
    status: { type: 'string', enum: ['COMPLETE', 'BLOCKED'] },
    outputs: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['kind', 'path'],
        properties: {
          kind: {
            type: 'string',
            enum: ['main_markdown', 'sast_markdown', 'cloud_markdown', 'identity_markdown', 'ai_markdown', 'campaign_markdown', 'main_pdf', 'sast_pdf', 'cloud_pdf', 'identity_pdf', 'ai_pdf', 'campaign_pdf'],
          },
          path: { type: 'string' },
        },
      },
    },
    notes: { type: 'string' },
  },
}

function stableContext(a) {
  return [
    '=== STABLE ASSESSMENT CONTEXT ===',
    `Target: ${a.target}`,
    `Scope summary: ${a.scopeSummary || 'see config/scope.yml'}`,
    `Repo path: ${a.repoPath || 'n/a'}`,
    `Cloud accounts in scope: ${a.cloudInScope ? (a.cloudAccounts || 'see scope.yml') : 'n/a'}`,
    `Identity targets in scope: ${a.identityInScope ? (a.identityTargets || 'see scope.yml') : 'n/a'}`,
    `AI targets in scope: ${a.aiInScope ? (a.aiTargets || 'see scope.yml') : 'n/a'}`,
    'Auth: real bearer token provided in YOUR TASK below (use the literal value, never a placeholder)',
    `Assessment ID: ${a.assessmentId || 'n/a'}`,
    `Report version: ${a.reportVersion || 1}`,
  ].join('\n')
}

const ANALYSIS_RULES = [
  'Follow your agent instructions exactly. Analysis/report agents must NOT',
  're-scan or re-exploit — read the prior checkpoints off disk. Write your',
  'output (checkpoint JSON or markdown/PDF) BEFORE returning, then return the',
  'structured result object.',
]
// The verifier is the exception: it has to send live requests to prove a finding.
const VERIFIER_RULES = [
  'Follow your agent instructions exactly. You DO send live requests, but only',
  'through verify_finding, only at in-scope targets, and only non-destructively.',
  'Do not scan for new issues. Write your checkpoint BEFORE returning, then',
  'return the structured result object.',
]

function dispatch(a, priorCheckpoints, task, rules = ANALYSIS_RULES) {
  const checkpoints = priorCheckpoints && priorCheckpoints.length
    ? priorCheckpoints.map((c) => `- ${c}`).join('\n')
    : '(none)'
  return [
    stableContext(a), '',
    '=== PRIOR PHASE CHECKPOINTS ===', checkpoints, '',
    '=== YOUR TASK ===', task, '',
    `Current bearer token (use this literal value in every authenticated request): ${a.authToken || 'NONE — run unauthenticated tests only'}`,
    '',
    ...rules,
    '',
    'NON-INTERACTIVE EXECUTION: you run inside a background Workflow chunk with NO',
    'user to answer prompts. NEVER call request_user_guidance, prompt_for_otp,',
    'prompt_for_input, or any tool that waits for user input, and never block',
    'waiting for a response — it hangs the whole chunk. If something needs a human',
    'decision, document it, note the reason, and continue.',
  ].join('\n')
}

// All upstream checkpoints chunk C agents may read.
function allCheckpoints(a) {
  const cp = [
    'reports/recon-infra-results.json', 'reports/sast-scan-results.json',
    'reports/sast-analysis-results.json', 'reports/web-security-results.json',
    'reports/api-graphql-results.json', 'reports/chain-analysis-results.json',
  ]
  if (a.cloudInScope) {
    cp.push('reports/cloud-recon-results.json', 'reports/cloud-exploit-results.json')
  }
  if (a.identityInScope) {
    cp.push('reports/identity-recon-results.json', 'reports/identity-exploit-results.json')
  }
  if (a.aiInScope) {
    cp.push('reports/ai-recon-results.json', 'reports/ai-redteam-results.json')
  }
  return cp
}

// Defensive: a Workflow caller may pass `args` as a JSON STRING rather than an
// object (the /assess lead has done this). When it does, every `args.field`
// reads undefined. Normalize first; use `A` for all field reads below.
const A = (typeof args === 'string') ? JSON.parse(args) : (args || {})
const counts = { 'crossval-qa': 15, 'chain-analysis': 4, ...(A?.expectedCounts || {}) }
const reports = { ...(A.reports || {}) }
// If the lead left out a companion's path, name it after the main report so it
// still gets written, cross-referenced and rendered.
const companionPath = (kind) => (reports.main && reports.main.includes('-assessment-')
  ? reports.main.replace('-assessment-', `-${kind}-`)
  : `reports/${A.reportPrefix || 'assessment'}-${kind}.md`)
if (A.cloudInScope) reports.cloud = reports.cloud || companionPath('cloud')
if (A.identityInScope) reports.identity = reports.identity || companionPath('identity')
if (A.aiInScope) reports.ai = reports.ai || companionPath('ai')
if (A.postExploitRan) reports.campaign = reports.campaign || companionPath('campaign')
const cp = allCheckpoints(A)
const workerResults = []
const reportOutputs = []
// Every markdown report this run should produce, and so every PDF expected.
const expectedReports = [
  reports.main || 'reports/<prefix>-assessment-<date>.md',
  reports.sast,
  A.cloudInScope && reports.cloud,
  A.identityInScope && reports.identity,
  A.aiInScope && reports.ai,
  A.postExploitRan && reports.campaign,
].filter(Boolean)
const companionList = expectedReports.join(', ')

function summarize(list) {
  return list.filter(Boolean).map((r) => ({
    agent: r.agent, status: r.status, total: r.summary?.total ?? 0,
    finding_count: r.finding_ids?.length ?? 0, results_file: r.results_file,
  }))
}
function shortWorkers(list) {
  return list.filter(Boolean)
    .filter((r) => counts[r.agent] != null && r.summary && r.summary.total < counts[r.agent])
    .map((r) => `${r.agent}: returned ${r.summary.total}/${counts[r.agent]} tests`)
}
function expiredWorkers(list) {
  return list.filter(Boolean).filter((r) => r.status === 'AUTH_EXPIRED').map((r) => r.agent)
}

// Stop here and hand back to the lead. Used when the lead has to do something
// before the Verdict Gate can run or its result can be trusted. The lead then runs
// this same script again with startAt: 'verifier', which skips phases 4 and 4.5.
function stopEarly(stoppedAt, reason) {
  log(`⚠ stopped before the report at ${stoppedAt}: ${reason}`)
  return {
    chunk: 'report',
    stopped_at: stoppedAt,
    stop_reason: reason,
    resume_with: { startAt: 'verifier' },
    workers: summarize(workerResults),
    verdicts: null,
    report_outputs: [],
    pdf_paths: [],
    short_returns: shortWorkers(workerResults),
    auth_expired: expiredWorkers(workerResults),
    needs_redispatch: true,
  }
}

if (A.startAt && A.startAt !== 'verifier') {
  throw new Error(`Unknown startAt "${A.startAt}". Leave it out, or use "verifier".`)
}

if (A.startAt !== 'verifier') {
  // === Phase 4: cross-validation + QA + SAST enrichment =======================
  phase('Cross-Validation')
  const crossval = await agent(
    dispatch(A, cp, 'Run crossval-qa (XVAL-01..15). Validate SAST findings against live endpoints, re-test every critical/high finding end-to-end, assign a 1–10 confidence score per finding, flag false positives, check coverage gaps against the test matrix, and enrich the SAST companion with DAST evidence. XVAL-12 (cloud) / XVAL-13 (cloud+repo) are N_A when cloud is out of scope; XVAL-14 (identity) / XVAL-15 (identity+repo) are N_A when identity is out of scope — reconcile XVAL-14/15 against identity-exploit evidence, never re-spray (Lockout Mandate). Write reports/crossval-qa-results.json.'),
    { agentType: 'crossval-qa', schema: AGENT_RESULT_SCHEMA, phase: 'Cross-Validation', label: 'crossval-qa' },
  )
  workerResults.push(crossval)

  // === Phase 4.5: chain-analysis Touch 2 (validate) ===========================
  phase('Chain Validate')
  const chainValidate = await agent(
    dispatch(A, [...cp, 'reports/crossval-qa-results.json'], 'Run chain-analysis Touch 2 (CHAIN-05..08 — validate). Confirm or refute each hypothesized chain against the actual exploit + cross-validation results, compute combined severity, and do the defense-in-depth analysis. Update reports/chain-analysis-results.json with validated chains.'),
    { agentType: 'chain-analysis', schema: AGENT_RESULT_SCHEMA, phase: 'Chain Validate', label: 'chain-analysis:validate' },
  )
  workerResults.push(chainValidate)

  if (!crossval || !chainValidate) {
    return stopEarly('cross-validation', 'crossval-qa or chain-analysis returned nothing. Re-dispatch the missing agent, then resume.')
  }

  // Phase 4.6 can need the user's approval, which a background script cannot ask for.
  if (A.postExploitInScope) {
    return stopEarly('post-exploitation', 'post_exploitation is in scope. Run Phase 4.6 from the lead if there is a confirmed foothold, then resume.')
  }
}

// === Phase 4.7: verifier (Verdict Gate, every assessment) ====================
// Must finish before calibration and the report: both treat an unverified finding
// as an unproven candidate, so without this step they have nothing to rely on.
phase('Verdict Gate')
const verdictInputs = [...cp, 'reports/crossval-qa-results.json']
if (A.postExploitRan) verdictInputs.push('reports/post-exploit-operator-results.json')
const signInCheck = A.authToken
  ? 'First send one request that needs sign-in and confirm the token still works. If it does not, call the authenticate MCP tool. If you still cannot sign in, return status AUTH_EXPIRED and verify nothing: an expired token would make a real finding look like it does not reproduce.'
  : 'This run has no sign-in. Leave findings that need one as candidates and say why.'
const verdicts = await agent(
  dispatch(A, verdictInputs, `Run the Verdict Gate (Phase 4.7, 0 tests). ${signInCheck} Then call list_verdicts and use verify_finding on every finding from THIS assessment's checkpoints: exploitable first, then critical and high, then the rest. Use the strongest oracle that fits. The oracle decides the verdict, never you. A finding that cannot be tested live is unverifiable, not refuted. Sign-ins available for the differential oracle: ${A.authContexts || 'only the token below; if a finding needs a second identity, leave it a candidate and say why'}. Write reports/verifier-results.json.`, VERIFIER_RULES),
  { agentType: 'verifier', schema: VERIFIER_SCHEMA, phase: 'Verdict Gate', label: 'verifier' },
)
if (!verdicts) return stopEarly('verifier', 'The verifier returned nothing. Run it again; do not calibrate or report without it.')
if (verdicts.status !== 'COMPLETE') return stopEarly('verifier', `The verifier returned ${verdicts.status}: ${verdicts.notes}`)
log(`verdicts — ${verdicts.verified_finding_ids.length} verified, ${verdicts.refuted_finding_ids.length} refuted, ${verdicts.candidate_finding_ids.length} unproven`)

const validated = [...verdictInputs, 'reports/verifier-results.json']
const calibrated = [...validated, 'reports/severity-calibration-results.json']

// === Phase 4.75: severity-calibrator ========================================
phase('Severity Calibration')
const calibrate = await agent(
  dispatch(A, validated, 'Run severity-calibrator (0 tests — calibration only). Re-rate every finding by actual exploitation outcome (EXPLOITED/PARTIAL/NOT EXPLOITABLE), reachability, and chain context using every calibration rule in your instructions. Rule 1a: anchor on the oracle verdicts in reports/verifier-results.json. A claim that was never verified is not a proven exploit.' + ` Authenticated role for Rule 8: ${A.authRole || 'unknown'}. ` + ' Keep parser-internal library CVEs at full severity. Produce per-finding calibrated_severity + justification + delta. Write reports/severity-calibration-results.json. Never re-scan or re-test.'),
  { agentType: 'severity-calibrator', schema: AGENT_RESULT_SCHEMA, phase: 'Severity Calibration', label: 'severity-calibrator' },
)
workerResults.push(calibrate)
if (!calibrate) return stopEarly('severity-calibrator', 'The severity-calibrator returned nothing, so the report would be missing its adjusted ratings.')

// === Phase 4.8: cloud-analysis (cloud scope only) ===========================
if (A.cloudInScope) {
  phase('Cloud Analysis')
  const cloudAnalysis = await agent(
    dispatch(A, calibrated,
      `Run cloud-analysis (0 tests — synthesis only). Build the Cloud Companion Report at ${reports.cloud || 'reports/<prefix>-cloud-<date>.md'}: the Identity & Escalation Graph (every privesc path tagged EXPLOITED / DETECTED-ONLY / GATED), validated cloud chains (CHAIN-31..40), and detected-but-not-executed findings. Read cloud-recon/cloud-exploit checkpoints + the findings DB only — never re-scan or touch the cloud.`),
    { agentType: 'cloud-analysis', schema: REPORT_SCHEMA, phase: 'Cloud Analysis', label: 'cloud-analysis' },
  )
  reportOutputs.push(cloudAnalysis)
} else {
  log('No cloud_accounts in scope — skipping cloud-analysis (Cloud Companion Report).')
}

// === Phase 4.85: identity-analysis (in scope only) ===
if (A.identityInScope) {
  phase('Identity Analysis')
  reportOutputs.push(await agent(
    dispatch(A, calibrated, `Run identity-analysis (0 tests — synthesis only). Write the Identity Companion Report to ${reports.identity} from the identity checkpoints and the findings DB. Never re-scan, re-spray or sign in to the directory. Return it as identity_markdown.`),
    { agentType: 'identity-analysis', schema: REPORT_SCHEMA, phase: 'Identity Analysis', label: 'identity-analysis' },
  ))
}

// === Phase 4.9: ai-analysis (in scope only) ===
if (A.aiInScope) {
  phase('AI Analysis')
  reportOutputs.push(await agent(
    dispatch(A, calibrated, `Run ai-analysis (0 tests — synthesis only). Write the AI Companion Report to ${reports.ai} from the AI checkpoints and the findings DB. Never re-attack. Return it as ai_markdown.`),
    { agentType: 'ai-analysis', schema: REPORT_SCHEMA, phase: 'AI Analysis', label: 'ai-analysis' },
  ))
}

// === Phase 4.92: post-exploit-analysis (in scope only) ===
if (A.postExploitRan) {
  phase('Post-Exploitation Analysis')
  reportOutputs.push(await agent(
    dispatch(A, calibrated, `Run post-exploit-analysis (0 tests — synthesis only). Write the Post-Exploitation Campaign Report to ${reports.campaign} from the operator checkpoint and the foothold store. Never re-attack. Return it as campaign_markdown.`),
    { agentType: 'post-exploit-analysis', schema: REPORT_SCHEMA, phase: 'Post-Exploitation Analysis', label: 'post-exploit-analysis' },
  ))
}

// === Phase 5a: compliance ===================================================
phase('Compliance')
const compliance = await agent(
  dispatch(A, calibrated, 'Run compliance (mapping only). Map every finding to OWASP Top 10 2021, OWASP API Top 10, CWE, NIST 800-53, PCI-DSS, and compute CVSS v3.1 vectors. Produce the compliance coverage matrix. Write reports/compliance-results.json.'),
  { agentType: 'compliance', schema: AGENT_RESULT_SCHEMA, phase: 'Compliance', label: 'compliance' },
)
workerResults.push(compliance)

// === Phase 5b: report-writer ================================================
phase('Report')
const reportWriter = await agent(
  dispatch(A, [...calibrated, 'reports/compliance-results.json'],
    `Run report-writer. Write the full markdown report to ${reports.main || 'reports/<prefix>-assessment-<date>.md'} and the SAST companion to ${reports.sast || 'reports/<prefix>-sast-<date>.md'}${A.cloudInScope ? ` (cross-reference the Cloud Companion at ${reports.cloud})` : ''}${A.identityInScope ? ` (cross-reference the Identity Companion at ${reports.identity})` : ''}${A.aiInScope ? ` (cross-reference the AI Companion at ${reports.ai})` : ''}${A.postExploitRan ? ` (cross-reference the Campaign Report at ${reports.campaign})` : ''}. Read reports/verifier-results.json: describe a finding as proven ONLY if it is verified there, name the oracle, and label everything else an unproven candidate. Render BOTH original and calibrated severity. Write in 6 sequential chunks using the <!-- REPORT_CONTINUE --> sentinel to stay under the 32K output-token limit (Write chunk 1, Edit/append chunks 2–6). Include the full coverage checklist, exploitation summary matrix, and per-phase walkthrough.`),
  { agentType: 'report-writer', schema: REPORT_SCHEMA, phase: 'Report', label: 'report-writer' },
)
reportOutputs.push(reportWriter)

// === Phase 5b.5: report-enrichment ==========================================
phase('Report Enrichment')
const enrichment = await agent(
  dispatch(A, [...calibrated, 'reports/compliance-results.json'], `Run report-enrichment. Validate ${companionList || 'the main report'} against the 12 quality checks (banned vague words, placeholder tokens, missing evidence, incomplete tables, count mismatches). Re-execute MCP tools to fill any gap you find. Enforce ALL-means-ALL. Correct any finding described as proven that is not verified in reports/verifier-results.json. Return the validated markdown paths.`),
  { agentType: 'report-enrichment', schema: REPORT_SCHEMA, phase: 'Report Enrichment', label: 'report-enrichment' },
)
reportOutputs.push(enrichment)

// === Phase 5c: pdf-renderer =================================================
phase('PDF')
const pdf = await agent(
  dispatch(A, [], `Run pdf-renderer. Convert the validated markdown reports (${companionList}) to PDF by calling the **generate_pdf_report** MCP tool for EACH report, passing **markdown_path** (the absolute path to the on-disk .md file) and the assessment_id (the 'Assessment ID' from your STABLE context). CRITICAL: pass markdown_path, NOT markdown_content — the tool reads the file from disk and renders it FAITHFULLY; passing the file's content inline lets a long report get silently condensed (this is how a 67-page report once shipped as 7 pages). The tool renders AND uploads to the cloud Reports dashboard in ONE step. Do NOT shell out to md-to-pdf.js directly: that skips the cloud upload and the report never appears in the app. After each call you MUST do BOTH checks before reporting that PDF as produced: (1) upload_status === 'ok', AND (2) independently confirm the PDF exists and is non-zero on disk — run \`ls -la <output.pdf>\` and confirm it is present and a plausible size for the source markdown (a multi-hundred-KB report must NOT render to a few KB; if it does, the render is truncated — re-render via markdown_path and re-check). If ANY render produced no file, a 0-byte/tiny file, or upload_status !== 'ok', do NOT report success for it — escalate with the assessment_id, the path, the on-disk size, and the status. Only return PDF paths you have verified exist non-empty on disk. As part of your end-of-run promotion (alongside complete_assessment and promote_tool_provenance), ALSO call **promote_execution_meta** with the same assessment_id — it imports the reports/*-results.json checkpoints into the execution-overview store and pushes the per-test results + scope decisions to the cloud so the Assessment Execution Overview is populated.`),
  { agentType: 'pdf-renderer', schema: REPORT_SCHEMA, phase: 'PDF', label: 'pdf-renderer' },
)
reportOutputs.push(pdf)

// === Assemble return ========================================================
const shortReturns = shortWorkers(workerResults)
const authExpired = expiredWorkers(workerResults)
const pdfPaths = reportOutputs.filter(Boolean).flatMap((r) => (r.outputs || []).filter((o) => o.kind.endsWith('_pdf')).map((o) => o.path))

// PDF completeness gate. The pdf-renderer must produce one PDF per written
// report. A renderer that fails silently (pdf_paths: []) must count as a
// shortfall so the lead re-dispatches instead of shipping a run without PDFs.
if (pdfPaths.length < expectedReports.length) {
  shortReturns.push(`pdf-renderer: produced ${pdfPaths.length}/${expectedReports.length} PDFs (missing/failed render — re-dispatch with markdown_path + on-disk stat check)`)
}

if (shortReturns.length) log(`⚠ short returns (lead should re-dispatch): ${shortReturns.join('; ')}`)
if (authExpired.length) log(`⚠ AUTH_EXPIRED reported by: ${authExpired.join(', ')}`)
log(`chunk C complete — reports: ${pdfPaths.length} PDFs, output tokens this run: ${Math.round(budget.spent() / 1000)}k`)

return {
  chunk: 'report',
  stopped_at: null,
  workers: summarize(workerResults),
  verdicts: {
    verified: verdicts.verified_finding_ids,
    refuted: verdicts.refuted_finding_ids,
    candidate: verdicts.candidate_finding_ids,
    results_file: verdicts.results_file,
    notes: verdicts.notes,
  },
  report_outputs: reportOutputs.filter(Boolean).flatMap((r) => (r.outputs || []).map((o) => ({ agent: r.agent, ...o }))),
  pdf_paths: pdfPaths,
  short_returns: shortReturns,
  auth_expired: authExpired,
  needs_redispatch: shortReturns.length > 0 || authExpired.length > 0,
}
