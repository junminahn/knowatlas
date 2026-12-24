# Distributed counters without a hot partition

A like count looks trivial — store one integer on the post and add one when a reader likes it — until a single post attracts writes faster than that one row can absorb them. Reads of the count stay cheap because many readers can share the same value, but writes collide: every like tries to rewrite the same row. This guide replaces the single counter with many partial counters whose writes spread out, and treats the like itself as a durable fact from which any counter can be rebuilt.

*Audience: engineers designing a counter that must absorb bursts on individual objects, such as likes on a social post. Assumes: basic client/server vocabulary; delivery guarantees are developed in [Message queues and event streaming](/docs/messaging/messaging-systems.md), and retry discipline in [Load balancing and traffic distribution](/docs/networking/load-balancing.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/distributed-counters).

Exercise scope

This guide is a design exercise. It uses the like count on a social post as its motivating case to teach a general counter pattern; it makes no claim about the undisclosed internals of any real product.

## The problem: one counter row is a serialization point[​](#the-problem-one-counter-row-is-a-serialization-point "Direct link to The problem: one counter row is a serialization point")

Start with the obvious design: one row per post, with a `like_count` column. A like increments that column by one; an unlike decrements it by one. For a post that receives a like every few seconds, nothing is wrong — the design is exact, current, and easy to reason about.

The design fails on exactly the posts that matter most. A **hot partition** is a single row, shard, or database partition that receives a disproportionate share of writes, so it becomes the bottleneck even while the rest of the system sits idle. A viral post concentrates every like onto one partition: each write must read and rewrite the same row, concurrent writes queue behind one another, and the database serializes them through locks or the equivalent serialization point inside the storage engine. Adding more servers does not help, because the contention is on the data, not on the request path — every server still targets the same row. Reads are not the problem: a cached or replicated count can serve millions of reads. Writes collide, and only writes.

| Question                          | One counter row per post           | Sharded counters (below)                 |
| --------------------------------- | ---------------------------------- | ---------------------------------------- |
| Where does a like write land?     | The post's single row              | One of the post's shard rows             |
| What serializes concurrent likes? | That row and its partition         | Only likes landing on the same shard     |
| Cost of reading the total         | Read one value                     | Read one cached total, or sum the shards |
| Can counters be rebuilt?          | Only if like events were also kept | Yes, by replaying retained events        |
| Failure shape                     | The hottest post stalls first      | The hottest shard stalls first           |

## Make likes events and counters a derived projection[​](#make-likes-events-and-counters-a-derived-projection "Direct link to Make likes events and counters a derived projection")

Separate the fact from the number. Record each like and unlike as an **event** — an append-only record that a specific user liked or unliked a specific post — and treat every counter as a **projection**: data derived from those events for fast reading, which you can discard and rebuild. The event log is the source of truth; the counter is a convenience.

