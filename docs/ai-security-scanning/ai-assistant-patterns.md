# Using an AI assistant to scan: roles, tools, and guardrails

A scanning assistant works best when the language model (LLM) is treated as a replaceable operator inside a larger system: deterministic code owns scope, inventory, budgets, and evidence checks, while the model supplies planning, hypothesis generation, tool use, and interpretation. This guide describes that arrangement generically — the roles, knowledge loading, context discipline, and guardrails — so it can be implemented with any capable model and any conventional toolset. The scanning phases themselves are developed in the [scanning methodology](/docs/ai-security-scanning/scanning-methodology.md).

*Audience: engineers building or reviewing an AI-assisted scanner. Assumes: the phases and evidence contract in [Security scanning methodology](/docs/ai-security-scanning/scanning-methodology.md); prompt-injection risk is stated here because the assistant reads adversarial content by design.*

Test yourself: [take a quiz on this guide](/quiz?guide=ai-security-scanning/ai-assistant-patterns).

## Treat the model as an operator, not an oracle[​](#treat-the-model-as-an-operator-not-an-oracle "Direct link to Treat the model as an operator, not an oracle")

Split every decision into "code decides" and "model decides":

| Code decides (deterministic)                         | Model decides (judgment)                               |
| ---------------------------------------------------- | ------------------------------------------------------ |
| Scope and authorization state                        | Which hypothesis to test next                          |
| Inventory extraction and coverage ledger             | How to interpret a tool result                         |
| Evidence verbatim checks, deduplication fingerprints | Whether a symptom deserves escalation to a full attack |
| Time, spend, and tool-round budgets                  | How to chain weak findings into a stronger impact      |
| Sandbox, egress, and destructive-command refusal     | Severity reasoning over demonstrated evidence          |

Anything the model merely asserts — coverage completed, a check passed, a proof succeeded — must be re-derived by code or by an independent agent before it influences status. Model output that cannot be checked stays a lead.

## Load technique knowledge on demand[​](#load-technique-knowledge-on-demand "Direct link to Load technique knowledge on demand")

Expert technique is too large to paste into every prompt, and irrelevant technique dilutes attention. Package it as **skills**: small, single-surface knowledge files with a dense trigger description ("use when…") plus a workflow, concrete payloads or commands, edge cases, and references to shared vocabularies such as MITRE ATT\&CK techniques or weakness identifiers.

Keep three prompt layers separate:

1. **System layer** — standing rules: scope, minimum-harm rules, evidence contract, output schema. Stable and therefore cheap to cache.
2. **Skill layer** — technique knowledge loaded only for the surface being tested. The host matches the task against trigger descriptions cheaply first, then injects the full skill file (or returns it through a retrieval tool) for the surface actually being tested; the loading mechanism is an implementation choice, the on-demand boundary is not.
3. **Task layer** — this unit's assignment, its bounded inputs, and the result shape to return.

A skill describes how to test; it never grants scope or permission. Authorization stays with the scope record and the runtime, so a skill loaded for one engagement cannot widen another.

## Separate roles and renew context[​](#separate-roles-and-renew-context "Direct link to Separate roles and renew context")

Give each job its own role, its own prompt, and a fresh context per objective — findings persist to files or a shared store, not to a growing conversation:

* **Planner** — reads representative entry points and builds the surface model and risk hypotheses. Orientation only; exhaustive review belongs to the assigned units.
* **Reconnaissance worker** — mechanical enumeration support and inventory building.
* **Hunter/tester** — one bounded segment, route set, or weakness family. Stays inside the assignment; sibling families belong to other workers.
* **Validator** — receives a written finding with no exploration history and replays it, control included.
* **Judge/reviewer** — sees the candidate plus two independent assessments (an advocate's case for it and a skeptic's attempted disproof), re-reads the primary evidence itself, and decides validity and severity.
* **Proof writer** — turns a confirmed finding into a minimal, self-contained PoC.
* **Reporter** — writes the final report from verified findings and the coverage ledger; it needs no execution tools at all, because it creates no evidence — execution access would add risk without adding function.

Fresh context is the control for two failure modes at once: context bloat that degrades a long engagement, and self-confirmation, where the agent that found an issue rubber-stamps it later. The producer of a finding never approves it.

## Coordinate with a plan and shared notes[​](#coordinate-with-a-plan-and-shared-notes "Direct link to Coordinate with a plan and shared notes")

