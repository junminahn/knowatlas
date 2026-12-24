# Book without double-booking: holds and overlap checks

A room can be sold only once for a given night, but two guests can ask for that room at the same moment. The hard question is not how to search existing bookings for a clash — it is how to make the answer "free" and the claim on the room survive two guests acting at once. This guide treats that claim as a database problem: define overlap exactly, make checking availability and claiming it one atomic step, hold the room briefly while a guest pays, and let a unique constraint — not hope about timing — be the last line of defense against selling the same night twice. A **transaction** is a sequence of reads and writes that a database applies as one atomic unit: either all of its changes commit, or none do. Atomicity alone does not stop two transactions from interleaving, though. Preventing a double-booking needs the check and the claim to be atomic *with respect to each other* — no competing claim may slip between them. Everything below is a way to buy that property.

*Audience: engineers designing booking, reservation, or inventory systems where one resource cannot serve two users at once. Assumes: basic client/server vocabulary; post-commit events use the [transactional outbox](/docs/messaging/messaging-systems.md#the-transactional-outbox-when-the-database-and-broker-disagree) in [Message queues and event streaming](/docs/messaging/messaging-systems.md), and retry discipline is developed in [Load balancing and traffic distribution](/docs/networking/load-balancing.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/reservations-and-holds).

Exercise scope

This guide is a design exercise. It uses a lodging reservation — one room booked for a range of nights — as its motivating case to teach general transaction patterns; it makes no claim about the undisclosed internals of any real product.

## The problem: "free" is a stale answer the moment another transaction commits[​](#the-problem-free-is-a-stale-answer-the-moment-another-transaction-commits "Direct link to The problem: \"free\" is a stale answer the moment another transaction commits")

Consider one room and an existing confirmed stay from March 10 to March 13. A new guest asks for March 12 to March 14. The room is free on March 13 and 14 but taken on the night of March 12, so the correct answer is no — and the overlap is easy to see in hindsight. Under concurrency the difficulty is different: two requests for overlapping stays arrive together, both search, both find nothing, and both proceed. The database happily stores two bookings unless the design makes the second claim impossible.

### Define overlap with half-open intervals[​](#define-overlap-with-half-open-intervals "Direct link to Define overlap with half-open intervals")

Model a stay as a **half-open interval** `[check-in, check-out)`: it includes the check-in night and every night before check-out, and it excludes the check-out night itself. The guest leaves on the check-out date, so that night belongs to whoever books next. Two stays overlap exactly when each starts before the other ends:

`existing_start < requested_end AND requested_start < existing_end`

| Existing stay     | Requested stay    | Overlaps? | Why                                              |
| ----------------- | ----------------- | --------- | ------------------------------------------------ |
| \[Mar 10, Mar 13) | \[Mar 13, Mar 15) | No        | Request starts the moment the existing stay ends |
| \[Mar 10, Mar 13) | \[Mar 12, Mar 14) | Yes       | Both stays include the night of Mar 12           |
| \[Mar 10, Mar 13) | \[Mar 8, Mar 10)  | No        | Request ends the moment the existing stay begins |
| \[Mar 10, Mar 13) | \[Mar 11, Mar 12) | Yes       | Request lies wholly inside the existing stay     |

Using a closed interval `[check-in, check-out]` instead would make back-to-back stays clash on the shared boundary date and reject legal bookings. For lodging, store check-in and check-out as property-local calendar nights, not as timestamps in whichever time zone a guest's device happens to report; for an hourly resource, apply the same half-open logic to start and end instants on one timeline. State the predicate once, implement it in one place, and reuse it in availability searches, hold creation, confirmation, and audits — a predicate that drifts between code paths is a double-booking waiting for a boundary case.

The booking question is interval overlap against confirmed bookings and live holds — touching endpoints do not count.

### Why check-then-insert races[​](#why-check-then-insert-races "Direct link to Why check-then-insert races")

The naive implementation checks availability, then inserts the booking as a separate step. Two concurrent requests interleave like this:

1. Transaction A checks the room for Mar 12–14 and reads "no overlap."
2. Before A commits, transaction B runs the same check and also reads "no overlap" — A's uncommitted booking is not visible to it.
3. A inserts its booking and commits; B inserts its booking and commits.
4. The room now holds two confirmed bookings for the night of Mar 12, and each transaction passed its check honestly.

Nothing malfunctioned: each transaction was atomic, each check was correct against the data it could see. The race is structural — the decision ("free") and the claim (the insert) were not atomic *together*. Section "Design rules" closes the gap by making one of three things true: a database constraint rejects the second claim, a lock serializes the check against competing claims, or a version check guarantees only one claimant's decision still matches the state it read.

## Design rules[​](#design-rules "Direct link to Design rules")

### Block the room with a short-lived hold, then confirm it[​](#block-the-room-with-a-short-lived-hold-then-confirm-it "Direct link to Block the room with a short-lived hold, then confirm it")

A **hold** is a temporary, pending reservation that blocks a room (or nights) for one guest while that guest finishes paying or entering details. It converts a long human wait — typing a card number, reconsidering dates — into a database state with an expiry, instead of an open transaction or a lock held across the wait.

Give every hold a server-side state lifecycle:

* **Pending (held).** Created together with its availability claim (below). Stores `expires_at`, set by the server at creation to the server time plus a product-chosen **time to live (TTL)** — the lifetime after which an unconfirmed hold stops blocking anything.
* **Confirmed (booked).** A confirm request moves the same hold from pending to confirmed before its expiry; the guest now owns the nights, and no TTL applies.
* **Expired or canceled (released).** Once server time passes `expires_at` without a committed confirmation, the hold releases its nights. A guest or system cancellation releases them the same way, earlier.

Only confirmed bookings and *unexpired* pending holds block availability. Treat expiry lazily on the read path — a pending hold whose `expires_at` has passed does not count, even if no cleanup has run yet — and run a background sweeper that marks expired holds and releases their allocations so storage stays tidy. If the sweeper is the only thing that ever releases a hold, a sweeper outage silently shrinks sellable inventory while every hold looks legitimately pending.

Hold creation is itself a booking decision and must be atomic with the overlap check: the transaction that tests the predicate must also insert the hold (or its night allocations) under one of the protections below. A flow that checks now and inserts after a payment step has a race window exactly the size of that step.

### Prefer per-night inventory: turn overlap into uniqueness[​](#prefer-per-night-inventory-turn-overlap-into-uniqueness "Direct link to Prefer per-night inventory: turn overlap into uniqueness")

When stays decompose into nights, replace the range question with a per-night claim. Pre-create — or create on first claim — one inventory row per bookable unit per night, keyed by `(property, night)` for a single-unit property, or by `(property, night, slot)` when a property has several identical units. A stay from Mar 10 to Mar 13 claims the rows for Mar 10, 11, and 12, and a unique constraint on the key guarantees that only one claimant can ever hold a given row.

That is the powerful move: the overlap predicate is a range condition that concurrent transactions can each evaluate against stale data, but uniqueness is enforced by the database on every insert, under every isolation level, with no timing window. The second guest's claim on Mar 12 fails at the constraint instead of succeeding on a stale "free" reading. Claim all nights of a stay in one transaction so the claim is all-or-nothing — a stay that secures Mar 10 and 11 but fails on Mar 12 must roll back Mar 10 and 11, not leave fragments blocking other guests.

Two consequences follow. First, the availability read becomes a convenience ("which nights lack a claim?"), not the correctness mechanism; correctness lives in the constraint. Second, slots matter: if a property sleeps four identical units, one row per night cannot represent capacity four. Model four slot rows per night, or an allocation keyed by unit, so that "four units" is four separately claimable rows rather than a counter decremented by racing transactions.

### When ranges do not decompose, serialize the check-and-claim[​](#when-ranges-do-not-decompose-serialize-the-check-and-claim "Direct link to When ranges do not decompose, serialize the check-and-claim")

Hourly resources with arbitrary start and end times, or bookings defined by a duration rather than calendar nights, may not decompose into fixed rows. Then claim the range in a single transaction that re-evaluates the overlap predicate *and* inserts the hold under a protection that serializes competing claims on the same resource: a database unique constraint if one fits, a locked guard row, a verified serializable transaction, or a version-guarded update of a guard row (all defined below). Keep that transaction short and free of external calls: acquire the hold first, call the payment provider outside the transaction, and confirm in a second short transaction.

### Know what each isolation level does — and does not — promise[​](#know-what-each-isolation-level-does--and-does-not--promise "Direct link to Know what each isolation level does — and does not — promise")

**Transaction isolation** is the degree to which a running transaction is shielded from concurrent, uncommitted or newly committed changes by others. Isolation levels are properties of the transaction, defined here as concepts; the precise guarantee behind each name varies by database, so verify behavior rather than trusting the label.

| Isolation level | One-clause definition                                                 | Prevents                             | Still allows                                                |
| --------------- | --------------------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------- |
| Read committed  | Each statement sees a snapshot of data committed before it started    | Dirty reads                          | Non-repeatable reads, phantoms, and the double-booking race |
| Repeatable read | The transaction reads from one consistent snapshot taken at its start | Dirty and non-repeatable reads       | Phantoms and write skew in the standard model               |
| Serializable    | The outcome matches some serial (one-at-a-time) execution order       | All of the above, including phantoms | Nothing logically — but aborts and retries still occur      |

A **dirty read** is reading another transaction's uncommitted changes. A **non-repeatable read** is the same row changing between two reads inside one transaction. A **phantom** is a set of rows matching a predicate changing between reads — exactly the double-booking shape, where each transaction's predicate ("no overlapping booking exists") is true when read and false after the other commits. **Write skew** is the sibling anomaly: two transactions read the same state, then write disjoint rows that jointly violate an invariant neither write breaks alone.

The practical reading for reservations: read committed does not stop the check-then-insert race at all, and repeatable read stops it only in engines whose implementation also guards phantoms. Serializable isolation stops it by construction, at the price of aborting transactions whose serial order cannot be honored — the loser retries the whole transaction with a fresh check. Reach for an isolation level deliberately, record which level booking transactions use, and prove the phantom behavior with a concurrent test against the actual database and version; the level name in a configuration file is not evidence.

### Add optimistic or pessimistic locking on the row everyone contends for[​](#add-optimistic-or-pessimistic-locking-on-the-row-everyone-contends-for "Direct link to Add optimistic or pessimistic locking on the row everyone contends for")

Isolation governs what a transaction may *see*; locking governs who may *change* a row while a decision is in flight. Both flavors protect the same check-and-claim, with opposite costs.

**Optimistic locking** assumes conflicts are rare: read without locking, then make the update conditional on nothing having changed since the read. Each contended row carries a **version column** that increments on every successful update. The confirming write uses **compare-and-swap (CAS)** — *compare* the stored version against the version the transaction read, and *swap* in the new value only if they still match, as one atomic operation:

```
UPDATE guard

SET version = version + 1

WHERE property_id = :property AND version = :expected;
```

If the update touches zero rows, another transaction changed the row first and the loser retries the *whole* decision — re-read, re-run the overlap check, then claim again or report sold out. A blind retry of the insert alone re-creates the original race. The version must sit on a row that every claimant contends for: a per-property or per-unit guard row for range bookings, a per-night inventory row for night claims, the hold row itself for confirm transitions. A version column on some existing booking does not stop a phantom insert of a brand-new overlapping booking, because no existing row changes when the phantom lands.

**Pessimistic locking** takes the opposite bet: lock the guard or inventory rows *before* checking availability, and hold the lock until commit, so competing claims wait (or time out) instead of racing. A short lock on the right row makes the range check straightforward even under heavy contention. The tradeoff is blocking: every contender queues behind the lock, lock-wait time grows with transaction length and scope, and careless lock ordering invites deadlocks. Acquire only the rows the claim needs, always in a consistent order, keep the transaction to the check-and-insert, and never hold a database lock across a payment call or a human's think time — that wait is what the hold's TTL state exists to absorb. Choose optimistic locking when contention is low and retries are cheap; choose short pessimistic locking when a hot resource makes most optimistic attempts fail; choose the per-night unique constraint, when it fits, over both.

### Make hold and confirm retries safe with idempotency keys[​](#make-hold-and-confirm-retries-safe-with-idempotency-keys "Direct link to Make hold and confirm retries safe with idempotency keys")

Networks time out after the server commits but before the response arrives, so clients retry — and a retried hold request must not create a second hold, nor a retried confirm a second booking. An **idempotency key** is a client-generated unique identifier for one intended operation: the client sends the same key on every retry of that operation, and the server stores the key, scoped to the actor and operation, together with the outcome (the hold or booking it created) in the same transaction. A retry carrying a known key returns the stored outcome instead of executing again, which makes the request **idempotent** — applying it any number of times has the same effect as applying it once. Reusing one key with a *different* payload (different room or dates) is a client bug: reject it rather than reinterpret it. Give hold and confirm separate keys or separate scopes, retain keys at least until the hold can no longer be confirmed and the safely-retryable booking is settled, and treat the downstream payment call with the same discipline — for the delivery and duplicate guarantees behind these rules, see [Delivery, ordering, and durability guarantees](/docs/messaging/messaging-systems.md#delivery-ordering-and-durability-guarantees).

### Let the server clock decide expiry races[​](#let-the-server-clock-decide-expiry-races "Direct link to Let the server clock decide expiry races")

A confirmation can arrive at almost exactly `expires_at`, racing its own expiry. Decide that race with one rule: the server clock — ideally the database's own time, used both to stamp `expires_at` and to test it — is the only authority. Confirmation is a conditional transition that succeeds only while the stored state is still pending *and* server time is before `expires_at`; the comparison and the state change commit atomically, so exactly one side wins. If confirmation commits first, the booking stands; if expiry wins, the confirm is rejected and the guest re-checks availability like any new request. The countdown a guest sees is advisory — latency and clock differences make it approximate — and can never extend a hold.

If the business wants a grace period, define it as part of the rule before launch: for example, confirmation is accepted until `expires_at + grace` only while the nights remain unclaimed. Grace never resurrects a hold whose nights another guest has since claimed — honoring it then would double-book or displace a confirmed guest. An unwritten grace period implemented as "be lenient near the boundary" is how servers disagree about the same hold.

### Announce the outcome through the outbox, after commit[​](#announce-the-outcome-through-the-outbox-after-commit "Direct link to Announce the outcome through the outbox, after commit")

Downstream systems — email, calendars, search indexes, property operations — need to learn that a hold was confirmed, expired, or released. Writing the booking row and publishing an event are two writes with no shared transaction, so publish neither before commit (a rollback would announce a phantom booking) nor as a separate step after (a crash would lose the announcement). Instead, write the event as a row in an outbox table in the *same transaction* as the state change, and let a relay publish it after commit; the relay pattern, and deduplication of its occasional duplicate publishes, are covered in [The transactional outbox: when the database and broker disagree](/docs/messaging/messaging-systems.md#the-transactional-outbox-when-the-database-and-broker-disagree). A lagging notification never undoes a committed booking — it is a copy catching up, not a party to the decision.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Oversell from an isolation misunderstanding.** The team sets repeatable read (or any label) and assumes phantoms are impossible, checks availability outside the claiming transaction, or puts a version column on a row competitors never touch. Two transactions both read "free" and both book. Counter it with a constraint, a serializable transaction verified by a concurrent test, or a guard-row lock or CAS — and treat any unexplained overlap in confirmed bookings as a serious data bug, not a rounding error.
* **Hold hoarding.** Users or bots create holds they never intend to pay for, locking up peak nights while legitimate guests see "unavailable." A hold is free inventory denial, so price it in friction: cap active unexpired holds per account, shorten TTL when demand is high, release holds immediately on payment failure or abandonment, and monitor holds-per-night and hold-to-confirm conversion so abuse is visible. Rate-limit hold creation at intake; no locking scheme fixes an intake problem.
* **Clock skew on expiry.** Application servers, the database, and guest devices disagree about "now," so a hold expires early on one path and late on another, and the guest's countdown contradicts the server's rejection. Stamp `expires_at` and test it with one server-side time source (the database clock is the natural choice), keep server clocks synchronized (for example with Network Time Protocol (NTP)), and never accept a client-supplied timestamp as evidence that a hold is alive.
* **Retry storms.** A slow or failing booking path makes many clients retry hold and confirm at once, hammering the guard row and the lock queue until the retries themselves cause the contention — optimistic losers livelock, pessimistic waiters pile up behind them. Idempotency keys make retries *safe*, not cheap: bound retries with backoff and jitter, honor retry-after responses, and return the stored outcome for a known key without re-running the claim. See [Bound retries and overload](/docs/networking/load-balancing.md#bound-retries-and-overload).
* **Long transactions blocking everyone.** A transaction that stays open across a payment-provider call, a network hop, or a human's think time holds locks and a connection for its whole lifetime; contenders queue, pools exhaust, and deadlocks follow. The hold state exists precisely so the database transaction does not have to: claim in a short transaction, release it, wait in the pending state, confirm in another short transaction.
* **Partial multi-night claims.** A loop that claims nights one commit at a time fails on the third night and leaves the first two claimed — inventory no guest can use, since no one can book a stay that overlaps the fragments. Claim every night of a stay in one transaction, or roll all of them back.
* **Expired holds that still block.** If availability counts every pending hold regardless of `expires_at`, a delayed or failed sweeper makes expired holds indistinguishable from live ones and shrinks sellable inventory invisibly. Evaluate expiry lazily in the blocking predicate, and alert on sweeper lag and on the count of expired-but-still-pending holds.
* **Announcements that disagree with the booking.** Publishing before commit announces rolled-back bookings; publishing after, separately, loses announcements on crash. Either way downstream systems act on bookings that do not exist or miss ones that do. The outbox row written with the state change removes the gap; consumers still deduplicate by event identifier.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Decompose into nights and claim them under a unique constraint** when the resource is bookable in fixed units (nights, seats, slots). This is the strongest option because the database enforces it on every claim, independent of isolation levels and application timing.
2. **Serialize check-and-claim per resource** when ranges are arbitrary. Use a short pessimistic lock on a per-resource guard row under high contention, or a serializable transaction where the engine's phantom protection is verified — in both cases the lock or isolation spans only the check-and-insert.
3. **Use optimistic locking with CAS on a guard row** when contention is low and conflicts are rare enough that an occasional loser retry is cheaper than making every guest wait on a lock. The loser always re-runs the full check before retrying.
4. **Never rely on an isolation level's name alone** as the overlap defense. Read committed allows the race outright; repeatable read allows it in engines without phantom protection. If you cannot decompose or lock, that is an argument for serializable isolation plus a concurrency test — not for trusting a label.
5. **Layer the hold on top of whichever claim won.** Human and payment time always lives in the pending hold with its server-side TTL, never in an open transaction or a held lock — and confirm and expiry are conditional transitions on that same hold.
6. **Reverse when the contention pattern changes.** A property that outgrows optimistic retries moves to guard-row locking or per-night rows; a per-night model that no longer fits the resource (variable-length stays that resist slotting) falls back to a guarded range claim. Rehearse the move with the same concurrency tests either way.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Implement the half-open overlap predicate `[check-in, check-out)` in one shared place, and test back-to-back stays at both boundaries.
* Store booking boundaries as property-local nights (or one consistent timeline for hourly resources); never derive nights from a guest device's clock or time zone.
* Make hold creation atomic with its overlap or uniqueness check — the claim and the decision commit together, all nights or none.
* Prefer per-night rows under a unique constraint on `(property, night[, slot])`; model capacity as slot rows, not a racing counter.
* Record the isolation level booking transactions use, and prove phantom behavior with a concurrent double-booking test against the real database and version.
* Put the CAS version on the guard, inventory, or hold row every claimant actually contends for, and make losers re-run the full check before retrying.
* Keep database transactions short: lock only the needed rows, in a consistent order, and hold no lock across payment calls, network hops, or user think time.
* Require idempotency keys on hold and confirm, scoped by actor and operation, stored with their outcome in the same transaction; reject a key reused with a different payload.
* Stamp and test `expires_at` with one server-side clock; make confirmation a conditional transition on pending-and-unexpired, write down any grace rule before launch, evaluate expiry lazily in the availability predicate, and alert on sweeper lag and expired-but-pending counts.
* Cap active holds per account, release holds on payment failure, and monitor hold volume, conversion, and hoarding indicators per night.
* Write post-commit events to the outbox in the same transaction as the booking change; deduplicate downstream by event identifier.
* Bound client retries with backoff and jitter, and honor retry-after signals instead of letting retries become the contention source.
* Audit for overlapping confirmed bookings on a schedule — the correct count is zero — and dashboard duplicate-claim rejections, lock waits, isolation aborts, CAS losses, and confirm-after-expiry rejections with owners.
* Test the unhappy paths concurrently: two guests racing one room, a confirmation lost in transit and retried with the same key, a hold expiring as its confirmation arrives, and a multi-night claim failing on its last night.

## Next[​](#next "Direct link to Next")

* Continue to [Autocomplete](/docs/system-design/autocomplete.md) for the next system-design exercise: serving suggestions under tight latency and load budgets.

## References[​](#references "Direct link to References")

* [Message queues and event streaming](/docs/messaging/messaging-systems.md) — the transactional outbox and delivery, ordering, and durability guarantees behind post-commit events and safe retries.
* [Load balancing and traffic distribution](/docs/networking/load-balancing.md) — bounded retries and overload behavior for retried hold and confirm requests.
* Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly Media, 2017) — transaction isolation anomalies, atomicity versus isolation, and derived views of committed state.
* Jim Gray and Andreas Reuter, *Transaction Processing: Concepts and Techniques* (Morgan Kaufmann, 1993) — locking, isolation levels, and concurrency control fundamentals.
