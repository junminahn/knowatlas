# Stopping a stream must stop the work behind it

Pressing Stop in a chat user interface (UI) looks like a local act: the streamed text freezes and the button changes. Cancellation is complete only when a stop signal reaches the worker producing the text. **Token streaming** is incremental generation in which a model emits one token — the next unit of output — at a time and the backend sends each token as it becomes available, rather than waiting for the full answer. That production runs on a graphics processing unit (GPU) and continues until something tells it to end, even if nobody is still watching the stream.

Treat stop as a distributed signal, not a display event. It must travel from the client through every intermediary to the backend service, into the inference scheduler, and finally to the worker that generates tokens. Each hop either propagates the cancellation or can silently swallow it, leaving generation running behind a closed or frozen view.

*Audience: engineers building streaming chat or other incremental generation features. Assumes: the streaming transports in [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md#one-way-streaming-sse-and-fetch-streams), plus the timeout budgets in [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md#budget-timeouts-and-retries-across-every-hop) and the draining rules in [its health and draining section](/docs/networking/architecture-selection.md#make-health-checks-and-draining-agree).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/cancellable-generation).

Design exercise

This guide uses a chat stop button as its motivating case for language-model generation. It teaches a reusable cancellation design and makes no claim about any real product's implementation.

## The problem: closing the view does not close the work[​](#the-problem-closing-the-view-does-not-close-the-work "Direct link to The problem: closing the view does not close the work")

The naive stop handler changes only the client. It stops rendering, closes the stream, or discards incoming tokens — and sends nothing authoritative to the backend. If the backend never learns that the user stopped, the worker keeps generating until the answer finishes or reaches a maximum length. The user sees a stopped conversation; the system pays for a complete one. The wasted work also keeps a scheduler slot busy and holds GPU memory that other requests could use.

A large language model (LLM) generates output in steps: each generation step is one round of computation that produces the next token. Token streaming therefore has a moving frontier. At any moment some tokens exist, one step may be in flight, and more tokens are planned but not yet produced. Cancellation has to name a point on that frontier — the last token the worker generated before it honored the stop — and make every later part of the system agree on that point.

| Hop                    | Signal that must arrive                                    | Proof the work ended                                 |
| ---------------------- | ---------------------------------------------------------- | ---------------------------------------------------- |
| Client                 | Abort the stream and/or send an explicit stop request      | No new tokens are requested or rendered              |
| Intermediary           | Close propagated onward toward the backend, not swallowed  | Upstream connection closes promptly, without a retry |
| Backend service        | Cancellation recorded against the generation request       | Request state leaves `running` for a terminal state  |
| Scheduler and worker   | Stop flag observed; request removed from the schedule      | No further generation steps are admitted for it      |
| Storage and accounting | Partial output and token count finalized at the stop point | Output marked `stopped`; cache and slot released     |

## Design rules: propagate cancellation to the worker[​](#design-rules-propagate-cancellation-to-the-worker "Direct link to Design rules: propagate cancellation to the worker")

Give cancellation one backend operation that every path converges on: an explicit stop request, a client abort, disconnect detection, a timeout, and lease expiry should all end in the same recorded cancellation of the same generation request. The rules below define that operation and the cleanup it must trigger.

Carry one generation request identifier through the whole chain. The stream, the stop request, the scheduler entry, the worker's flag, the persisted partial output, and the accounting record all name the same request, so a cancellation targets exactly one generation — never a neighboring request in the same batch — and logs can correlate the click, the close, and the cleanup.

### Make stop an explicit, idempotent request state[​](#make-stop-an-explicit-idempotent-request-state "Direct link to Make stop an explicit, idempotent request state")

Record stop as a state transition on the generation request, not as a local UI flag. **Idempotent** means applying the operation more than once has the same effect as applying it once: a second click, a retried stop request, and a disconnect that arrives afterward all find the cancellation already recorded and change nothing. The stop operation must be authorized for the request's owner, like the request that started generation.

The transition resolves a race with normal completion. A user can press Stop in the same instant the worker produces the final token, so `stopped` and `completed` must compete for one terminal state: whichever claim is recorded first wins, and the losing operation becomes a no-op that reports the state already chosen. If `completed` wins, the answer is complete and stop had no effect to apply. If `stopped` wins, no further token may be presented as a completion.

Persist the partial output at the cancellation point and mark it `stopped`. Keep every token generated up to the effective stop sequence, present it as an incomplete answer, and never silently relabel it `completed` or discard it because the stream closed. Persistence matters most when the client disappeared: the partial answer should still be there, correctly marked, when the user returns.

Acknowledge the outcome instead of assuming it. Until the backend replies, the client truthfully shows a stopping state, because tokens generated between the click and the effective point may still arrive. The acknowledgment reports which terminal state won the race — `stopped` at a named sequence, or `completed` — so the client can freeze rendering at exactly that sequence rather than at whatever happened to be on screen.

Hiding the UI is not cancelling the work: every hop must pass the stop signal onward.

### Propagate disconnect through every hop[​](#propagate-disconnect-through-every-hop "Direct link to Propagate disconnect through every hop")

An explicit stop covers the connected client. Disconnection covers the rest: the tab closes, the network drops, or the process crashes. Detect it at each hop. When a peer closes, the next write to that connection fails with a broken pipe (the receiving side is gone), and reading the connection reaches end-of-file. The component that notices must propagate the close onward — from client to intermediary to backend — and record the same cancellation, rather than buffering output, retrying delivery to a vanished reader, or holding the upstream connection open.

Proxies, gateways, and load balancers are where propagation usually fails. A buffering intermediary can absorb tokens for a client that has left and report success to the worker, so no write ever fails. Configure and test each hop to forward closes and flush rather than buffer, within the end-to-end timeout and draining budgets described in [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md#budget-timeouts-and-retries-across-every-hop).

Disconnect detection is the fallback, not the primary path. An explicit stop works while the client is still connected, lets the backend acknowledge the terminal state, and persists the partial answer deliberately. A broken connection contains no request; the backend infers cancellation from the close and follows the same cleanup, but it cannot ask the departed client anything.

Match the stop path to the transport, using the mechanisms in [one-way streaming: Server-Sent Events (SSE) and fetch streams](/docs/networking/realtime-sync.md#one-way-streaming-sse-and-fetch-streams) without changing them here. An SSE stream is one-way, so the client sends its stop as a separate Hypertext Transfer Protocol (HTTP) request while the stream is still open, then closes the stream after the backend records the cancellation. A fetch stream is aborted in flight, and the resulting disconnect is what the backend detects. Both paths converge on the same recorded cancellation; closing the view before either path records it loses the race to the next generation step.

### Cancel cooperatively, between generation steps[​](#cancel-cooperatively-between-generation-steps "Direct link to Cancel cooperatively, between generation steps")

Generation is **cooperatively canceled** when the worker itself checks for a stop flag between steps and ends the request at a step boundary. The flag is set by the backend service when cancellation is recorded; the worker reads it before admitting the next step. Cancellation latency is therefore bounded by step granularity: in the worst case, the remainder of the step already in flight finishes, and then no new step starts. Smaller steps cancel sooner; there is no same-instant kill.

Do not force-stop a computation mid-step. Interrupting a step can leave the request's cached state inconsistent, and where one batched computation serves several requests, killing it would destroy other users' work along with the canceled request. The safe contract is narrower and testable: after the flag is observed, zero further steps are admitted for that request.

### Remove the request from the inference schedule[​](#remove-the-request-from-the-inference-schedule "Direct link to Remove the request from the inference schedule")

**Inference scheduling** is the decision, repeated each step, about which active requests advance next; schedulers often batch several requests' steps into one computation. Cancellation is not finished when the flag is set — it is finished when the scheduler stops admitting the request. Mark the request canceled, remove it from the active schedule at the next boundary, and free its place for queued work.

The same removal must apply to a request canceled while still queued, before its first step. A queued request that nobody removes will eventually run in full for a user who already left — zombie work created before generation even began. A queued request has produced no key-value cache yet, since that per-request state accumulates only once generation steps run, so removing it from the queue is its whole cleanup.

### Release the key-value cache and close accounting at the effective point[​](#release-the-key-value-cache-and-close-accounting-at-the-effective-point "Direct link to Release the key-value cache and close accounting at the effective point")

During generation each request accumulates a **key-value cache (KV cache)**: the per-request stored attention state the model reuses to produce the next token. It grows with the conversation and output, and it occupies GPU memory for as long as the request is alive. Release the request's KV cache blocks when it ends — on cancellation and on completion alike — through one cleanup path that also runs after errors, timeouts, and disconnects. Blocks shared with other requests are released by reference, not deleted under their owners.

Accounting closes at the **cancellation effective point**: the sequence of the last token the worker generated before it observed the stop flag. Metering and billing stop at that sequence — not at the maximum length the request would have reached, and not at the moment the client's UI froze if the worker kept generating afterward. State the policy for tokens produced between the click and the flag's observation explicitly, apply it consistently, and record the effective sequence with the partial output so the charge can be audited.

Order the cleanup so no observer sees a finished request that still holds resources. Freeze the token sequence, persist the partial output, remove the request from the schedule, release its KV cache blocks and slot, and only then publish the terminal state that other components act on. Reversing the last two steps lets a fresh request compete for memory the canceled request has not yet returned.

Disconnect propagation can still fail, so orphaned work needs a backstop. A **lease** is a time-bounded claim that its holder renews to keep it valid; when renewals stop, the claim expires and another component may reclaim the work. Have the component owning the client connection renew the request's lease with periodic heartbeat messages while that connection is demonstrably alive, and require the worker to hold an unexpired lease to admit each step. If the client vanishes without a propagated close, the lease expires, the worker's next check cancels the request, and cleanup releases the cache. The lease bounds how long a zombie can live; it does not replace the fast explicit-stop path.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Zombie generation after the client left.** The disconnect is never detected or propagated, so the worker generates to completion for nobody. GPU time, scheduler slots, and KV cache are wasted, and the partial output may be billed as a full answer. Lease expiry and disconnect tests are the defenses.
* **Stop button only hiding the user interface.** The client discards tokens but sends no abort and no stop request. The backend sees a healthy, reading recipient — especially behind a buffering proxy — and generation continues indefinitely. A stop control that does not reach the backend is decoration.
* **Half-closed connections through proxies.** One direction of the connection closes while the other stays open, so the worker's writes keep succeeding into intermediary buffers and no broken pipe announces the departure. Detection waits for a buffer to fill or a timeout to fire. Test each hop with a one-direction close, not only a full disconnect.
* **Cancel storm.** A deployment drain, an outage announcement, or a client bug makes thousands of users stop at once. Uncoalesced cancel requests can flood the control path and crowd out the generation work they are trying to end, while retries multiply the load. Coalesce duplicate stops per request behind the idempotent flag, keep the stop operation cheap, and bound retries.
* **Cache leak.** An exit path — cancel, error, timeout, or crash — skips KV cache release, so memory stays held by requests that will never generate again. Capacity shrinks silently until admission fails or the GPU runs out of memory. One cleanup path for every terminal state, plus an alert on cache held by requests with no active worker, prevents the slow leak.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Is there an explicit stop path?** Prefer an authenticated stop request or stream abort that the backend records before anything else happens. Disconnect detection is the fallback for clients that cannot ask.
2. **Does the client learn the outcome?** Return the terminal state and its token sequence, so the interface shows stopping until the backend confirms whether `stopped` or `completed` won.
3. **Does every hop propagate closes and deadlines?** Test the real chain — client, proxy, gateway, backend — for prompt close propagation and no buffering of a stream whose reader has gone.
4. **Can the worker observe the flag soon enough?** Measure step duration and set a cancellation latency budget from it; the bound is the step in flight, not the click.
5. **Who wins the race with the final token?** Assign one terminal state — `stopped` or `completed` — claimed exactly once, with partial output persisted and marked to match.
6. **Is cleanup unified?** Scheduler removal, KV cache release, slot freeing, and accounting close must run on every exit: cancel, completion, error, timeout, disconnect, and drain.
7. **How long can an orphan live?** Set lease expiry from heartbeat cadence and a missed-renewal count, so the worst-case zombie duration is a stated bound you chose, not an accident of timeouts.
8. **Can you prove it under load?** Fault-test cancels during batching, against the final token, through every proxy hop, and as a storm — before users find the gaps.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record stop as an authorized, idempotent state transition on the generation request; coalesce duplicates instead of enqueueing them.
* Send an explicit stop or abort from the client; never let the stop button change only what is rendered.
* Acknowledge the terminal state and effective token sequence back to the client; show stopping, not stopped, until that reply arrives.
* Exercise each transport's stop path — a separate stop request beside an SSE stream, and an in-flight fetch abort — through the real proxy chain.
* Propagate client disconnects through every intermediary without buffering or retrying to a vanished reader; test half-closed connections per hop.
* Check the stop flag between generation steps and remove canceled requests from the inference schedule, including requests still queued.
* Claim exactly one terminal state, `stopped` or `completed`, when stop and the final token race; make the loser a no-op.
* Persist partial output up to the cancellation effective point and mark it `stopped`; close metering and billing at that same sequence.
* Release the KV cache and scheduler slot through one cleanup path shared by cancel, completion, error, timeout, disconnect, and drain.
* Back orphan detection with a heartbeat-renewed lease; alert on expired leases and on cache held by requests with no active worker.
* Measure stop-to-effective latency, tokens generated after stop, and zombie duration; alarm when they exceed the budgets chosen above.
* Load-test cancel storms, proxy restarts mid-stream, client crashes, and deployment drains alongside normal generation.

## Next[​](#next "Direct link to Next")

* Re-read the topic start, [Read receipts with cursors, not per-message rows](/docs/system-design/read-receipts.md), to revisit how a participant's progress is represented — the same discipline of naming an exact position applies to the token sequence where cancellation took effect.
* Return to [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for the streaming transports this guide assumes, including reconnect and resumption.

## References[​](#references "Direct link to References")

Internal guides:

* [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) — streaming transports, reconnect, and intermediary behavior for long-lived connections.
* [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) — end-to-end timeout budgets, deadline propagation, and draining.
* [Read receipts with cursors, not per-message rows](/docs/system-design/read-receipts.md) — representing a participant's exact progress position in a sequence.

Standards:

* [Fetch Standard](https://fetch.spec.whatwg.org/)
* [Server-Sent Events — HTML Standard](https://html.spec.whatwg.org/multipage/server-sent-events.html)
