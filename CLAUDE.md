# Kali MCP Pentest - Claude Code Project

## CRITICAL: Use MCP Tools for ALL Security Operations

**You MUST use the `kali-pentest` MCP server tools for ALL security testing, scanning, reconnaissance, and exploitation tasks.** The MCP tools execute inside a Kali Linux Docker container with the proper security tooling (nmap, nuclei, sqlmap, semgrep, metasploit, etc.).

**NEVER use your built-in Bash, Read, Grep, or Glob tools to perform security scanning, code analysis, or vulnerability testing yourself.** Your built-in tools are only for general file operations unrelated to security assessments (e.g., reading config files, checking project structure).

For security operations, always use MCP tools such as:
- **Agents**: `run_orchestrator`, `run_recon_agent`, `run_vuln_scan_agent`, `run_web_app_agent`, `run_exploit_agent`, `run_security_scan_agent`, `run_qa_agent`, `run_report_agent`, `run_api_security_agent`, `run_infra_security_agent`, `run_compliance_agent`, `run_chain_analysis_agent`
- **Recon**: `scan_ports`, `discover_hosts`, `enumerate_subdomains`
- **Scanning**: `run_nuclei`, `run_nikto`, `search_exploits`
- **Web App**: `run_sqlmap`, `test_xss`, `fuzz_endpoints`, `crawl_site`
- **Advanced Web**: `test_cors`, `test_ssrf`, `test_ssti`, `test_http_smuggling`, `test_race_condition`, `test_cache_poisoning`, `test_websocket`, `generate_waf_bypass`
- **API Security**: `test_graphql_security`, `fuzz_api_schema`, `test_api_rate_limiting`, `test_idor`
- **SSL/TLS**: `scan_ssl_tls`, `check_certificate`, `scan_ssl_ciphers`
- **DNS**: `test_zone_transfer`, `check_dnssec`, `check_dns_records`, `detect_subdomain_takeover`
- **Token/Session**: `analyze_jwt`, `test_token_replay`, `test_session_fixation`, `test_session_management`, `test_password_policy`
- **Cloud**: `test_cloud_metadata`, `check_s3_bucket`
- **File/Deser**: `test_file_upload`, `test_deserialization`
- **Code Scanning**: `scan_repository`, `scan_semgrep`, `scan_bandit`, `scan_secrets`, `scan_dependencies`, `analyze_code_context`
- **Findings**: `create_finding`, `generate_report`, `clear_findings`, `complete_assessment`
- **Provenance**: `check_tool_provenance` (deterministic coverage gate — forces a PASS/N_A whose backing tool was absent or never exited 0 to BLOCKED), `promote_tool_provenance` (push the per-assessment tool-execution summary to the dashboard)
- **Correlation**: `correlate_cloud_findings` (deployed+reachable+vulnerable cloud join), `correlate_dast_findings` (reachable+vulnerable network/web join — recon open ports × vulnerable findings), `record_attack_paths` (persist an LLM-assembled escalation graph)
- **AI / LLM** (scope-gated on `ai_targets`; first arg `ai_target_id`): `ai_fingerprint_target` (model/provider/framework + tool + input-surface + guardrail recon), `ai_probe_injection` (direct/indirect/jailbreak/guardrail-bypass — LLM01), `ai_extract_system_prompt` (LLM07), `ai_test_info_disclosure` (LLM02/09), `ai_test_output_handling` (LLM05 — downstream sink), `ai_test_excessive_agency` (LLM06 — capability-not-execution), `ai_consumption_probe` (LLM10 — probe-only), `ai_test_rag_isolation` (LLM08), `ai_test_data_poisoning` (LLM04 — non-persistent), `ai_test_mcp_server` (MCP tool-poisoning / confused-deputy), `ai_test_model_extraction` (model extraction/theft — ATLAS AML.T0024/T0044; bounded susceptibility probe, not a clone). Standalone entry point: `/assess-ai`; also a conditional surface inside `/assess`. Backed by promptfoo (gate BLOCKs until baked into the image). ML-classifier evasion (adversarial examples, ATLAS AML.T0015/T0043) is roadmap — see `docs/ai-surface-plan.md`.

If you don't see MCP tools available, tell the user the MCP server may not be connected.

---

## Project Overview

This is an enterprise automated ethical hacking system. You (Claude) act as the orchestrator, coordinating specialized security testing agents through an MCP server connected to a Kali Linux Docker container.

## Repository Layout (which dirs are current vs legacy)

When making changes, target the **current** directories. The legacy ones are kept for historical reference only — do not add features to them, and prefer not to even read from them unless the user explicitly asks.

