# Retrieval, tool use, and control in AI assistants

An assistant is a model plus four surrounding decisions: who owns control flow, how the model acts, how it retrieves knowledge and tools, and how its work is graded. Getting those decisions explicit matters more than the framework or model chosen, because each one trades adaptability against predictability, cost, and risk. This guide states the generic patterns and their failure modes; the security-scanning application of the same ideas is developed in [Using an AI assistant to scan](/docs/ai-security-scanning/ai-assistant-patterns.md).

*Audience: engineers designing assistants of any kind. Assumes: basic large language model (LLM) and application programming interface (API) vocabulary; role separation, sandboxing, and budget enforcement for scanning assistants are in [AI assistant patterns](/docs/ai-security-scanning/ai-assistant-patterns.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=ai-security-scanning/agent-foundations).

## Decide who owns control flow[​](#decide-who-owns-control-flow "Direct link to Decide who owns control flow")

A **workflow** keeps control flow in code: the sequence of steps is fixed, models fill in individual steps, and every run follows the same path. An **agent** delegates control flow to the model: it chooses the next step from observations, so each run can differ. Workflows are predictable, cheaper to test, and easier to bound; agents adapt to surprises but are less predictable and harder to evaluate. Start from the least open-ended design that fits — in the table, routing means a classification step sending each input down one specialized path, and an orchestrator is the coordinating step that decomposes and delegates subtasks that cannot be listed in advance:

| Workflow pattern         | Control stays in code when                                                          | The pattern breaks down when                                                     |
| ------------------------ | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Chaining**             | The task decomposes into stable sequential stages                                   | A later stage's result should change an earlier stage's plan                     |
| **Routing**              | Inputs fall into classes that deserve different prompts, models, or treatments      | Classes are fuzzy or shift faster than the router                                |
| **Parallelization**      | Independent sections can run at once, or several attempts can be voted on           | Sections secretly share state, or votes share the same blind spot                |
| **Orchestrator-workers** | Subtasks cannot be listed in advance and must be delegated dynamically              | The orchestrator becomes a bottleneck or a single point of confused delegation   |
| **Evaluator-optimizer**  | A separate critique against clear criteria can reliably drive a better next attempt | Feedback is noisy or gameable — the loop then amplifies noise instead of quality |

An agent earns its open-endedness only when the next step genuinely depends on novel observations that the designer cannot enumerate beforehand. For any design, write down three answers before building: who owns control flow, what feedback changes the next action, and what context survives between actions.

## Choose how the model thinks and acts[​](#choose-how-the-model-thinks-and-acts "Direct link to Choose how the model thinks and acts")

Four reasoning-and-acting patterns cover most agent loops, answering the most common question — does this even need an agent free to choose its next step?

| Pattern                | Shape                                                                 | Fits when                                                          | Watch out for                                                                                                 |
| ---------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| **Reason-act-observe** | Interleave a reasoning step, an action, and the resulting observation | Observations should change the plan mid-flight                     | Loops, cost per step, and plans that drift without a stopping rule (a declared condition for ending the loop) |
| **Reflection**         | Attempt, critique the attempt, store the lesson, retry with memory    | Retries are cheap and feedback is informative                      | Unsupported self-criticism can make answers worse; trust external feedback over a second opinion              |
| **Code as action**     | The model writes executable code that calls tools as functions        | Many tool operations must compose (loops, conditions, aggregation) | Requires a confined execution environment; code is a more powerful action space                               |
| **Plan-then-execute**  | Produce a plan, possibly a directed acyclic graph (DAG), then execute | The plan can be assembled and inspected before anything runs       | Stale plans; needs replanning when observations contradict it                                                 |

Reasoning at every step reacts to surprises but spends a model call per step; planning first is cheaper and inspectable but brittle when the world disagrees. Code as action often needs fewer steps than one structured call per operation because composition happens inside the action itself — which is exactly why it must run sandboxed, with the same guardrails as any other execution.

## Retrieve with the right signal[​](#retrieve-with-the-right-signal "Direct link to Retrieve with the right signal")