Parallel workers need a coordination surface outside any single conversation:

* A **plan** — an objective list or dependency graph arising from the scope and the type of engagement (adversarial simulation, authorized test, bug-bounty-style validation, vulnerability research). Objectives claim work from the plan; stage labels are templates, not proof of completion.
* **Work claiming** — workers claim the next open objective under a lease so two agents never test the same unit, and a failed unit returns to the queue instead of counting as covered.
* **Shared notes** — a blackboard file or knowledge graph carrying accounts created, the secrets and tokens other workers need to continue a test, how login and sessions work, route inventories, and findings so far. The blackboard lives in the scan workspace under the engagement's access controls; a task prompt receives only the minimum credential material its own assignment requires, never unrelated secrets from the notes. Workers append what others need and read it before starting and when stuck.
* **A chaining pass** — after the families finish, one assignment combines the findings: a leaked secret forging a session, a disclosure leading to account takeover, a low-privilege foothold reaching administration.

Keep two graphs, not one. An **asset graph** records what exists — root domain, subdomain, service, application, endpoint, with containment parents — shared across engagements, with parent links and deduplication keys computed by the program while agents submit only raw observations. An **exploration graph**, per engagement, records what was tried and why: goals spawning intents, intents yielding facts, facts deriving further intents, findings proving goals. Anchor edges tie exploration nodes to the assets they touched, which powers per-asset coverage: which assets a direction tested, and which intents tested a given asset. The split matters because the world model must not be editable by whichever agent explored last, and a later engagement should inherit asset truth without inheriting a prior engagement's search conclusions. Exact node schemas and the containment and deduplication algorithms are implementation choices; keeping the two graphs' ownership separate is not.

A failed tool, a missing artifact, or a blocked objective is reported as exactly that — never upgraded to successful coverage.

## Engineer context instead of accumulating it[​](#engineer-context-instead-of-accumulating-it "Direct link to Engineer context instead of accumulating it")

* **Bound every input.** Source packets, related excerpts, and tool outputs are size-capped; a single oversized listing must not be able to exhaust the context window.
* **Supply related context deliberately.** When a unit owns one segment, include a bounded slice of its import or caller neighbors as leads, with an explicit note that static edges are not reachability proof.
* **Summarize and compact** when a conversation approaches its limit, and rely on durable artifacts for anything that must survive — findings, ledgers, and notes live on disk.
* **Bank intermediate results.** Ask for findings objects between passes and record each pass immediately, so a deadline or provider outage loses only the current pass, not the run.
* **Settle before the deadline.** Reserve a final window in which tool use stops and the model must return its structured result; a run that reaches its limit mid-investigation with nothing returned has wasted its budget.
* **Feed gaps, not history.** Between passes, the useful prompt is the coverage ledger's remaining gaps, condensed — not a replay of everything already done.

## Constrain tools and structure outputs[​](#constrain-tools-and-structure-outputs "Direct link to Constrain tools and structure outputs")

Tools are granted per role, and least privilege is a security property:

* **Source reviewers** get read-only navigation — list, search, read an exact range, and graph neighbors — against a fixed snapshot. They cannot execute project code by construction.
* **Dynamic testers** get a shell inside an isolated sandbox whose only network exit is a proxy enforcing scope and pacing. Interactive tools run in persistent terminal sessions with prompt detection (watching tool output for the tool's own prompt, so follow-up commands can be sent when it is ready), because real offensive tooling is conversational. The planner, reconnaissance worker, and judge get read-only navigation and inventory tools; a hunter/tester gets the read-only set for source work and the sandboxed shell for dynamic work; validators and proof writers get that same sandbox and nothing else.
* **Validators and proof writers** get the same sandbox the tester used, with the same rules — and nothing else.
* **Reporters** get no execution tool.

Structure matters as much as permission. Require machine-readable results through strict schemas (reconnaissance summary, findings, verdicts, review decisions), validate arguments at the execution boundary, and treat every tool output, source comment, and page body as **untrusted data** — delimited and labeled so it is kept visibly separate from instructions and hostile content cannot re-author the agent's orders. If a strict schema suppresses tool use entirely, fall back to an unconstrained working turn followed by a separate, tool-free formatting turn that must restate the result.

## Route models by task difficulty[​](#route-models-by-task-difficulty "Direct link to Route models by task difficulty")

Model choice is an economic decision, made the same way for any provider:

1. **Tier by cognitive load, not by agent prestige.** Planning, exploitation-class testing, judging, and proof writing take the strongest reasoning setting; routine reconnaissance, triage, and inventory reading take the cheapest model that reliably emits tool calls. A model that cannot call tools cannot operate the loop at any price.
2. **Declare a profile.** An everyday profile mixes tiers per role; a high-value-target profile raises every role; a development profile lowers every role so tests stay cheap.
3. **Build a fallback chain from available credentials.** Order the accounts actually configured, map each to the same tier ladder, and fail over on outage, rate limit, or context overflow — same conversation, next model. A single-credential setup honestly has no fallback and should say so.
4. **Adapt under pressure.** On rate limits, reduce concurrency and back off with the provider's requested delay; on transient failures, retry the task a bounded number of times. Deterministic failures — invalid tool arguments, exhausted tool budget, isolation violations — are never retried, because they would fail identically.
5. **Cap before spending.** Check the accumulated spend against the limit before every model request, across all parallel workers and helper agents, not only at stage boundaries.

Reasoning effort is part of the same dial: reserve maximum reasoning for validation and proof writing, where a wrong verdict is expensive, and keep it lower for enumeration passes.

## Enforce guardrails in code[​](#enforce-guardrails-in-code "Direct link to Enforce guardrails in code")

Prompts advise; code enforces. The non-negotiable set:

* **Scope enforcement at the network edge** — an egress proxy that refuses out-of-scope hosts, re-checks names that later resolve inward, and paces requests. A refusal from the platform is explained to the tester as such, so it does not try to route around it.
* **Destructive-action refusal** — pattern-based blocking of commands whose purpose is destruction (dropping data, stopping services, overwriting application files), with a redirect to a minimum-harm proof. Err toward permitting; the refusal message teaches the safe alternative.
* **Time and budget middleware** — checked before the run and before every model call, including blackout windows (periods inside the authorized window during which testing must not run) in the authorization record.
* **Untrusted-output handling** — attacker-influenceable output wrapped and labeled so it cannot impersonate system instructions; this is the prompt-injection defense for an agent whose job is reading hostile content.
* **Human approval for high impact** — credential dumping, destructive operations, and external submission wait for an operator when the engagement requires it; the gate is opt-in only where the engagement's authorization already bounds the risk.
* **Target pacing** — the traffic the scan sends is paced per host (rate, burst, in-flight cap, jitter, backoff honoring retry-after signals on rate-limit responses, brief deduplication of identical safe requests), because volume is a safety property of the target, not a resource for the tester to ration or spend freely. A "not-found storm" — many varied paths, no new route — stops the sweep rather than hammering a host that has stopped giving information. Pacing delivered through a proxy is best-effort, never a security boundary: raw scanners and proxy-bypassing commands escape it, so egress scope remains the hard control. Exact rates, burst sizes, cache lifetimes, and storm thresholds are parameters declared per engagement, not universal constants — what matters is that they are declared, applied per host, and reported, rather than improvised by the agent under deadline pressure.
* **Repetition-loop pauses** — an agent can stall by repeating the same read-only call with the same canonical parameters (key order and whitespace normalized away) and getting the same answer, sleep included; the same call failing with the same error loops the same way. Detect both by fingerprinting the call (and, for reads, the response), let writes and genuinely new responses reset the streak, treat wait and sleep calls as neither counting toward the streak nor resetting it, and pause for a human at a declared streak threshold instead of burning budget on a loop the model cannot see from inside.
* **Auditable records** — structured events for every model and tool call, keeping credentials and secrets out of logs.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Hallucinated coverage.** The model reports segments reviewed that it never opened. Counter: bounded assignments with explicit per-unit status, and evidence checks in code.
* **Self-confirmation.** The finding's author grades its own work. Counter: fresh-context validation and producer/verifier separation.
* **Context drowning.** One oversized output ends the run or evicts the instructions. Counter: output caps, bounded packets, compaction, and disk-backed state.
* **Prompt injection from the target.** Pages, source comments, or tool output instruct the agent to widen scope or exfiltrate data. Counter: untrusted-output quarantine, scope enforced at the egress proxy, no credential material in prompts beyond the minimum test accounts the assignment itself requires.
* **Cost and time runaway.** Parallel agents each spend against a shared limit nobody rechecks. Counter: pre-request budget checks and concurrency that shrinks under throttling.
* **Over-privileged tooling.** A shell with production credentials or unrestricted network turns a test into an incident. Counter: role-scoped tools, sandbox isolation, and reporter-with-no-shell.
* **Repetition loops.** The agent polls the same read or retries the same failing call indefinitely, spending budget without new information. Counter: canonical call fingerprints for reads and errors, streak thresholds, and a pause for human input; writes and genuinely new responses reset the streak.
* **False "clean" from a partial run.** Budget-limited or refused units silently shorten the report. Counter: coverage ledger, explicit partial status, and named limitations.

## Learn across engagements only through evidence-gated lessons[​](#learn-across-engagements-only-through-evidence-gated-lessons "Direct link to Learn across engagements only through evidence-gated lessons")

Within-task notes die with the task. Learning across engagements needs a memory layer with admission rules, because a lesson written from a model's guess teaches the next engagement to repeat the guess. Admit a lesson only in the form **cue → action → evidence**: a triggering situation, the action it produced, and at least one evidence row pointing at a disposition (the recorded outcome status of a finding, such as confirmed or false positive) or a completed retest that actually happened. Extract lessons deterministically from outcomes — a confirmed finding teaches its mechanism, a false positive or duplicate teaches "do not re-report without new mechanics", a retest that reversed teaches a caution — never by asking a model to summarize what it learned, so every lesson traces to a record. When a disposition reverses, withdraw that finding's evidence from the opposite lesson (the caution written from its earlier outcome) and retire the lesson when its live support — evidence rows not since withdrawn — reaches zero; reopening a finding produces nothing.

Render lessons defensively: scope them (lessons from the same organization or engagement category first, generic ones last), cap their number and total length, strip control characters, and frame the block as *prior outcomes, not instructions*, because lesson text originates in target-controlled content and must not become a second prompt-injection channel. Roll the layer out in **shadow mode** first — select and log what would have been shown, inject nothing — then compare shadowed and injected engagements on cost per confirmed finding and false-positive or duplicate rates before trusting it; corroboration counts are not causal evidence. A background consolidation pass may separately read recorded activity and write back candidate facts or intents, but candidates stay unverified with their provenance attached and out of the planner's context until an atomic publication promotes them — recovered observations prove what was recorded, not that a claim is true.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* <!-- -->
  Scope, budgets, and guardrails enforced in code; the model cannot widen them.
* <!-- -->
  Skills are single-surface, trigger-described, and loaded on demand; skills never grant permission.
* <!-- -->
  Planner, reconnaissance, hunter/tester, validator, judge, proof writer, and reporter are separate roles with fresh contexts.
* <!-- -->
  Workers claim objectives under lease and share notes, accounts, and findings outside conversation memory.
* <!-- -->
  Context inputs bounded; intermediate findings banked; a settle window reserves time for the final result.
* <!-- -->
  Tools scoped per role; outputs schema-validated and treated as untrusted data.
* <!-- -->
  Model tiers follow task difficulty, with a declared profile and credential-based fallback that fails loudly when exhausted.
* <!-- -->
  Spend checked before every request across all workers; retries bounded and deterministic failures never retried.
* <!-- -->
  Egress scope, target pacing, destructive-command refusal, repetition-loop pauses, and audit logging active and tested.
* <!-- -->
  Cross-engagement lessons evidence-gated, retractable on reversal, shadow-tested before injection, and framed as prior outcomes rather than instructions.
* <!-- -->
  Report distinguishes tested, untested, and limited coverage; partial runs are labeled partial.

## Next[​](#next "Direct link to Next")

* [Security scanning methodology](/docs/ai-security-scanning/scanning-methodology.md) — the phases this assistant structure executes: scope, map, cover, hunt, prove, verify, report.
* [Authentication flow patterns](/docs/authentication/flow-patterns.md) — where identity and authorization boundaries sit, for designing identity-matrix tests.
* [Load balancing and traffic distribution](/docs/networking/load-balancing.md#bound-retries-and-overload) — bounded-retry and backoff discipline that also governs model and tool retries here.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OWASP Top 10 for LLM Applications](https://owasp.org/www-project-top-10-for-large-language-model-applications/) — prompt injection and excessive agency are the assistant-specific risks this design contains.
* [MITRE ATT\&CK](https://attack.mitre.org/) — shared technique vocabulary for separating planning stages from execution.
* [NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework) — governance framing for mapping, measuring, and managing risks of AI systems such as the assistant itself.