The pair of (post, user) admits at most one active like. Enforce that uniqueness as a state rule: a like event counts only when it moves the pair from not-liked to liked, and an unlike counts only when it moves the pair from liked to not-liked. That rule makes the effect **idempotent** — applying the same event more than once produces the same state and the same count as applying it once — so a repeated delivery or a retried request cannot inflate the count. For the delivery and durability guarantees behind that claim, see [Delivery, ordering, and durability guarantees](/docs/messaging/messaging-systems.md#delivery-ordering-and-durability-guarantees); for the retry discipline the rule assumes, see [Bound retries and overload](/docs/networking/load-balancing.md#bound-retries-and-overload).

Choosing events as the source of truth, with counter rows as the derived projection, buys three properties a counter row alone cannot offer:

* **Deduplication.** Because each event records who acted on which post, a retried like is recognizable as the same fact rather than a new one.
* **Rebuilding.** Discard the counters and replay the events to recreate them — after a bug, a bad migration, or a lost shard.
* **Audit and repair.** When a stored total disagrees with the events, the events decide which side is wrong.

An append-only event log also changes what a write costs conceptually: recording a fact never rewrites earlier facts, whereas updating a counter row in place erases the history that produced the current value. That history is what makes deduplication, replay, and reconciliation possible later. The log is not free — it grows with every action and needs a retention policy — so pair it with the compact projection from the start rather than bolting it on after the first incident.

A counter row alone is still compact and immediately current, which is why the single-row design remains the right starting point at small scale (see [Choose in this order](#choose-in-this-order)). Keep it only while its simplicity outweighs the contention it creates. When you do append an event and update a counter, acknowledge the like only once the event is durable; the shard update is a derived projection applied from the log afterward, so an event with no count yet is lag to be caught up and reconciled — not a second write that must agree atomically with the first. Where the event itself is published to a broker, the database-and-broker agreement is the [transactional outbox](/docs/messaging/messaging-systems.md#the-transactional-outbox-when-the-database-and-broker-disagree) problem, solved there rather than by counting in lockstep.

## Design rules[​](#design-rules "Direct link to Design rules")

### Give every post N shard rows and update exactly one per action[​](#give-every-post-n-shard-rows-and-update-exactly-one-per-action "Direct link to Give every post N shard rows and update exactly one per action")

A **shard** here is one partial counter row. Give each post N shard rows instead of one total row, and update exactly one shard per accepted like or unlike. Choose the shard by hashing the user identifier, so the same user's like and later unlike land on the same shard and cancel there. A request-local rotation across shards also spreads writes, provided no shared row chooses the shard — a shared "next shard" counter stored on the post goes hot in exactly the way the post row did. The post's total is the sum of its shards.

Spread the writes so no one row is the hotspot; pay for reads with a cached sum.

Sharding trades three costs against each other:

* **More shards, less contention.** Each write still serializes against other writes to the same shard, but N shards let roughly N times as many likes proceed in parallel.
* **More shards, pricier reads.** Summing N shards on every read costs O(N) work (work that grows linearly with the shard count); a post with many shards makes every page view sum that many rows.
* **More shards, more surface for skew.** If the hash maps many active users onto one shard, that shard becomes a hot partition inside the post — monitor the hottest shard, not only the post total.

Pick N as a property of the post's expected peak write rate, and treat changing it as a migration, not a configuration tweak. Changing N remaps the hash, so every user's shard changes at once; rebuild the shards from the retained events under the new mapping, verify the totals by reconciliation, and only then switch writes over. Dynamic splitting (below) exists for the posts whose peak arrives before such a migration can run.

### Aggregate in layers and serve a cached total[​](#aggregate-in-layers-and-serve-a-cached-total "Direct link to Aggregate in layers and serve a cached total")

Do not sum shards on the read path. Aggregate in layers: workers periodically sum groups of shards into subtotals, sum subtotals into the post total, and publish that total where readers can fetch one value. The read path serves the cached total; the exact sum is a background job behind it.

That split makes displayed counts **eventually consistent**: the displayed value may lag the true sum for a time, then converges as aggregation catches up, provided every accepted event is eventually applied. For a like count on a screen, a total that is a few seconds stale is invisible. For a count that settles money, grants a prize at a threshold, or supports a legal claim, eventual consistency is not acceptable — those counts need an exact, auditable path (usually the event log reconciled to completion) before anyone acts on the number. Decide which kind of count you are building before you choose the design, not after.

Run the layers so staleness stays visible and repairable:

* **Publish aggregation progress with the total.** Record up to which event each shard and subtotal has been applied, so operators can state how stale a displayed count is instead of guessing.
* **Refresh the cached total on a cadence and on demand.** A scheduled aggregation bounds the lag; an on-demand exact sum serves the rare reader — an auditor, a support dispute — who needs the current value.
* **Recompute a subtotal from its shards rather than incrementing it.** Recomputation is idempotent by construction: running the aggregation twice yields the same subtotal, whereas incrementing a stored subtotal double-counts on every rerun.

### Spread hot posts further, and split shards that outgrow their share[​](#spread-hot-posts-further-and-split-shards-that-outgrow-their-share "Direct link to Spread hot posts further, and split shards that outgrow their share")

Sharding by user hash already spreads a hot post's writes across its N shards. Two refinements keep that spread honest:

* **Never assign shards sequentially from shared state.** Cycling a shared counter recreates one hot row, and assigning early likers to early shards concentrates a post's first burst — the moment it goes viral — onto shard zero.
* **Monitor per-shard write rates.** A post can have a healthy total while one shard absorbs most writes, for example when the likers are a coordinated group whose identifiers hash unevenly.
* **Split a hot shard when it outgrows its peers.** Conceptually, divide one shard row into two: move the users selected by one more bit of their hash to the new shard, and rebuild both partial counts from the retained events so the split stays exact. Treat splitting as a rare, rehearsed operation, not a per-request path.

### Keep the events, so counters can be rebuilt and reconciled[​](#keep-the-events-so-counters-can-be-rebuilt-and-reconciled "Direct link to Keep the events, so counters can be rebuilt and reconciled")

Retain the like and unlike events in a retained log (see [Retained logs: offsets, replay, partitions](/docs/messaging/messaging-systems.md#retained-logs-offsets-replay-partitions)). Replay rebuilds the counters from nothing: walk the events, apply each state-valid transition to its user's shard, and republish the totals. Rehearse that rebuild before you need it — an untested rebuild is a hope, not a recovery path.

Run a **reconciliation** job on a schedule: recompute each post's count from the events and compare it with the sum of its shards. When they disagree, the events win, because they are the source of truth; repair the projection from them, then investigate the cause — a duplicate applied twice, a lost increment, a bad split — instead of silently adjusting the number and moving on. Size event retention from your recovery needs: retain events long enough to rebuild after the worst incident you must survive, and keep a compact snapshot per post if full replay grows slower than your recovery target allows.

Make the rebuild a safe, repeatable procedure:

* **Replay into new shard rows, never over the live ones.** Build the replacement projection beside the current one so a failed replay leaves readers on the last known-good counters.
* **Compare before you swap.** Reconcile the replayed totals against the retained events and against the live projection, and investigate any disagreement before the new rows serve traffic.
* **Swap the read path atomically per post.** Point readers at the rebuilt shards only when the replay is complete and verified for that post.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Double-counting on retry.** A client retries a like whose first attempt actually landed, and a naive counter increments twice. Deduplicate repeated delivery of the same action by (post, user, action) together with the event's identity and the state rule above, so a retried like is absorbed while a later, genuine unlike-then-like sequence still counts.
* **Unlike arriving before its like.** Retries and parallel processing can deliver an unlike before the like it cancels. Apply events against the (post, user) state in an order that respects that user's sequence — partition or order by user — and treat an unlike for a not-liked pair as a no-op in the projection, never as a decrement below the true state.
* **Lost increments when a shard is unavailable.** If a shard write fails after you acknowledged the like, the count loses one. Do not acknowledge a like as counted until its event is durable and its shard update is queued or applied; defer or retry the write rather than incrementing a different shard and hoping to reconcile later.
* **Counter drift.** Stored shards gradually disagree with the events through any of the failures above. Drift is silent — users rarely report a count that is off by a little — so detection is your job: reconcile on a schedule, alert on disagreement beyond a small tolerance, and repair from the events.
* **A hot shard inside a multiplied counter.** Hash skew, a bot fleet, or a sequential assignment bug can still concentrate writes on one shard. Alert on the hottest shard's write rate per post, not only on post totals.
* **Abuse inflating the count.** Bots create accounts and like at machine speed. Require an authenticated account for a like and enforce rate limits and authorization checks before accepting the event; counting cannot fix an intake problem.
* **An aggregation layer that increments instead of recomputing.** A worker that adds shard deltas into a stored subtotal double-counts when it reruns after a crash. Recompute each subtotal from its shards, or record which shard versions the subtotal already includes.
* **A stale total treated as exact.** Product code that unlocks a reward, ranks a contest, or bills an advertiser from the cached display total acts on a number that may lag or drift. Gate consequential decisions on a reconciled count, and keep the approximate total for display only.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Start with one exact counter row per post** when write volume per post is low and readers need a current value. It is the simplest design that is correct, and most posts in most systems never outgrow it.
2. **Shard the counter when a single post's write rate saturates its row.** Keep events as the source of truth, update one shard per action, and aggregate shards into a cached total for readers.
3. **Move to event-aggregated approximate counts when bursts and read volume dominate** and a lagging display total is acceptable. Batch events, publish subtotals periodically, and reconcile in the background; you are trading exactness and immediacy for write throughput.
4. **Let the decision the count drives override the volume.** If the count settles billing, grants a threshold reward, or must stand as evidence, stay on an exact path — a single serialized counter, or events reconciled to completion before the decision — however hot the post becomes.
5. **Reverse when the requirement changes, not from habit.** If exactness becomes mandatory, or traffic falls and shard operations cost more than the contention they removed, collapse back toward fewer shards or one row: replay the events into the simpler shape, verify it by reconciliation, then switch the read path.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record, per count: what the source of truth is, how long events are retained, whether the displayed value may lag, and which decisions are forbidden from using it.
* Enforce one active like per (post, user) as a state transition, so repeated events are idempotent by construction.
* Give every event a unique identifier, and deduplicate by (post, user, action) plus that identifier before any counter moves.
* Choose shards by a stable hash of the user identifier, so a user's like and unlike cancel on the same shard.
* Never choose the next shard from shared mutable state stored on the post row.
* Aggregate shards into subtotals and a cached total off the read path; serve reads from the cached total.
* Alert on the hottest shard's write rate, on aggregation lag, and on reconciliation disagreement — not only on post totals.
* Reconcile shards against events on a schedule, repair the projection from the events, and alert on drift beyond your tolerance.
* Test the unhappy paths: a retried like, an unlike delivered before its like, a shard outage mid-burst, and a full rebuild by replay.
* Rehearse splitting a hot shard and rebuilding all counters from retained events; measure how long each takes.
* Require authentication and enforce rate limits and authorization before accepting a like event.
* Keep consequential decisions — billing, thresholds, evidence — on a reconciled exact count, never on the display total.
* Label approximate counts as approximate wherever another team or a public interface consumes them, so no consumer mistakes the display total for an exact one.
* Dashboard shard count, hottest-shard write rate, aggregation lag, and drift per post, with owners for each alert.

## Next[​](#next "Direct link to Next")

* Continue to [Book without double-booking](/docs/system-design/reservations-and-holds.md) for the next system-design exercise: making check-and-claim atomic under concurrency.
* Revisit [Message queues and event streaming](/docs/messaging/messaging-systems.md) for the retained logs, replay, and delivery guarantees this design builds on.

## References[​](#references "Direct link to References")

* [Message queues and event streaming](/docs/messaging/messaging-systems.md) — broker-backed events, retained logs, and replay.
* [Load balancing and traffic distribution](/docs/networking/load-balancing.md) — bounded retries and overload behavior for retried writes.
* Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly, 2017) — partitioning, replication, and deriving views from event logs.