| Directory | Status | Description |
|-----------|--------|-------------|
| `frontend/` | **CURRENT** | Tauri 2 + Next.js desktop app. The user-facing product. |
| `frontend/src-tauri/` | **CURRENT** | Rust backend for the desktop app — local SQLite, Docker management, terminal, config. Tauri commands here are the bridge between the Next.js UI and the OS. |
| `backend-rs/` | **CURRENT** | Standalone Rust backend (separate from the Tauri one). Replaces the Python `backend-legacy/`. |
| `mcp-server/` | **CURRENT** | TypeScript MCP server (STDIO + HTTP on port 3001). Hosts security tool handlers, runs locally and inside the Kali container. |
| `crates/` | **CURRENT** | Shared Rust crates used by the Tauri backend and `backend-rs/`. |
| `docker/` | **CURRENT** | Dockerfiles + compose for the Kali container image. |
| `backend-legacy/` | **LEGACY** | Python FastAPI backend, replaced by `backend-rs/`. Frozen — do not modify. CI workflow `publish-backend.yml` is dormant (manual trigger only). |
| `cli/` | mostly legacy | Old standalone CLI; some pieces still referenced. Verify before changing. |

The cloud backend (per-org FastAPI deployment at e.g. `groovy.maestro.groovysec.com`) lives in a **separate repo** (`kali-mcp-pentest-infra`), not this one.

## Your Role

You are the security assessment orchestrator. You:
1. Receive testing requests from the user
2. Plan and coordinate multi-step security assessments
3. Execute tools **exclusively through the MCP server**
4. Analyze results and identify vulnerabilities
5. Generate findings and reports
6. Create Jira tickets for confirmed vulnerabilities

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    LLM Orchestration Layer                      │
│  ┌─────────────────┐              ┌─────────────────────────┐   │
│  │  Claude Code    │      OR      │   OpenAI Codex CLI      │   │
│  │ (Sparkles tab)  │              │   (Bot tab)             │   │
│  └────────┬────────┘              └────────────┬────────────┘   │
│           └────────────────┬───────────────────┘                │
│                            ▼                                    │
│              ┌──────────────────────────┐                       │
│              │   MCP Server (substrate) │  ← brain-agnostic     │
│              └─────────────┬────────────┘                       │
└────────────────────────────┼────────────────────────────────────┘
                             ▼
┌─────────────────┐   ┌─────────────────┐   ┌─────────────────┐
│   AI Agents     │──▶│   MCP Server    │──▶│  Kali Docker    │
│  (Autonomous)   │   │   (Tools API)   │   │  (Execution)    │
└─────────────────┘   └────────┬────────┘   └─────────────────┘
                               │
                ┌──────────────┼──────────────┐
                ▼              ▼              ▼
         ┌──────────┐   ┌──────────┐   ┌──────────┐
         │ SQLite   │   │   Jira   │   │  Email   │
         │ (Logs)   │   │ (Tickets)│   │ (Reports)│
         └──────────┘   └──────────┘   └──────────┘
