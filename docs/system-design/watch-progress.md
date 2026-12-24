# Resume playback with checkpointed progress

Watch progress answers one question: where did this viewer stop in this item? A **checkpoint** is a saved playhead position that a player writes periodically while playback continues, on pause, and on exit, so another device can resume near that point. The design stores only the latest position for each viewer profile and item, overwrites it as playback advances, and orders competing writes from several devices. The interesting problems are not saving a number; they are keeping writes affordable while playback runs, and stopping an old device from silently rewinding newer progress.

*Audience: engineers building cross-device resume for video, audio, or similar media playback. Assumes: reconnect catch-up from [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md); the companion [File sync](/docs/system-design/file-sync.md) later extends resumable transfer state to files.*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/watch-progress).

Design exercise

This guide uses resuming a video across devices as its motivating case to teach a general checkpoint pattern. It makes no claim that any real product uses this design, and it does not describe any company's undisclosed internal implementation.

## The problem: save often enough to resume, rarely enough to afford[​](#the-problem-save-often-enough-to-resume-rarely-enough-to-afford "Direct link to The problem: save often enough to resume, rarely enough to afford")

Saving only on a clean exit loses the whole session when an application crashes, a battery dies, or an operating system kills the player. Saving on every player event is fresh but wasteful: playback generates position updates many times per second, most are overwritten moments later, and each one costs a network request, a database write, battery, and server capacity. Resume accuracy does not need frame-level freshness; it needs a bounded amount of new progress to lose, which a chosen checkpoint interval provides.

| Save trigger                        | Resume freshness                   | Cost and failure shape                         |
| ----------------------------------- | ---------------------------------- | ---------------------------------------------- |
| Every frame or player event         | Freshest                           | Many writes, most overwritten immediately      |
| Only on pause or clean exit         | Fresh after a clean exit           | A crash loses the entire session               |
| Periodic, plus pause and exit flush | Loses at most the current interval | Bounded writes; a crash loses a bounded amount |

Splitting the triggers matters because no single one is reliable. Periodic saving bounds what a crash can lose, pause and exit saving captures deliberate stops immediately, and coalescing keeps the total write rate low. The rest of the design protects that simple trade from stale devices, offline playback, and profile mix-ups.

## The model: one latest checkpoint per profile and item[​](#the-model-one-latest-checkpoint-per-profile-and-item "Direct link to The model: one latest checkpoint per profile and item")

Define a **profile** as a named viewing identity under an account — often one person, on a shared account or a shared device — whose progress stays separate from other profiles. Define an **item** as the specific playable unit to resume, such as one film, episode, or clip; a series name alone does not identify which episode stopped, so checkpoints key on the item, not the display title.

A checkpoint record carries these fields:

```
{ profile, item, positionSeconds, durationSeconds, version, device, updatedAt }
```

* **Profile and item identifiers** name the two halves of the record key. Use stable identifiers assigned by the service, never display names, which change and can collide.
* **Position** is the playhead position in seconds, clamped to the item duration. **Duration** is the total length in seconds known when the checkpoint was written; together they support completion checks and clamp a position a client reports past the end.
* **Version** is a server-assigned, strictly increasing integer for this one record — a **monotonic** counter that only moves forward. It is the ordering authority described below, scoped to this profile and item, not a global sequence.
* **Device** is an opaque identifier for the installation that wrote the checkpoint. It supports diagnostics and a prompt such as “last watched on the living-room television”; it is never a credential.
* **UpdatedAt** is the server time when the checkpoint was accepted, not the sending device's clock time.

Store exactly one record per profile and item, and overwrite it with the latest accepted checkpoint. That mirrors the **read cursor** in [Read receipts with cursors, not per-message rows](/docs/system-design/read-receipts.md): one saved position per participant replaces a growing history of reports. Resume needs the current position, not a log of every position, so store the position and keep playback analytics or history — if the product needs them at all — in a separate record with its own retention and privacy rules.

## Design rules[​](#design-rules "Direct link to Design rules")

### Save periodically, and flush on pause, jumps, and exit[​](#save-periodically-and-flush-on-pause-jumps-and-exit "Direct link to Save periodically, and flush on pause, jumps, and exit")

Choose a checkpoint interval in seconds of playback as an explicit product parameter: shorter intervals resume closer to the stop point and write more often. The maximum new progress a crash can lose is the **loss window**: the checkpoint interval, plus any coalescing delay, plus a write still in flight. State that loss window in product terms — resume may lose up to one checkpoint interval of new progress — instead of promising exact resume.

Flush a checkpoint promptly on pause, on switching items or profiles, and when playback backgrounds. A seek or skip is a discontinuity, so save once the playhead settles at its new position rather than waiting for the next interval; otherwise a crash resumes before the jump the viewer just made. Treat the exit flush as best effort — an operating system can kill a player before the write finishes — which is why the periodic save, not the exit save, provides the guarantee.

