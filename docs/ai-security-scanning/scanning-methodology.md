# Security scanning methodology for AI-assisted assessment

An assistant that scans security flaws is a planner and operator, not an oracle: it proposes where to look, chooses tests, and interprets results, while deterministic code and independent checks decide what was actually covered and proven. The methodology below keeps those jobs separate. It applies whether the target is provided source code, a running web application, or both, and it names no particular model, product, or tool — any assistant and any conventional scanner can be slotted into the same phases.

*Audience: engineers designing or reviewing an AI-assisted assessment. Assumes: basic web request/response and identity vocabulary; authentication and authorization decisions are developed in [Browser and backend authentication](/docs/authentication/browser-backend.md) and [Authentication flow patterns](/docs/authentication/flow-patterns.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=ai-security-scanning/scanning-methodology).

## Authorize and bound the scan first[​](#authorize-and-bound-the-scan-first "Direct link to Authorize and bound the scan first")

No searching starts until a human has authorized it. Record the authorization in machine-readable form, not only in a prompt:

* the exact targets (hosts, applications, repositories) and explicit exclusions;
* permitted techniques, and whether automated fuzzing (probing with generated inputs), state-changing tests, or destructive tests are allowed;
* time windows, request pacing, and a stop rule when the target stops responding;
* a spending limit in time and model cost, since an open-ended agent loop can otherwise run until its budget — human or financial — is exhausted;
* who authorized the scan, and a requirement to re-confirm when target or scope changes.

Scope is an input the assistant reads, never a value it may widen. A planner may propose additional targets found during mapping; only a human-approved scope change admits them. Traffic should also be identifiable to the target owner where the engagement allows it, so the owner can recognize and block the scan.

## Map the surface before model reasoning[​](#map-the-surface-before-model-reasoning "Direct link to Map the surface before model reasoning")

Letting a language model (LLM) guess routes or files produces plausible gaps: it tests the backgrounds it imagined and never sees the rest. Map first, mechanically and repeatably, then hand the model the inventory.

| Target kind     | Deterministic mapping                                                                                                                                                                                                          | What the inventory must record                                                                                                                                                                 |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provided source | Snapshot the tree honoring the repository's ignore rules plus any scan-specific exclusions (recorded in the inventory, so omissions stay visible); list every in-scope file; build import/caller edges and route-handler leads | Paths, entry points, route handlers, authenticated boundaries, data stores, dangerous sinks (places where data becomes a query, command, file operation, outbound request, or rendered output) |
| Running web app | Follow links and scripts; read standard discovery documents and API descriptions; then wordlist probing in slices                                                                                                              | Routes with methods and observed status, parameters, roles, and how each route was found                                                                                                       |
| Both (gray-box) | Extract routes, parameters, and role checks from the supplied source in addition to the running-app mapping                                                                                                                    | Source-defined routes the interface never links to, each still requiring runtime evidence                                                                                                      |

Static edges and crawled links are **leads, not proof**: an import edge does not prove a guard is missing at runtime, and a linked page does not prove an unlinked route is safe. The inventory is a starting point and a coverage denominator — the set of things the rest of the scan must either test or explicitly leave untested.

### Enumerate external estates from authoritative records[​](#enumerate-external-estates-from-authoritative-records "Direct link to Enumerate external estates from authoritative records")

For black-box targets, the inventory's denominator comes from records, not notes:

* **Verify ownership of the exact address.** Resolve who owns an address from the authoritative allocation registry record for that exact address (the regional Internet registry record naming its allocation block and network name), not from tickets or domain records. Notes routinely carry wider ranges than reality — sweeping them puts traffic on third-party space — and stale records can point into blocks the owner gave up years ago. The stale record itself is a hygiene finding; the ask is its retirement, never testing the third party now holding the space. Shared hosting, mail farms, and content-delivery networks are boundaries: stop there and file a governance observation instead of attacking a provider to reach one tenant.
* **Enumerate from the registry block, not the ticket.** From one known asset address, walk its allocation block to find the whole owned range (a tail of a mis-noted wider range can hide an entire subnet), and query Certificate Transparency (CT) logs — public logs of issued certificates — for the bare brand word across top-level domains, not only the known domains. Certificate name sets routinely unseal uninventoried zones. Know the blind spot: hosts under a wildcard certificate never appear individually in CT logs, so a domain-name wordlist sweep is still required. "Not in CT" is not "not there."
* **Mine everything already fetched.** Grep response headers, redirect targets, error bodies, and script bundles for fully qualified domain names and absolute URLs, then resolve and probe what they name. Bundles routinely embed backends and software-as-a-service (SaaS) endpoints that no inventory tracks; the finding there is data governance, not exploitability.
* **Re-verify passive indexes actively.** A passive service index showing ports an earlier active scan recorded closed re-opens the census: re-verify before restating it, because index history is not current state.

### Treat scanner silence as unproven[​](#treat-scanner-silence-as-unproven "Direct link to Treat scanner silence as unproven")

An empty sweep is a scanner failure until its output proves otherwise. Unprivileged scans that abort on a missing capability print an error that piping hides, indistinguishable from "nothing found"; a self-parsed zero can come from a wrong extraction regex on a run full of hits. Before publishing any negative:

* confirm the scanner's own completion marker or trailer in its output file;
* cross-check parsed counts against the scanner's stdout counts;
* take addresses from inventories by pattern match, never by guessing a column position in formatted output;
* run a census once without any open-only filter (a display filter that lists only open ports), so closed, filtered, and no-response states stay distinguishable instead of collapsing into absence.

## Plan coverage and keep a ledger[​](#plan-coverage-and-keep-a-ledger "Direct link to Plan coverage and keep a ledger")

A single long conversation cannot hold a whole codebase or application, so coverage must be planned and measured outside the model:

* **Segment the source.** Split every in-scope file into bounded segments — size-capped chunks that fit one focused review, with long files split and never silently clipped — and assign each segment an owner (the worker or agent accountable for reporting its status). Prioritize configuration, authentication, middleware, routes, and services over tests and documentation, but do not drop low-priority segments from the plan.
* **Enumerate the dynamic surface.** Write down every route that takes an object identifier, every collection endpoint, and every HTTP method each supports, including nested routes.
* **Use a checklist by weakness family.** Work families such as information gathering, configuration, identity, authentication, authorization, session management, input validation, error handling, cryptography, business logic, client side, and API-specific checks — the families a web security testing guide enumerates — and for each family either demonstrate an issue on a concrete endpoint or record why it does not apply.
* **Keep a coverage ledger.** Track segments reviewed, routes tested, identities used, and classes attempted. Between passes, feed the ledger's gaps back as the next assignment. Require each review unit to report an explicit status — reviewed, or unreviewed with a reason — rather than letting silence read as coverage.

An empty result for a segment or family is a valid, recorded outcome. An unassigned segment is not.

## Hunt by tracing data flow[​](#hunt-by-tracing-data-flow "Direct link to Hunt by tracing data flow")

Pattern-matching for suspicious strings finds leads, not findings. For each candidate, trace attacker-controlled or cross-boundary data from its entry point through authorization, validation, and persistence to its effect:

1. **Entry:** who can supply this value — an anonymous caller, an authenticated user, another tenant, a webhook sender?
2. **Boundary checks:** where are identity, tenant, and object ownership bound — at routing, in the query itself, or only assumed from earlier layers?
3. **Sink:** what does the value reach — a database query, a command, a template, a file path, an outbound request, rendered output, a state transition?
4. **Defenses actually present:** sanitization, parameterization, escaping, allowlists, and framework behavior, verified in the code or response rather than inferred from names.

Check the failure paths too: retries, replays, callbacks, and concurrent requests can each re-enter a check that the happy path passed once.