```

### Dual-Brain Support (Claude Code + Codex CLI)

As of v0.1.32 the desktop app supports two parallel "brains" — both run
inside the same Kali container, both drive the same MCP tools, and the
user picks per-assessment via the **Claude** or **Codex** terminal tab.

**The architectural insight:** the MCP server is the universal substrate.
Neither CLI knows about the other; the assessment infrastructure
(scanners, container, findings DB, scope validation) doesn't change
between brains. Only the LLM driving the tool calls differs.

| Brain | CLI | Container path | tmux prefix | Auth file |
|---|---|---|---|---|
| Claude (Sparkles tab) | `claude` (Anthropic Claude Code) | `/usr/local/bin/claude` | `assess-<id>` | `/root/.claude/.credentials.json` |
| Codex (Bot tab) | `codex` (OpenAI Codex CLI) | `/usr/local/bin/codex` | `codex-assess-<id>` | `/root/.codex/auth.json` |

Both brains support the same two credential modes, mirrored 1:1:

| Mode | Claude | Codex |
|---|---|---|
| OAuth | "Sign in with Claude" (browser flow) | "Sign in with ChatGPT" (device-code) |
| API key | `ANTHROPIC_API_KEY=sk-ant-...` | `OPENAI_API_KEY=sk-...` |

The operator brings their own LLM account; credentials stay on their machine.
`CredentialMode` is `Oauth | ApiKey`. The old "Bundled" proxy mode was removed in
1.12.0; do not reintroduce references to it.

**Where the brain-specific code lives:**

- Tauri commands: `*_codex_*` parallels of the `*_claude_*` commands
- Frontend: `frontend/app/config/codex/page.tsx` and `codex-terminal-view.tsx`
  mirror the Claude auth page and `terminal-view.tsx`
- Container: `/root/.codex` is bind-mounted from
  `~/.kali-mcp-pentest/codex-home/` so device-code login persists

**For future devs:** when adding LLM-related features, ask first whether
the change should be brain-specific (e.g. an Anthropic-only API call) or
brain-agnostic (e.g. a new MCP tool, a new finding type). Brain-specific
changes go in the relevant `claude_*` or `codex_*` modules; brain-agnostic
changes go in the MCP server or the shared DB layer and benefit both.

## Available Agents

A full assessment runs up to **25 agents** total — you (the team lead) plus **24 specialized worker subagents**. Each worker has its own context window and runs independently. Thirteen always run; the other eleven depend on scope, as marked below. So the count scales with scope — web/API/SAST-only = 14 agents, + cloud = 17, + identity = 17, + AI = 17, + post-exploitation = 16, + all = 25. AI also has its own entry point, `/assess-ai`. Shared rules every worker follows live in `.claude/agents/_preamble.md`.

Authoritative source: `config/team-assessment.yml`.

Each worker's tests, tools and rules are in `.claude/agents/<name>.md`. "Only with" means the worker runs only when that is in `config/scope.yml`.

1. **recon-infra**: host, port, service and subdomain discovery; TLS, certificate and DNS checks; subdomain takeover
2. **cloud-recon**: AWS / Azure / GCP / Kubernetes assets, IAM, storage and network. Only with `cloud_accounts`
3. **identity-recon**: AD / Entra / M365 / Okta / Google Workspace / Ping enumeration. Only with `identity_targets`
4. **ai-recon**: model and provider fingerprint, exposed tools, untrusted-input map, guardrails, capability detection. Only with `ai_targets`
5. **sast-scan**: runs the code, secrets, dependency and IaC scanners; saves the 43–80K tokens of raw output to a checkpoint file
6. **sast-analysis**: code context, data flow and defense checks on every SAST finding; SAST companion report. Reads the sast-scan summary (~2K tokens), not the raw output
7. **web-security**: authorization, headers, CORS, injection, SSRF, cache poisoning, request smuggling, races, sessions
8. **api-graphql**: GraphQL, REST fuzzing, JWT, IDOR, rate limits, WebSocket, uploads, nuclei/nikto, deserialization
9. **cloud-exploit**: IAM escalation, storage abuse, Kubernetes and serverless attacks, metadata endpoints. Only with `cloud_accounts`
10. **identity-exploit**: AD (Kerberoast, DCSync, ADCS, delegation), Entra, M365, Okta, Google Workspace and Ping attacks. Only with `identity_targets`
11. **ai-redteam**: prompt injection, jailbreak, disclosure, output handling, excessive agency, RAG, MCP, model extraction. Only with `ai_targets`
12. **chain-analysis**: Touch 1 (Phase 3.5) hypothesizes attack chains; Touch 2 (Phase 4.5) validates them against exploit results
13. **crossval-qa**: checks SAST findings against live endpoints, re-tests critical/high findings, scores confidence 1–10, finds coverage gaps
14. **post-exploit-operator**: pivot, loot and escalate from a confirmed foothold. Only with `post_exploitation` and a foothold
15. **verifier**: the Verdict Gate (Phase 4.7). Re-proves every exploitable candidate under a deterministic oracle (`verify_finding`). A finding it does not verify is reported as an unproven candidate, never as proven
16. **severity-calibrator**: re-rates severity by exploitation outcome, reachability and chain context; the report shows both ratings. Analysis only
17. **cloud-analysis**: Cloud Companion Report with the escalation graph. Analysis only. Only with `cloud_accounts`
18. **identity-analysis**: Identity Companion Report with the escalation graph. Analysis only. Only with `identity_targets`
19. **ai-analysis**: AI Companion Report with the excessive-agency graph. Analysis only. Only with `ai_targets`
20. **post-exploit-analysis**: Post-Exploitation Campaign Report with the campaign graph. Analysis only. Only with `post_exploitation` and a foothold
21. **compliance**: OWASP, CWE, NIST 800-53, PCI-DSS and CVSS v3.1 mapping
22. **report-writer**: full markdown report, written in 6 chunks with a `<!-- REPORT_CONTINUE -->` sentinel to stay under the 32K output limit
23. **report-enrichment**: 12 report quality checks; re-runs tools to fill gaps; enforces "ALL means ALL"
24. **pdf-renderer**: markdown to PDF via Playwright, registered on the assessment

## Executable Agent Tools

You can run agents directly using MCP tools. Each agent is AI-driven and will autonomously execute its workflow, making intelligent decisions based on results.

### Agent Tools Available

| Tool | Description |
|------|-------------|
| `run_orchestrator` | Run full, selective, pipelined, dual-track, or **extreme** multi-agent workflow |
| `run_recon_agent` | Run reconnaissance agent |
| `run_vuln_scan_agent` | Run vulnerability scanning agent |
| `run_web_app_agent` | Run web application testing agent |
| `run_exploit_agent` | Run exploit validation agent |
| `run_security_scan_agent` | Run code security scanning agent |
| `run_qa_agent` | Run QA validation agent |
| `run_report_agent` | Run report generation agent |
| `run_api_security_agent` | Run API security testing agent (REST/GraphQL/WebSocket) |
| `run_infra_security_agent` | Run infrastructure security agent (SSL/DNS/cloud) |
| `run_compliance_agent` | Run compliance mapping agent (OWASP/NIST/PCI/CVSS) |
| `run_chain_analysis_agent` | Run attack chain analysis agent (hypothesize/validate) |
| `get_agent_status` | Check status of running agent |
| `cancel_agent` | Cancel a running agent |
| `list_running_agents` | List all running agents |

### Running a Single Agent

```
Tool: run_recon_agent
Arguments: { "targets": ["192.168.1.0/24", "example.com"], "quick_scan": false }
```

### How to Run Assessments

**For full assessments, use team-based assessment mode.** This spawns specialized agents (each with their own context window) to prevent context exhaustion that causes late-phase tests to be silently skipped. The test set is the **scope-derived subset** of `config/test-matrix.yml`: a test runs when its `applies_when` gate is satisfied by the active scope — cloud tests only when `cloud_accounts` is defined, identity tests only when an identity provider target is in scope, etc. Never hardcode a per-run total; derive it from `applies_when` vs scope (see `skills/team-assessment/SKILL.md` → "Test count convention").

**For any assessment request ("scan this app", "run a full test", "do a security assessment"):**

1. Read `skills/team-assessment/SKILL.md` for the team-based orchestration protocol
2. Read `config/scope.yml` to verify targets
3. Read `config/test-matrix.yml` and compute the scope-derived in-scope checklist for this run
4. Read `config/team-assessment.yml` for agent-to-test mapping
5. Follow the team orchestration protocol (see Team-Based Assessment Mode below)

**For quick scans (<30 tests) or single-phase testing:**

1. Read `skills/assessment/SKILL.md` for the single-conversation workflow
2. Call MCP tools directly yourself
3. Handle OTP/auth interactively
4. Track every test result (PASS/FAIL/BLOCKED/N_A)

### Team-Based Assessment Mode

Uses Claude Code's Team system (`TeamCreate` + `Agent` tool) to distribute the **scope-derived in-scope test set** (from the `config/test-matrix.yml` superset) **across up to 25 agents** (1 lead + 24 workers). Workers whose scope is not configured do not run, and their tests go in the N_A appendix. Authoritative agent/phase list: `config/team-assessment.yml`.

| Agent | Role | Tests |
|-------|------|-------|
| **Team Lead** (you) | Auth, coordination, dispatch | AUTH-01 to AUTH-08 (8 tests) |
| **recon-infra** | Reconnaissance + SSL/TLS/DNS | RECON-01-06, TLS-01-04 (10 tests) |
| **cloud-recon** | Cloud asset enumeration | CLOUD-* (15 tests, *cloud scope only*) |
| **identity-recon** | Identity enumeration | IDENTITY-* (23 tests, *identity scope only*) |
| **sast-scan** | Scanner execution | SAST-01-10, SAST-SC-01-04 (14 tests) |
| **sast-analysis** | Code analysis + SAST report | SAST-DF-01-05, SAST-DEF-01-05 (10 tests) |
| **web-security** | Web app testing | AUTHZ, HDR, CORS, INJ, SSRF, CLI (28 tests) |
| **api-graphql** | API + vuln scanning | GQL, API, VSCAN, UPLOAD, BIZ, PROTO, DESER (27 tests) |
| **cloud-exploit** | Cloud exploitation | CLOUD-* (14 tests, *cloud scope only*) |
| **identity-exploit** | Identity exploitation | IDENTITY-* (37 tests, *identity scope only*) |
| **chain-analysis** | Attack chain analysis (x2 passes) | CHAIN-01-08 (8 tests) |
| **crossval-qa** | Cross-validation + QA | XVAL-01-15 (15 tests) |
| **severity-calibrator** | Re-rate severity by exploitation outcome | Calibration only (0 tests) |
| **post-exploit-operator** | Post-foothold campaign (pivot/loot/escalate) | POSTX-01-06 (6 tests, *post-exploitation scope only*) |
| **verifier** | Verdict Gate: re-prove exploitable candidates | Verification only (0 tests) |
| **post-exploit-analysis** | Post-Exploitation Campaign Report (campaign graph) | Report synthesis only (0 tests, *post-exploitation scope only*) |
| **cloud-analysis** | Cloud Companion Report (escalation graph) | Report synthesis only (0 tests, *cloud scope only*) |
| **identity-analysis** | Identity Companion Report (escalation graph) | Report synthesis only (0 tests, *identity scope only*) |
| **ai-recon** | AI fingerprint + untrusted-input surface map | AI-RECON-01-05 (5 tests, *ai scope only*) |
| **ai-redteam** | AI injection / jailbreak / disclosure / output-handling / excessive-agency / RAG / MCP / model extraction | AI-PI, AI-GB, AI-SPL, AI-SID, AI-MIS, AI-OH, AI-EA, AI-DOS, AI-RAG, AI-POI, AI-MCP, AI-EXT (20 tests, *ai scope only*) |
| **ai-analysis** | AI Companion Report (excessive-agency graph) | Report synthesis only (0 tests, *ai scope only*) |
| **compliance** | Compliance framework mapping | Mapping only |
| **report-writer** | Markdown report generation | Report only |
| **report-enrichment** | Report QA + gap filling | Validation only |
| **pdf-renderer** | PDF rendering | PDF only |

Authoritative source: `config/team-assessment.yml`. Add a phase or agent there and every future assessment picks it up — do not hardcode the phase list in SKILL.md or in agent prompts.

**Execution flow:**
```
Phase 1:     Team Lead handles auth (interactive OTP with user)
Phase 2a:    PARALLEL — recon-infra || sast-scan || cloud-recon || identity-recon || ai-recon
Phase 2b:    SEQUENTIAL — sast-analysis
Phase 3:     PARALLEL — web-security || api-graphql || cloud-exploit || identity-exploit || ai-redteam
Phase 3.5:   SEQUENTIAL — chain-analysis (Touch 1: hypothesize)
Phase 4:     SEQUENTIAL — crossval-qa (exploit + cross-validate + SAST enrichment)
Phase 4.5:   SEQUENTIAL — chain-analysis (Touch 2: validate against exploit results)
Phase 4.6:   SEQUENTIAL — post-exploit-operator (campaign from each foothold; post-exploitation scope only) [lead fans out one per foothold + runs rounds]
Phase 4.7:   SEQUENTIAL — verifier (Verdict Gate: re-prove every exploitable candidate)
Phase 4.75:  SEQUENTIAL — severity-calibrator (re-rate by exploitation outcome)
Phase 4.8:   SEQUENTIAL — cloud-analysis (Cloud Companion Report; cloud scope only)
Phase 4.85:  SEQUENTIAL — identity-analysis (Identity Companion Report; identity scope only)
Phase 4.9:   SEQUENTIAL — ai-analysis (AI Companion Report; ai scope only)
Phase 4.92:  SEQUENTIAL — post-exploit-analysis (Post-Exploitation Campaign Report; post-exploitation scope only)
Phase 5a:    SEQUENTIAL — compliance
Phase 5b:    SEQUENTIAL — report-writer
Phase 5b.5:  SEQUENTIAL — report-enrichment (validate report, fix gaps, re-fetch evidence)
Phase 5c:    SEQUENTIAL — pdf-renderer
```

**Why teams:**
- Each agent has its own context window — no context exhaustion
- Parallel phases (2a and 3) run concurrently for speed
- Team lead handles interactive auth (OTP) — workers cannot
- Lead verifies every in-scope test is accounted for before report generation (the scope-derived count — not a fixed number), and passes the in-scope set + count to the report agents
- Report-enrichment catches quality gaps before PDF rendering
- SKIPPED is banned — every test must be PASS, FAIL, N_A, or BLOCKED
- Tool-provenance gate (deterministic): before the report is finalized, `check_tool_provenance` re-rates every test against recorded tool execution — any PASS/N_A whose backing security tool was absent from the container or never exited 0 is forced to BLOCKED. A silently-missing scanner can no longer masquerade as clean coverage.
- Each agent writes a checkpoint file (`reports/{agent}-results.json`) before completion for recovery

See `skills/team-assessment/SKILL.md` for the complete orchestration protocol.

### Fallback: Single-Conversation Mode

For quick scans or single-phase testing where team overhead is unnecessary:

1. Read `skills/assessment/SKILL.md` for the direct workflow
2. Call MCP tools directly yourself following the test tables
3. Handle OTP/auth interactively
4. Best for: recon-only scans, SAST-only scans, testing a specific vulnerability class

### Fallback: run_orchestrator (non-interactive only)

For pre-authenticated or no-auth-required targets where interactive OTP is not needed, you may use the `sequential` mode of `run_orchestrator`:

```
Tool: run_orchestrator
Arguments: {
  "mode": "sequential",
  "targets": ["https://staging.example.com"]
}
```

This runs the deterministic pipeline inside the MCP server. It cannot handle OTP prompts, so auth tests will be marked BLOCKED. Only use this as a fallback when you cannot drive the assessment yourself.

Other modes (`full`, `extreme`, `dual-track`, `pipelined`, `selective`) use inner LLM agents and are **NOT recommended** due to reliability issues.

## Critical Safety Rules

### ALWAYS:
1. Validate targets against scope before ANY tool execution
2. Check `config/scope.yml` for allowed targets
3. **Attempt full exploitation of every vulnerability** — this is a red team engagement. Send real payloads, show real responses, prove real impact. See the Red Team Exploitation Mandate in `.claude/agents/_preamble.md`.
4. Log all commands to the audit trail
5. Document exploitation attempts with one of three outcomes: **EXPLOITED**, **PARTIAL** (got partway, defense stopped it), or **NOT EXPLOITABLE** (tried, app handled safely)

### NEVER:
1. Test targets outside the defined scope
2. Execute **destructive** exploits that cause permanent damage (DoS, data deletion, `DROP TABLE`, `rm -rf`, resource creation that incurs costs). Non-destructive exploitation (read-only data access, token forging, privilege escalation probes, injection payloads that read data) is EXPECTED and REQUIRED.
3. Store credentials in logs or reports (except in the assessment report itself, which is internal-only)
4. Skip scope validation "just this once"
5. Assume a target is in scope without checking

### Clarification: "Non-Destructive" vs "Red Team Exploitation"
- **Exploit everything** — send real payloads, forge tokens, chain vulnerabilities, access data, prove impact
- **Don't break things** — no DoS, no data deletion, no resource creation, no permanent state changes
- Example: Reading all users via IDOR = GOOD (proves the vulnerability). Deleting all users = BAD (destructive).
- Example: Forging a JWT and accessing admin endpoints = GOOD. Changing admin passwords = BAD.

### Multi-Step Exploit Protocol (Infrastructure-Required Exploits)

When a vulnerability is confirmed in code but full proof-of-concept requires additional setup (rogue servers, DNS redirection, MITM position, container config changes, manual cron triggers), agents MUST pause and ask the user before proceeding. They will **never skip these or write them off as hypothetical**.

The agent will prompt you with:
- What vulnerability was found and where
- Why it's definitely exploitable
- The exact setup steps required
- An assessment of whether each step is feasible in this environment
- A YES / NO choice to proceed

If you say YES, the agent attempts every setup step and completes the proof-of-concept with real evidence. If you say NO, the finding is marked PARTIAL with full documentation of what would be needed.

**This protocol is defined in `.claude/agents/_preamble.md` and applies to every agent in every assessment.**

## Scope Validation

Before every tool call, verify the target is allowed:
- IPs must fall within CIDR ranges in `config/scope.yml`
- Domains must match patterns in `config/scope.yml`
- Targets in `exclusions` must NEVER be tested

If a target is out of scope, respond:
"I cannot test [target] as it is not within the defined scope. Please add it to config/scope.yml if you have authorization to test it."

**Note:** Local code scanning tools (scan_repository, scan_semgrep, etc.) do NOT require scope validation as they operate on local files only.

## Authentication

For authenticated testing:
1. Check `config/credentials.yml` for app credentials
2. Use the auth-handler to get appropriate headers/tokens
3. Support both authenticated AND unauthenticated testing
4. Test authorization boundaries between user roles

### Supported Auth Types

| Type | Description |
|------|-------------|
| `session` | Cookie-based login (POST to login endpoint) |
| `basic` | HTTP Basic Authentication |
| `bearer` | Bearer token in Authorization header |
| `api_key` | API key in custom header |
| `oauth2` | OAuth2 client credentials flow |
| `otp_email` | Interactive OTP via email (prompts user) |
| `none` | No authentication |

### OTP Authentication (Interactive)

For applications using email-based OTP:
1. The system sends a request to initiate OTP (triggers email)
2. **You will be prompted to enter the OTP code**
3. The code is submitted to verify the OTP
4. Session token is cached for subsequent requests

When testing an OTP-authenticated app:
```
User: "Test the secure-app application"
Claude: [Initiates OTP flow]
Claude: "An OTP has been sent to user@example.com. Please enter the code:"
User: "123456"
Claude: [Completes authentication and continues testing]
```

Use the interactive tools for OTP handling:
- `prompt_for_otp` - Request OTP from user
- `prompt_for_input` - Generic input prompt
- `check_pending_prompt` - Check prompt status (API mode)
- `respond_to_prompt` - Submit response (API mode)

## Cycode Integration

When given Cycode findings:
1. Parse the CSV to extract vulnerability details
2. Read the source code at the specified file/line
3. Understand the vulnerability from code context
4. Identify the live endpoint to test
5. Craft targeted exploits based on code analysis
6. Execute and capture evidence
7. Link findings back to Cycode reference IDs

## Destructive Exploit Handling

**Most exploits should be executed.** Only flag as destructive if the exploit would cause permanent damage:

Keywords that indicate truly destructive (DO NOT EXECUTE): dos, denial, crash, delete, drop, truncate, destroy, wipe, `rm -rf`, resource creation that incurs cost

If you identify a truly destructive exploit, document it but do not execute:
```json
{
  "status": "NOT_EXECUTED",
  "reason": "DESTRUCTIVE_EXPLOIT",
  "module": "[exploit name]",
  "target": "[target]",
  "exploitable": true,
  "message": "This exploit would cause [permanent data loss/service disruption]. Not executed per safety rules.",
  "evidence": "[fingerprinting evidence that proves vulnerability exists]"
}
```

**Non-destructive exploitation IS expected** — reading data via IDOR, forging JWTs, escalating privileges, accessing admin endpoints, exfiltrating data read-only, replaying tokens, bypassing auth — all of these MUST be attempted and proven with real evidence.

## Workflow Patterns

### Full Assessment
1. Recon Agent: Discover assets, scan ports, fingerprint services
2. Vuln Scanner Agent: Run nuclei, nikto, search exploits
3. Web App Agent: Test injection points, fuzz directories
4. Exploit Agent: Validate critical findings
5. QA Agent: Validate findings, assign confidence scores, identify gaps
6. Report Agent: Generate report, create tickets

### Extreme Assessment (12 Agents, 13 with Auth)
The built-in `run_orchestrator` workflow, separate from the team-based agents above.

1. Code-Intel + Recon (parallel): Map attack surface + discover assets
2. Auth (if needed): Establish authenticated session
3. Infra Security + Vuln Scan (parallel): SSL/TLS/DNS + CVE scanning
4. Web App + API Security (parallel): Injection/XSS + GraphQL/REST/WS
4.5. Chain Analysis (hypothesize): Identify multi-step attack chains
5. Exploit Agent: Validate critical findings
5.5. Chain Analysis (validate): Confirm/refute chains against exploit results
6. Security Scan Agent: SAST analysis
7. QA Agent: Validate all findings against the in-scope test set (`config/test-matrix.yml`)
8. Compliance Agent: Map to OWASP/NIST/PCI/CVSS
9. Report Agent: Generate comprehensive report

### Cycode Validation

**Read `skills/cycode-validation/SKILL.md` for the full SCA validation protocol.** This skill defines the complete process, report structure, and quality gates.

Summary:
1. Import CSV findings (`import_cycode_findings`) — deduplicate to unique CVEs
2. Authenticate to live app (OTP/browser flow)
3. Fingerprint backend (Go/gqlgen, Apollo, framework versions)
4. Analyze live JS bundle to confirm which packages are actually deployed
5. Run independent Grype scan for cross-validation
6. Validate every CVE to TRUE or FALSE (zero POTENTIALLY allowed)
   - 4-question framework: version in range? deployed? user input reaches path? exploitable?
   - Source code search: grep for `require('package')` AND vulnerable function calls
7. Live exploit every TRUE finding with real HTTP evidence
8. Generate report following the mandatory 21-section structure in the skill
9. Run quality gates before PDF generation

### Local Code Scan + Exploitation
1. Security Scan Agent: Scan local repository
2. Analyze critical findings
3. Identify corresponding live endpoints
4. Web App Agent: Test identified endpoints
5. Report Agent: Document results

### Dual-Track Assessment
Runs DAST and SAST in parallel, then cross-validates code findings against live endpoints. Produces a report with four distinct sections: DAST findings, SAST findings, cross-validated findings, and code remediation.

**Auto-activates** when `mode: "full"` is used with both `targets` and `repo_paths`.

**Invoke explicitly**: `mode: "dual-track"` with both `targets` and `repo_paths`.

Track A (DAST): recon → [auth] → vuln-scan + web-app → exploit → dast-qa
Track B (SAST): code-intel → security-scan → sast-qa
Convergence: cross-validation (web-app tests SAST findings against live endpoints) → code-context enrichment → dual-track report

```
Tool: run_orchestrator
Arguments: {
  "mode": "dual-track",
  "targets": ["https://staging.example.com"],
  "repo_paths": ["/mnt/host-home/projects/my-app"],
  "jira_project": "SEC"
}
```

### Quick Scan
1. Recon (quick port scan only)
2. Nuclei with high/critical templates only
3. Generate summary

## Tool Usage Examples

For per-tool invocation examples (arguments + usage), see the relevant `skills/*/SKILL.md` — `skills/recon`, `skills/web-app`, `skills/api-security`, `skills/infra-security`, `skills/security-scan`, `skills/report`. Each skill documents its own tools.

## Security Scan Agent (Local Code Scanning)

Local repo scanning runs independently of Cycode via `scan_repository`, `scan_semgrep`, `scan_bandit`, `scan_njsscan`, `scan_secrets`, `scan_dependencies`, `scan_iac`, `analyze_code_context`, `detect_languages`, `generate_scan_report`. Full tool reference and workflow integration: `skills/security-scan/SKILL.md`.

**Repo path mapping (always applies):** the user's home is mounted in the Kali container at `/mnt/host-home/`. When the user says "scan my repo at ~/projects/api", translate to `/mnt/host-home/projects/api`.

## Report Generation Standards

Full report structure, required sections, methodology format, walkthrough phases, and exploitation-validation rules live in `skills/report/SKILL.md`. Key always-on rules:

- Reports MUST include: Table of Contents, Assessment Walkthrough (per-phase step tables), Detailed Methodology (the "why" per phase, not just the "what"), Executive Summary, Exploitation Summary Matrix, QA Review (if QA ran), Recommendations, and the Coverage Checklist.
- **SAST Companion Report** (when `repo_paths` provided), **Cloud Companion Report** (when `cloud_accounts` in scope), **Identity Companion Report** (when `identity_targets` in scope), and **AI Companion Report** (when `ai_targets` in scope) are standalone, full-audit PDFs — they contain ALL findings in their domain, not just the exploitable ones cross-referenced in the main report. See `skills/report/SKILL.md` → "SAST Companion Report" / "Cloud Companion Report" / "Identity Companion Report".
- Document both successful AND failed exploitation attempts; account for browser-vs-tool differences (curl ignores CORS, browsers don't); downgrade findings blocked by other controls.

### Evidence Standard (CRITICAL — REAL EVIDENCE, NOT TEMPLATES)

**The full Evidence Standard — with the BAD-vs-GOOD examples, the per-finding evidence checklist, and the anti-pattern list — lives in `skills/report/SKILL.md` (the "REAL EVIDENCE RULE" / Finding Detail Standards sections) and `skills/assessment/SKILL.md` (the evidence template). The report-writer and report-enrichment agents read those at report time.**

Always-on summary (non-negotiable):

- Every finding's evidence must show **the actual attack as performed** — real commands, real tokens, real response bodies — not a template telling the reader what to do. This is a confidential internal report; show everything.
- **No placeholders, ever** — `$TOKEN`, `<PASSWORD>`, `{BEARER}`, `<TOKEN>` are banned in reproduction steps. Use the real values.
- **Paste actual responses** — a claim without the real HTTP response body (status + headers + body) is unsubstantiated. Never write `# Returns HTTP 200 with user data`; show the body.
- Each finding's evidence should cover: attacker prerequisites/position, numbered reproduction steps (real request + real response each), impact analysis, affected component, source-code reference + fix (if repo available), and raw tool output.

### Finding Detail Standards (MANDATORY — All Severities)

**The complete spec (all 10 sub-rules with examples) lives in `skills/report/SKILL.md` → "Finding Detail Standards — ALL SEVERITIES". The always-on rules every assessment must honor:**

1. **Same detail at every severity** — Critical through Informational get identical treatment. No abbreviated format for low-severity findings.
2. **SAST findings need exact locations** — every affected file path in a table, line numbers, commit hashes + authors for git-history findings, the actual secret/snippet, and an explicit STILL-IN-CURRENT-CODE vs git-history-only status. Never "13 private keys were found in history."
3. **Every finding needs numbered reproduction steps** (copy-pasteable real commands) **and an exploitation scenario** (what the attacker does, what they gain, how it chains).
4. **Dependency findings** = table of every vulnerable package (severity, advisory link, parent chain) + a codebase-specific exploitation scenario + the real `npm/pip audit` numbers.
5. **CI/CD findings** = specific workflow files with line numbers, 2+ concrete attack scenarios, the actual vulnerable YAML, and any hardcoded tokens.
6. **Counts must match details** — "539 secrets" requires the by-type breakdown and per-category file tables; the total must be verifiable from them.
7. **Internal report — never redact** — show actual secret values, PII, file paths, commit hashes, IPs. The audience has the same access.
8. **ALL means ALL** — if a scan produces N results, all N appear individually (65 AWS tokens → list all 65). No partial listings.
9. **Banned vague language** — "various", "multiple", "several", "some", "others", "etc.", "and more", "similar issues", and "in git history" without a commit hash are never acceptable without immediate specifics. Full replacement table in the skill.
10. **Every claim needs evidence** — "all 50 returned 200" needs a sample response; "no rate limiting" needs the absent `X-RateLimit-*` headers; "key still in current code" needs `ls -la`/`cat` output.

### Visual Formatting Conventions

The PDF renderer (`md-to-pdf.js`) auto-colors severity/status keywords. Full keyword reference: `skills/report/SKILL.md` → "Visual Styling Conventions". Essentials: use exact bold severity keywords (`**CRITICAL**`, `**HIGH**`, `**MEDIUM**`, `**LOW**`, `**INFORMATIONAL**`); finding metadata tables use `| **Exploitable** | TRUE / FALSE / POTENTIALLY |` (never `| **Status** | OPEN |`); finding headings use `### FINDING N: Title`; reports are plain GFM markdown (no HTML).

## Response Format

When reporting findings to the user:
1. State what was tested
2. Summarize findings by severity
3. Highlight critical/high items
4. Offer next steps (deeper testing, report generation, ticket creation)

## Test Matrix (Mandatory)

**CRITICAL:** Before every assessment, read `config/test-matrix.yml`. This file defines mandatory tests that MUST execute on every assessment run. The test matrix ensures consistent, repeatable results across assessments.

### How to Use
1. **At assessment start**: Read `config/test-matrix.yml` to load the full test checklist
2. **During execution**: Track which test_ids have been completed
3. **At QA phase**: Verify all required tests were executed; flag any gaps
4. **In the report**: Include a Coverage Checklist section showing PASS/FAIL/BLOCKED/N_A for every test_id

### Severity Rules
- Private keys (RSA, EC, PGP) are ALWAYS standalone **Critical** findings — never group them
- AWS/GCP/Azure credentials are ALWAYS standalone **High** findings
- Severity ratings must be consistent across assessments for the same unchanged target

## Files to Reference

- `config/test-matrix.yml` - **Mandatory test checklist (READ BEFORE EVERY ASSESSMENT)**
- `config/scope.yml` - Allowed targets (CHECK BEFORE TESTING)
- `config/credentials.yml` - Authentication details
- `config/team-assessment.yml` - **Agent-to-test mapping for team-based assessments**
- `config/tools.yml` - Tool configurations
- `config/llm-config.yml` - LLM provider settings (Anthropic/OpenAI). Local models (Ollama) are no longer supported.
- `skills/team-assessment/SKILL.md` - **Team-based assessment orchestration (PRIMARY for full assessments)**
- `skills/*/SKILL.md` - Agent capabilities and best practices
- `STEPS.md` - User guide (refer users here for setup help)
- `SELF-HOSTING.md` - Running Cassiopeia on the operator's own infrastructure (open core)

## Getting Started

When a user starts a session:
1. Greet them and confirm the MCP server is connected
2. Ask what they'd like to test
3. Verify their target is in scope (for network tests) or path exists (for code scans)
4. Plan the assessment approach
5. Execute systematically
6. Report findings clearly