### Coalesce pending checkpoints into the latest write[​](#coalesce-pending-checkpoints-into-the-latest-write "Direct link to Coalesce pending checkpoints into the latest write")

**Coalescing** merges successive pending saves into one write of the newest value. Debounce waits for updates to stop, throttle sends at most one save per interval, and batching combines pending checkpoints for several items into one request; in a single playback session the periodic throttle plus a pause flush usually achieves the same effect. Keep only the newest unsent checkpoint per profile and item, locally and in any offline queue: a queued older position must be dropped, never sent after a newer one.

The server stores the incoming checkpoint with an **upsert** — insert the record if absent, otherwise replace it under the same profile-and-item key. Give each save attempt a stable operation identifier so retrying that same attempt after an ambiguous failure is **idempotent**, meaning the repeated application leaves the same record as one application. For the delivery and duplicate boundaries behind retries, see [Delivery, ordering, and durability guarantees](/docs/messaging/messaging-systems.md#delivery-ordering-and-durability-guarantees).

### Let the monotonic version reject stale overwrites[​](#let-the-monotonic-version-reject-stale-overwrites "Direct link to Let the monotonic version reject stale overwrites")

The server increments a record's version on each accepted checkpoint. A client sends the base version it last fetched or was granted, and the server accepts the write conditionally — a compare-and-swap against that base version — returning the current record instead when the base is stale. A phone that fetched version 40, played offline, and reconnects after the television advanced the record to version 52 therefore cannot overwrite 52 with its older position; it receives the newer checkpoint and resolves the conflict by policy.

Do not order checkpoints by device clocks, and do not assume that arrival order at the server means freshest content: a delayed offline write arrives last precisely because it was delayed. Per-record monotonic versions compare checkpoints for the same profile and item regardless of which device produced them. A counter local to one device cannot do this job, because two devices start from unrelated local counts.

### Queue offline, then reconcile on reconnect[​](#queue-offline-then-reconcile-on-reconnect "Direct link to Queue offline, then reconcile on reconnect")

While offline, keep the latest pending checkpoint per profile and item in durable local storage if the product promises offline resume across restarts, replacing queued values instead of accumulating one entry per tick. On reconnect, check the server record's version before sending, then reconcile by the conflict policy below. Use the resume method in [Make reconnects resume, not restart](/docs/networking/realtime-sync.md#make-reconnects-resume-not-restart) rather than restarting playback state from scratch.

### Resolve two devices watching the same item explicitly[​](#resolve-two-devices-watching-the-same-item-explicitly "Direct link to Resolve two devices watching the same item explicitly")

Conflict is normal when the same profile plays one item on a television and a phone, or pauses on one device while another continues. Pick the policy before launch, because each one sacrifices something different:

| Policy                          | Rule                                                               | Tradeoff                                                                                          |
| ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Most-recent checkpoint wins     | Highest-version, latest accepted checkpoint replaces the record    | Automatic and reflects the latest activity; can discard the other device's progress               |
| Furthest position wins          | Keep the largest `positionSeconds`                                 | Never rewinds, but defeats deliberate rewatching, rewinding, and undoing an accidental skip ahead |
| Explicit “continue from” prompt | Show each position, device, and time, and ask the viewer to choose | Respects intent; adds friction, sometimes mid-playback on a shared screen                         |

Default to most-recent-wins, because “latest activity” matches what viewers expect when they pick up a different device. Add the prompt only when the divergence is material — positions apart by more than a product-defined margin, or the competing checkpoint is very recent — and show enough context (position, device, updated time) for a meaningful choice. Reserve furthest-wins for products where rewinding is rare and losing the furthest point is the worse failure; state that choice rather than letting a merge rule imply it.

### Mark completion and clear the continue row[​](#mark-completion-and-clear-the-continue-row "Direct link to Mark completion and clear the continue row")

The **continue row** is the home-screen collection of partially watched items offered for resume. Define a **completion threshold** as the point near the end where an item counts as finished — for example, position at or beyond a chosen percentage of duration, or within a chosen number of seconds of the end. The product picks one formula (or either condition), then tests it against short items and items whose endings include long credits, where the same percentages mean very different remaining times.

At or past the threshold, mark the record completed and exclude the item from the continue row; offer restart-from-the-beginning as a separate, explicit action. Seeking back below the threshold or restarting clears completion and resumes checkpointing the new position. For live or unbounded items with no reliable duration, drive completion from the ended event and catalog metadata instead of a percentage, and clamp every reported position to a known duration before any threshold arithmetic.

### Separate profiles, and authorize every read and write[​](#separate-profiles-and-authorize-every-read-and-write "Direct link to Separate profiles, and authorize every read and write")

The record key is the (profile, item) pair, and progress is never shared across profiles by default — not on the same account, and not on the same device. A shared device selects a profile before playback, and every local cache, queue, and pending checkpoint is keyed by profile as well as item, so switching profiles cannot flush one person's position into another's record.

A client-supplied profile identifier is a selector, not proof of belonging. On every read and write, the server derives the account from the authenticated session and authorizes that the requested profile belongs to it; reject or ignore requests for profiles outside that account instead of trusting the identifier in the request.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Clock skew.** Device clocks disagree and jump when corrected, so ordering by client timestamps lets a device with a fast clock win conflicts and a slow clock lose them. Order by the server-assigned monotonic version and server receipt time, and treat device timestamps as diagnostic hints only.
* **Lost final checkpoint.** A crash, kill, or dead battery can land between periodic saves, and an exit flush may never be delivered. Accept the bounded loss window, shrink the interval if the product promises tighter resume, and never claim the final seconds were saved.
* **Stale device overwrites newer progress.** An offline device reconnecting with an old position can rewind the record to that older position unless the version check rejects it. Test the two-device race explicitly; arrival order alone is not freshness.
* **Wrong-item or wrong-profile bleed.** Display titles collide and get renamed, episode identifiers get reused, and a profile switch can race a pending flush into the previous profile's record. Key everything on stable profile and item identifiers, include the profile in cache and queue keys, and flush or discard pending checkpoints at a profile switch.
* **Duration or edition mismatch.** The same item identifier reused for a different cut — a longer edition, a remaster with moved credits — makes a stored position land in the wrong scene. Include the edition in the item identifier, and treat a duration that disagrees with the catalog as a conflict to surface, not a value to clamp silently.
* **Intentional rewind reads as a conflict.** Furthest-wins and naive maximum merges punish viewers who rewatch a scene or restart an item. Keep rewind and restart first-class: they write a newer checkpoint with a lower position, and the most-recent policy honors them.
* **Unbounded offline queues and retry storms.** Queueing every tick while offline, or retrying aggressively on reconnect, converts an outage into a write burst of stale values. Coalesce the queue to the latest checkpoint per item, bound its size, and back off retries.
* **Privacy of viewing history.** A checkpoint reveals what was watched, how far, when, and on which device, and a shared home screen can expose one profile's progress to everyone in the room. Restrict progress to its owning profile, keep titles and positions out of logs and analytics events, honor deletion of profiles and items, and treat the device identifier as a resettable installation label rather than a tracking identity.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Start with one record per profile and item**, saved periodically and on pause or exit, with coalescing. This simplest design already gives bounded-loss, cross-device resume for the common case.
2. **Add the server monotonic version and conditional upsert** as soon as more than one device, or offline playback, can write the same record. Without it, stale overwrites are a matter of time.
3. **Default to most-recent-wins, then add the continue-from prompt** only for materially divergent checkpoints. Reach for furthest-wins only when deliberate rewind is rare and the product explicitly prefers never rewinding.
4. **Add completion and continue-row filtering** once item durations and the threshold formula are stable for the catalog, including short and live items.
5. **Keep history and analytics separate.** Add an append-only viewing log only for a defined product need, with its own retention and privacy review; resume itself should never scan it.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record the checkpoint schema, the (profile, item) key, and which clock and counter order writes.
* State the checkpoint interval and the resulting loss window as an explicit product promise; test crash recovery against it.
* Flush on pause, seek settle, item and profile switch, and exit; treat exit delivery as best effort.
* Coalesce to the latest unsent checkpoint per profile and item; bound and persist the offline queue only if offline resume is promised.
* Assign versions on the server and accept writes conditionally on the client's base version; test that a stale reconnect cannot overwrite a newer record.
* Make save attempts idempotent under retry with a stable operation identifier per attempt.
* Decide the two-device conflict policy in writing; test most-recent, furthest, and prompt paths with divergent positions.
* Define the completion threshold formula; test near-end seeks, short items, credits, restart-after-completion, and live items without a duration.
* Authorize the profile against the authenticated account on every read and write; never trust a client-supplied profile identifier alone.
* Key local caches, queues, and pending writes by profile and item; test wrong-profile and wrong-item bleed, plus duration-mismatch handling.
* Minimize viewing-history exposure: restrict reads to the owning profile, keep titles and positions out of logs, and delete progress with its profile or item.
* Dashboard checkpoint write volume, stale-write rejections, offline queue age, and conflict-prompt rates, with an owner for each alert.

## Next[​](#next "Direct link to Next")

* Continue to [File sync](/docs/system-design/file-sync.md) for the sibling exercise: syncing changed files by uploading only the chunks the server does not already hold.
* Revisit [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for the reconnect method this design relies on, and [Read receipts with cursors, not per-message rows](/docs/system-design/read-receipts.md) for the single-position-per-participant pattern behind the checkpoint record.

## References[​](#references "Direct link to References")

* [Read receipts with cursors, not per-message rows](/docs/system-design/read-receipts.md) — one saved position per participant instead of a history of reports.
* [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) — reconnect and catch-up discipline for online and offline devices.
* [Message queues and event streaming](/docs/messaging/messaging-systems.md) — delivery, ordering, and durability guarantees behind retried writes.
* Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly, 2017) — deriving current state from retained records, and the trade-offs of ordering by timestamps versus logical versions.