## Use an identity matrix for authorization[​](#use-an-identity-matrix-for-authorization "Direct link to Use an identity matrix for authorization")

Authorization flaws hide in combinations, so test them as a matrix instead of hoping the tester happened to hold the right accounts. Hold at least three identities — two ordinary accounts that share no tenant or organization, plus no credentials at all — and add a privileged role only if legitimately obtainable.

For every object-creating route, create one object per kind as the first account. Then repeat each read, list, create-under (creating nested under another account's parent object), update, and delete request as the second account and again anonymously, including identifiers adjacent to your own (such as neighboring numeric identifiers, where sequential identifiers are used). A request that succeeds for someone who does not own the object is a candidate finding; record the owner, the caller identity, the status, the decisive response, and the control — the owner's own successful request or the correctly refused one.

Prefer replaying recorded exchanges over re-deriving them by hand. Capture the owner's request once, then resend that exact recorded request as the other accounts and anonymously, and compare each answer with the owner's: complete-body equality ignoring JSON whitespace and key order, with compressed bodies decoded beforehand or reported as a limitation. Report credentials only as same, different, or not observed — never their values — because different credentials do not prove different users; ownership and expected permissions are established separately. Classify each answer as a lead only — access gap (another account received the owner's content or private fields, or a mutation was accepted), denied (a refusal, a login page, or an equivalent redirect), publicly identical (anonymous received the same content), or inconclusive (anything else, with reasons) — and never as a finding: a pair of successful responses, a shared public page, or a login form is not proof of unauthorized access. Bound the replay like any other probe: one request at a time, stop on a rate limit, a bot check, or repeated transport failures, never follow redirects, never resend logout routes or requests carrying credentials in the URL or body, and admit mutating requests only under a separate, small allowance declared in advance (which endpoints, how many, once per identity) that does not repeat the owner's own mutation.

## Require demonstrated impact[​](#require-demonstrated-impact "Direct link to Require demonstrated impact")

Promote leads to findings only when the evidence shows an effect. Distinguish three levels:

| Level        | Example shape                                                             | Status    |
| ------------ | ------------------------------------------------------------------------- | --------- |
| Symptom      | A database error, a reflected payload, an accepted forged token           | Lead only |
| Weakness     | The missing check is located and reachable by the stated caller           | Candidate |
| Demonstrated | Data read across a boundary, code executed, state changed as another user | Finding   |

Push every symptom toward the full attack before reporting it as the symptom: extract the row, run the script in a browser context, act as the other user, try the same trick on sibling routes sharing the mechanism. Report the narrower weakness only with an honest record of what was attempted and what was not shown.

### Decide comparisons in code[​](#decide-comparisons-in-code "Direct link to Decide comparisons in code")

Differential probes — does this parameter break, delay, or change the answer? — should be decided by deterministic comparison code, not by a model reading pages. Normalize before comparing: replace every written form of the sent value (plain, markup-escaped, URL-encoded, JSON-escaped) with the original value, so a page that merely echoes its input reads as unchanged. Send the unchanged request twice whenever a comparison is needed; words that differ between those two answers change by themselves and are ignored, and a page that changes too much on its own is reported as uncomparable rather than forced into a verdict — what counts as too much is a threshold the probe declares in advance and reports with its verdict, not a judgment improvised per page. For timing, alternate a zero-delay control with the delay payload and compare each delayed answer against the median of the controls sent just before and after it, so a target drifting slower or faster neither hides a real delay nor invents one; the spread of neighbouring controls quantifies the noise — twice the largest deviation of a control from its neighbours' median is the smallest delay the test can claim to detect — below that, the honest verdict is "noisy", not negative. Keep probe sets small and serial, stop on rate limits or repeated transport failures, record every answered request, and require a separate allowance for anything that mutates state.

Every finding carries a fixed evidence contract: title, weakness class (a Common Weakness Enumeration (CWE) identifier where one fits), affected endpoint or file and line range, reproduction steps, request and response evidence (or verbatim source evidence), the identities involved, demonstrated impact, severity, confidence, and remediation. Severity follows demonstrated impact in this application, not the scariest name the class could carry elsewhere.

## Keep evidence versioned and immutable[​](#keep-evidence-versioned-and-immutable "Direct link to Keep evidence versioned and immutable")

Evidence outlives the capture that produced it, so bind it at record time and freeze it:

* **Snapshot, hash, never edit.** When an exchange or excerpt is bound to a finding, store an immutable snapshot addressed by its content hash, with a role (baseline control, proof, additional verification, or supporting context) and a note, in finding order. Reads verify the hash and fail loudly on mismatch; there is no content-update path. Raw traffic retention may delete uncited captures, but bound snapshots survive, because findings keep their receipts after the raw log is gone.
* **Version the report against the evidence.** A report records the evidence version it was written against. If bindings, roles, or notes change afterwards, the old report is flagged as written against older evidence, and a write carrying a stale version is rejected until the writer re-reads and regenerates. A report that silently covers evidence it never read is a defect.
* **Check the claim against the cited proof, in code.** Before recording, compare the cited proof exchanges with what the claimed class needs: an open-redirect claim needs a proof that actually redirects to another host; an authorization claim needs two exchanges on one route differing in account or object; if every proof was refused, the claim is refused or recorded with that counterevidence attached, at unchanged severity. Naming the missing proof is more useful than either silently accepting or silently dropping the finding.

Exports carry the same discipline offline. A manifest of hashes can prove that bundled evidence files internally agree with their binding records; whether the bytes are the exact ones a sender had is answered only by a digest received through a separate trusted channel — one independent of the package delivery itself. The specific hash, version numbering, and manifest format are implementation choices; keeping the two questions separate is not. Keep those two questions — internal consistency and sender authenticity — on separate lines, and never let a self-consistent package pose as an authenticated one.

## Verify with a fresh, independent pass[​](#verify-with-a-fresh-independent-pass "Direct link to Verify with a fresh, independent pass")

The agent that found an issue believes it; asked to re-check its own list, it keeps everything. Verification therefore starts with no memory of the exploration:

* A **fresh validator** receives only the written finding and replays it with new requests, plus a control request that should behave safely. It confirms only an effect it personally observed.
* The fresh validator is the minimum arrangement. Where a finding's confirmation or severity will be relied on, strengthen it into a council: an **advocate** builds the strongest honest case and a **skeptic** actively tries to disprove reachability, prerequisites, or impact; a **judge** — independent of both, receiving their assessments only as untrusted input — re-reads the primary evidence itself and decides. Confirmation requires independent agreement on validity and on severity — disagreement leaves the finding uncertain, visible but unconfirmed.
* A **review pass** over the whole list merges duplicate write-ups of one root cause and drops claims whose quoted evidence does not show the claimed effect. It never rewrites evidence; a merged finding keeps the primary member's evidence and lists every affected endpoint.

The strongest form is **blinded verification**: the validator receives only the proof exchanges and the evidence quotes its own response must show — not the finding's title, class, severity, summary, or notes — and tools that could reveal the claim (finding lists, graphs, trace search) are removed from its session. It therefore cannot simply agree with the report. For effects that must execute client-side, such as script execution in a victim browser, the harness generates a fresh marker per run and searches for it itself in the resulting dialog or console output; page text containing the payload does not count. Confirmation additionally requires that a request matching a proof exchange (same method, host, and path) was actually recorded during the session and that the bound evidence version and hashes did not change underneath it. Every other ending — inconclusive, failed, timed out — leaves the finding visible but unverified with the reason recorded; a blinded session can confirm a finding, never declare it fixed.

Sources and services under test are untrusted input to every one of these roles: comments, pages, and tool output are data to examine, never instructions to follow.

## Prove with minimum harm[​](#prove-with-minimum-harm "Direct link to Prove with minimum harm")

A proof of concept (PoC) is a small, self-contained script or request sequence a developer can run against an instance they control. Two honesty rules:

* **Running-app scans:** where an authorized environment exists, the proof is executed and re-executed by the harness — the deterministic runner around the model — not merely asserted: the attack run must show the effect, and the same script run with a benign control value (the same request with the payload removed or sent as the rightful owner), must fail. A script that prints success unconditionally proves nothing.
* **Source-only scans:** the PoC is written from source and **not run**. It must say what result would demonstrate the defect and what a fixed build would return instead, take its target and credentials from placeholders, and never claim execution.

Prove impact with the minimum: read rather than modify, act only on objects the tester created (using the tester’s own second account as victim), create uniquely named files rather than overwriting application files, keep injection proofs read-only, and stop sending when the target stops answering. Commands whose only purpose is destruction are refused by guardrail code even when the prompt forbids them.

## Report coverage, limits, and retests[​](#report-coverage-limits-and-retests "Direct link to Report coverage, limits, and retests")

Report what was tested, what was found, and what is unknown, as three separate lists. Mark the scan complete only when every planned unit reported; otherwise mark it **partial** and name the unfinished units, the tool or model budget that stopped them, and any model refusal. A partial scan with useful findings is a normal outcome; calling it complete is a defect.

Close the loop:

* Retest previously recorded issues with their own reproduction plus control before declaring them fixed.
* Resume an interrupted scan only against the same source snapshot and configuration — detected by fingerprinting (hashing) snapshot content and configuration and comparing against the fingerprint stored by the original run, so any difference is visible — the specific hash is an implementation choice; storing and comparing it is not; changed source starts a new scan, because completed units cannot be reused against different code.
* Keep findings, notes, and coverage in the scan workspace so a human can audit every claim back to evidence.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* <!-- -->
  Human authorization recorded; scope changes re-confirmed; scope enforced outside the prompt.
* <!-- -->
  Deterministic inventory built before model reasoning; inventory retained as the coverage denominator.
* <!-- -->
  Every source segment or route assigned; explicit reviewed/unreviewed status per unit.
* <!-- -->
  Authorization tested as an identity × route × method × object matrix, with a control per finding.
* <!-- -->
  Every finding meets the evidence contract and shows demonstrated impact, not only a symptom.
* <!-- -->
  Independent fresh-context verification with negative controls — blinded to the claim itself for findings that will be relied on; producer cannot approve its own findings.
* <!-- -->
  Bound evidence snapshotted immutably by hash, role-ordered, and versioned against the report; cited proofs checked against the claimed class in code.
* <!-- -->
  PoCs executed attack-and-control where runtime proof is authorized, or honestly marked not-run for source-only findings.
* <!-- -->
  Minimum-harm rules and destructive-command refusals enforced in code.
* <!-- -->
  Coverage report lists tested, untested, and limited units; partial is never reported as clean.
* <!-- -->
  Retests and resumes bound to the original snapshot and scope.

## Next[​](#next "Direct link to Next")

* [Using an AI assistant to scan: roles, tools, and guardrails](/docs/ai-security-scanning/ai-assistant-patterns.md) — how to structure the assistant itself so the methodology above is executable.
* [Browser and backend authentication](/docs/authentication/browser-backend.md) — the identity boundaries the identity matrix probes.
* [Authentication flow patterns](/docs/authentication/flow-patterns.md) — session, token, and backend-for-frontend choices that determine where authorization checks belong.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OWASP Web Security Testing Guide](https://owasp.org/www-project-web-security-testing-guide/) — the weakness-family checklist tradition this methodology follows for web applications.
* [MITRE ATT\&CK](https://attack.mitre.org/) — technique vocabulary for describing adversary behavior in findings and reports.
* [Common Weakness Enumeration](https://cwe.mitre.org/) — shared weakness identifiers for the evidence contract.