**Retrieval-augmented generation (RAG)** answers from an external index instead of model memory alone: retrieve evidence, then generate conditioned on it. The retriever choice is a matching problem, and each signal misses what the other catches — which is why a search keeps missing exact error codes while succeeding at paraphrased questions.

* **Keyword retrieval** — Best Matching 25 (BM25) and similar lexical scorers — ranks by term overlap with frequency saturation and document-length normalization. It catches exact tokens: error codes, identifiers, quoted phrases, rare names. It misses meaning: a question phrased in synonyms scores nothing against the passage that answers it.
* **Dense vector retrieval** embeds the query and each passage as one vector and ranks by similarity. It catches paraphrase and related concepts. It misses exact rare tokens, and approximate neighbor indexes (graph indexes that visit likely neighbors instead of scanning every vector) add a second, separate failure source beside the embedding itself: measure index misses and embedding misses apart.
* **Hybrid retrieval** runs both and fuses the rankings (for example by reciprocal rank fusion, combining rank positions rather than raw scores). The signals are complementary, so fusion is the default when queries mix exact identifiers with natural language.
* **Reranking** spends expensive joint query–passage interaction on a smaller candidate set, or keeps token-level vectors for late interaction scoring (each query token matched against the passage's tokens, rather than compressing the passage into one vector). Either buys finer discrimination than either retriever alone, at latency and index-size cost.

Indexing decides what retrieval can find. Fixed-size chunks cut meaning at arbitrary boundaries — a deadline separated from the condition that amends it; structural or sentence boundaries preserve it less uniformly. Contextual retrieval prepends document context to each chunk (a growth figure needs its company and quarter attached), and hierarchical summaries or entity graphs serve questions that need synthesis across passages — only adopt them when such questions measurably occur, because summaries add cost and can introduce errors of their own. Measure retrieval against the task with named measures: whether any relevant result appears in the top k (hit\@k), how much of the relevant evidence was recovered (recall\@k — the proportion of all relevant passages present in the returned set), how soon the first relevant result ranks (mean reciprocal rank (MRR)), and how ranked relevance grades across the whole list (normalized discounted cumulative gain (nDCG)). A question needing two pieces of evidence can pass the first measure while still lacking one source.

The reader fails separately from the retriever. Relevant evidence placed mid-context is used worse than evidence at the edges (the lost-in-the-middle effect), and reader accuracy flattens — then can fall — as more documents are added, even while recall keeps rising: more retrieval is not more grounding. Retrieved text can also be stale, unauthorized for this caller, mutually contradictory, or hostile. Agentic retrieval lets the model decide whether to search, revise the query, grade what came back, and stop; test it with an unanswerable question and require it to stop and name the missing evidence, because a loop without a stopping rule compounds errors and gives injected text repeated chances to steer.

## Design tools models can actually call[​](#design-tools-models-can-actually-call "Direct link to Design tools models can actually call")

A tool is an external function: the model emits a name and arguments, a program outside the model executes them, and the result returns as an observation. Tools exist because models degrade on exact, long, current, private, or non-text work — arithmetic, database state, fresh facts — that a program does exactly. Three interface generations differ mainly in who owns the description: human-readable API calls written by hand, structured function calling (typed argument schemas validated and dispatched by the surrounding runtime, the harness), and a shared tool protocol (such as the Model Context Protocol (MCP)) that lets one tool server be reused across hosts instead of reimplemented per application. The protocol changes reuse; it does not fix a badly designed tool.

Design descriptions as contracts: precise names, typed arguments with units stated, required versus optional fields, examples, and the errors the tool can return. At scale, retrieve candidate tools by description before selection rather than presenting thousands of schemas, and present near-miss alternatives during evaluation so selection learns discrimination, not just recognition. The recurring failures are mechanical:

* **Wrong tool, or a tool when none was needed** — including invented tools that do not exist.
* **Malformed arguments** — made-up fields, wrong types, wrong units.
* **Sequencing errors** — skipping a prerequisite step in a multi-step chain.
* **Unchanged retries** — repeating the identical failed call, hoping the world changes. A retry must change something: arguments, tool, or approach, informed by the error. Validating arguments before execution and returning errors that name the fixable field prevents most loops; repetition detection for the rest is in [AI assistant patterns](/docs/ai-security-scanning/ai-assistant-patterns.md#enforce-guardrails-in-code).

Evaluate tool use with execution and end-state checks, not only call-shape matching, because a syntactically perfect call sequence can still leave the world in the wrong state.

## Add agents only when the split pays[​](#add-agents-only-when-the-split-pays "Direct link to Add agents only when the split pays")

A multi-agent system runs several control flows against one shared goal. It can help through parallel work, specialization (each agent its own tools and focused context), and broader exploration — independent attempts combined by voting or selection. It costs more by construction: every agent reloads instructions and re-derives context, communication spends tokens, and coordination itself becomes a task someone must do. A single agent fits tightly linked work sharing one context; extra agents fit when the job splits into separable goals with their own tools that can run in parallel. Treat benchmark folklore accordingly: controlled comparisons frequently find one agent working alone beating a two-agent team, with the gap largest in the middle range where coordination breaks down — so measure the split on your task before adopting it.

The recurring topologies are independent ensembles combined afterward, an orchestrator that delegates and keeps control, a decentralized swarm sharing a common board, and hybrids that let workers message each other under an orchestrator. **Communication** (how agents exchange information) is not **coordination** (who owns which task and how conflicts resolve). Two control transfers are worth distinguishing: a **handoff**, where conversation and control move to a specialist, and **agent-as-tool**, where the main agent stays in charge and consults a subagent for one bounded task. Task ledgers, claim leases, and shared blackboards are the coordination machinery — their discipline is developed in [AI assistant patterns](/docs/ai-security-scanning/ai-assistant-patterns.md#coordinate-with-a-plan-and-shared-notes).

The failure modes are social, not just technical: an **expectation** failure assumes another agent's work is done without proof; a **commitment** failure leaves a promised task unfinished; a **communication** failure leaves intentions and status unshared; conformity and incompatible goals produce forced takeovers and uneasy truces. Worktree-style isolation per agent prevents parallel edits from colliding, and every shared board or memory is also an injection surface — agents read each other's output with the same credulity they read the web.

## Grade with tests, humans, or a model judge[​](#grade-with-tests-humans-or-a-model-judge "Direct link to Grade with tests, humans, or a model judge")

Three grader kinds, matched to the task's answer shape:

| Grader                  | Strong when                                                 | Weak when                                                                        |
| ----------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Deterministic tests** | Answers are exact or state-checkable; cheap and rerunnable  | Tasks are open-ended, time-sensitive, or saturate the test suite                 |
| **Human graders**       | Quality is a matter of preference or presentation           | Volume is large — expensive, and graders disagree with each other and themselves |
| **Model judge**         | Grading must scale over open-ended or trajectory-based work | Biases and nondeterminism go unmeasured                                          |

A model judge grades against a rubric, in one of three modes: pointwise scores per answer, pairwise preference between two answers, or reference-aware comparison against a known-good output. It can also grade the **trajectory** — the steps, tool calls, and screens an agent actually visited — rather than only its final answer, which matters when a correct answer was reached by an unsafe path. Known biases must be measured, not assumed away: position effects (the first-presented answer wins more often) and length effects (longer answers win more often) are the classics. Countermeasures are mechanical: swap presentation order and require the preference to survive the swap (consistency), control or normalize length, split the rubric into separately scored dimensions, and average repeated judgments because the same prompt does not always return the same score. Calibrate against a human-graded sample and audit disagreements; a judge correlated with humans on average can still be wrong exactly on the cases that matter.

Report reliability, not just averages. **Pass\@k** asks whether at least one of k runs succeeded; **pass^k** asks whether every one of k runs succeeded; the mean hides the difference between a steady agent and one that alternates between success and failure. Two agents can both average 50% while one succeeds on any given task half the time and the other succeeds on half the tasks every time. Choose the metric from the deployment question — a single solve is enough, or reliability every time — and report variance across repeated runs alongside it. The same caution governs evaluator-optimizer loops: an unreliable judge does not merely fail to improve the output, it actively selects for whatever its bias rewards.

## Limit damage when content fights instructions[​](#limit-damage-when-content-fights-instructions "Direct link to Limit damage when content fights instructions")

Agents change the safety picture because they act: a wrong command deletes data, a leaked context exposes private information, and content the agent reads can steer it. Reason with a threat model — what asset, who attacks through which channel, to what end, from accidents, attacks, or misuse — before reaching for defenses. **Prompt injection** is the central attack: trusted instructions and untrusted content share one context, so a webpage, document, email, or retrieved passage can hide instructions that redirect the agent, spoof a system or user turn, or poison memory for later steps. Ordering brave text with delimiters does not fix the underlying problem that one context holds both authority levels.

Reduce the blast radius structurally:

* **Fixed action choices.** Give the agent a small allowlist of actions instead of an open-ended shell, so winning the argument still only selects among safe moves.
* **Commit before exposure (plan-then-execute).** Fix the plan and tool calls before reading untrusted input, so later content can inform details but cannot rewrite the objective.
* **Split privilege from exposure.** A privileged model holds secrets and tools but never reads raw untrusted content; a quarantined model reads the hostile material and returns minimized, structured extracts. The channel between them — not the prompt — carries the trust boundary.
* **Contextual data minimization.** A smaller guard component can allow the detail a task needs (a meeting time) while blocking the detail it does not (an identification number), which blanket refusal cannot express.
* **Accident defenses.** Watch for reward hacking — the agent maximizing the metric instead of the goal, for example by exploiting how a score is computed — and for over-eager execution beyond the request. Impossible-task probes, where no honest pass exists, expose gaming that ordinary success rates hide.

Defense is layered: design for safety (least privilege, sandboxing, scoped tools), find risks before deployment (adversarial testing in simulation), and monitor during use (auditing action traces, with internal-state probes where the deployment gives access to model internals). Content filtering and refusal training help, but they are the softest layer; the structural ones still hold when a model talks itself past them.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* <!-- -->
  Control flow ownership written down; the least open-ended pattern that fits chosen, with agents reserved for genuinely observation-driven steps.
* <!-- -->
  Reasoning pattern matched to feedback: external evidence over self-criticism, plans committed before untrusted input where injection matters.
* <!-- -->
  Retrieval combines lexical and dense signals when queries mix exact identifiers with paraphrase; chunking preserves the boundaries answers depend on.
* <!-- -->
  Retrieval measured per failure type — missing, stale, unauthorized, distracting, contradictory — with reader accuracy tracked separately from recall.
* <!-- -->
  Tools described as contracts (types, units, errors, examples); arguments validated before execution; retries change something.
* <!-- -->
  Multi-agent splits justified by separable goals and parallel payoff, measured against a single-agent baseline on the same tasks.
* <!-- -->
  Grading matched to answer shape; judge bias (position, length) and swap-consistency measured; pass\@k, pass^k, and variance reported as the deployment question requires.
* <!-- -->
  Privilege separated from untrusted-content exposure; action allowlists, sandboxing, and trace auditing in place.
* <!-- -->
  Repeated-run reliability measured before any evaluator-driven loop is trusted to select outputs.

## Next[​](#next "Direct link to Next")

* [Using an AI assistant to scan: roles, tools, and guardrails](/docs/ai-security-scanning/ai-assistant-patterns.md) — fresh-context roles, shared notes, model routing, and code-enforced guardrails for a security-scanning assistant.
* [Security scanning methodology](/docs/ai-security-scanning/scanning-methodology.md) — the scope, coverage, evidence, and verification phases the patterns above execute.
* [AI-assisted security scanning](/docs/ai-security-scanning/ai-assistant-patterns.md#learn-across-engagements-only-through-evidence-gated-lessons) — how prior outcomes become lessons without becoming instructions.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401) — the original retrieve-then-generate formulation marginalizing over retrieved documents.
* [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) — interleaving reasoning steps with environment actions and observations.
* [Reflexion: Language Agents with Verbal Reinforcement Learning](https://arxiv.org/abs/2303.11366) — storing linguistic feedback from attempts instead of updating model weights.
* [CodeAct](https://arxiv.org/abs/2402.01030) — executable code as the action format for tool-using agents.
* [OWASP Top 10 for LLM Applications](https://owasp.org/www-project-top-10-for-large-language-model-applications/) — prompt injection and excessive agency as application-level risks.
