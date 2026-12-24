# Live location without flooding every viewer

A live map answers a deceptively simple question: where is each moving subject now? The direct implementation asks every driver to report a position every second, stores each report as a new row, and sends every report to every viewer. That design fails from both ends. Ingestion absorbs a write for every subject every second even when nothing changed, and fan-out multiplies those writes by the number of viewers. This guide instead keeps one current position per subject, sends updates only when movement is worth reporting, indexes subjects by the area they occupy, and gives each viewer only the subjects or areas on screen.

*Audience: engineers designing a live map for moving drivers, fleets, couriers, or field workers. Assumes: subscription and reconnect handling from [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md), and the ephemeral publish-subscribe model in [Message queues and event streaming](/docs/messaging/messaging-systems.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/live-location).

Exercise scope

This guide is a design exercise. It uses the live driver-location case to teach a general location-update pattern; it makes no claim about the undisclosed internals of any real product.

## The problem: every report is a write, and every viewer multiplies it[​](#the-problem-every-report-is-a-write-and-every-viewer-multiplies-it "Direct link to The problem: every report is a write, and every viewer multiplies it")

Start with the obvious design: a driver application sends its Global Positioning System (GPS) position every second, the server appends each report to a locations table, and the server pushes every report to every open map. For a handful of drivers and viewers, nothing is wrong — positions are current, the code is simple, and nobody waits.

The design fails at exactly the scale a live map is built for. A **subject** here is the moving entity being located, such as one driver, and a **viewer** is a person or screen watching a map. Subjects are many and keep moving whether or not anyone is watching: ingestion is write-heavy and must absorb a continuous stream of location reports that mostly overwrite the answer to the same question — where is this subject now? Viewers are also many, but each viewer cares about a small slice: one driver, one street, or one map viewport. Sending the global stream to every viewer spends bandwidth and backend connections copying reports almost nobody will see.

| Question                                 | Report every second, send to everyone       | Latest-state design (below)                    |
| ---------------------------------------- | ------------------------------------------- | ---------------------------------------------- |
| Where does a position report land?       | A new row in an ever-growing table          | One overwritten record per subject             |
| When does a subject send?                | On a fixed clock, moving or not             | When its movement matters                      |
| Who receives an update?                  | Every viewer                                | Viewers subscribed to that subject or its cell |
| What does a viewer show between reports? | The last report, frozen until the next one  | An explicitly estimated position               |
| What happens to a subject that vanishes? | Its last row sits in the table indefinitely | Its record expires after a short time-to-live  |

The model that replaces it has three separate concerns: keep the latest position cheap to overwrite and expire, decide which movements are worth a network write, and deliver each update only to viewers subscribed to that subject or to the area it is in.

## Design rules[​](#design-rules "Direct link to Design rules")

### Keep one latest-location record per subject, overwritten, with a short TTL[​](#keep-one-latest-location-record-per-subject-overwritten-with-a-short-ttl "Direct link to Keep one latest-location record per subject, overwritten, with a short TTL")

Store **latest-location state**: exactly one record per subject holding its most recent position, and overwrite that record on each accepted update. The record carries the position, the time it was measured, a per-subject sequence number, and optionally speed, heading (the direction of travel), and accuracy. Overwriting is the point — the previous position has no value for answering "where is this subject now?", so keeping it in the hot path only grows storage and slows reads.

Give the record a short **time-to-live (TTL)**: a duration after which the server treats the record as expired unless a newer update refreshes it. A live map TTL is measured in seconds or a few minutes, set from how stale a position may become before it must stop being presented as live. Expiry is not cleanup of old data; it is the mechanism that distinguishes "here, just now" from "last seen at some point".

### Keep retained trajectory history in a different system, with different retention[​](#keep-retained-trajectory-history-in-a-different-system-with-different-retention "Direct link to Keep retained trajectory history in a different system, with different retention")

A **trajectory** is the sequence of past positions a subject passed through. Some uses genuinely need it: billing for a trip, settling a delivery dispute, or meeting a regulatory or analytics requirement. That history is an append-only record with its own retention period — possibly months or years — owned by a different system from the live map, fed by sampling or copying the update stream rather than by making the live record append-only.

Do not let the need for history distort the live design. The latest-location record must stay overwritable and expirable, and the live read path must never query the trajectory history to answer where a subject is now. Size the history by its own question — how long must trips be reconstructable, and at what sampling density? — and delete it when that period ends. If no billing, dispute, regulatory, or analytics need exists, retain no trajectory at all.

### Make ingestion write-heavy and ephemeral, and reads subscriptions[​](#make-ingestion-write-heavy-and-ephemeral-and-reads-subscriptions "Direct link to Make ingestion write-heavy and ephemeral, and reads subscriptions")

Ingestion is a write-heavy, ephemeral path: subjects write constantly, most writes are superseded within seconds, and the value of an individual write decays almost immediately. Reads are the opposite shape — a viewer does not poll for reports; it **subscribes**, receives a snapshot of the latest state for what it subscribed to, and then receives updates as they land. Design the two paths separately and optimize each for its own shape: ingestion for cheap overwrites, reads for cheap subscription and delivery.

That split also sets the loss policy. For latest-location state, a discarded intermediate update is acceptable: if a subject moved twice between two deliveries, the newer position replaces the older one and nothing is lost that the map needed. Do not queue, retry, or replay every tick to protect a value the next tick overwrites — see [Publish-subscribe: fan-out without shared progress](/docs/messaging/messaging-systems.md#publish-subscribe-fan-out-without-shared-progress) for the ephemeral model behind this, and [Scale fan-out beyond one instance](/docs/networking/realtime-sync.md#scale-fan-out-beyond-one-instance) for what holding many subscriptions costs a backend.

### Send updates adaptively, not on a fixed clock[​](#send-updates-adaptively-not-on-a-fixed-clock "Direct link to Send updates adaptively, not on a fixed clock")

A fixed reporting interval is simple and predictable, and it is also wasteful in both directions: a parked driver sends an identical position every interval, while a driver turning a corner at speed sends too rarely to describe the turn. Replace the fixed clock with **adaptive update frequency**: send when the movement is worth reporting, triggered by distance moved since the last report, a material change in heading, or a material change in speed, such as starting or stopping.

* **Distance-triggered.** Report after the subject has moved a set distance from the last reported position, so slow movement produces rare reports and fast movement produces frequent ones.
* **Heading-triggered.** Report when the direction of travel changes by more than a set angle, because a turn changes where the subject will be even at unchanged speed.
* **Speed-triggered.** Report when speed changes materially, including the transitions to stopped and to moving again, because those transitions change the prediction every viewer is making.

Stationary subjects go quiet under all three triggers — that silence is the saving. Each avoided report avoids a radio wake-up and a network write on the subject, which is battery and bandwidth cost paid by the device for no new information. Keep one exception: a rare heartbeat that proves the subject is alive without claiming it moved, so viewers can tell "parked and fine" from "gone silent". The heartbeat refreshes liveness — the stored record's TTL — without changing the stored position: it proves the subject is present, not that it moved. Tune the trigger thresholds per subject type; a threshold right for a highway truck wastes battery on a walking courier and makes a turning city driver look jumpy.

### Partition space into cells and index subjects by cell[​](#partition-space-into-cells-and-index-subjects-by-cell "Direct link to Partition space into cells and index subjects by cell")

A live map rarely needs every subject; each viewer needs the subjects in or near the area on screen. **Geospatial indexing** answers that query by partitioning space into cells — grid cells, or a geohash, which encodes a position as a short string where a shared prefix of a geohash means the positions are nearby — and recording each subject under its current cell. The useful property is only this prefix behavior: cells can be named, grouped, and subscribed to by area.

A query then becomes "the subjects in these cells", not "all subjects, filtered". The cell size follows the viewer: the map **zoom level** changes the relevant cell size, with large cells serving a zoomed-out view and small cells serving a zoomed-in one. Because a subject near a border belongs to neighboring areas too, include the cells adjacent to the queried area, or a subject just across a cell boundary vanishes from a view it is visibly inside. Cells are also the subscription unit in the next rule.

### Let the viewer interpolate, and never present an estimate as a measurement[​](#let-the-viewer-interpolate-and-never-present-an-estimate-as-a-measurement "Direct link to Let the viewer interpolate, and never present an estimate as a measurement")

Sparse, adaptive updates make positions step from report to report. The viewer hides the steps with **interpolation**: rendering a subject between reports by **dead reckoning**, which extrapolates the last measured position forward using its velocity and heading over the elapsed time. When the next real update arrives, the viewer snaps the rendered position to the measured one. The subject glides smoothly instead of teleporting, at the cost of showing a computed estimate that may drift from reality.

That cost is acceptable only if the estimate is labeled as one. Never present an extrapolated position as a measured one: cap how far ahead dead reckoning may run, show the age of the last measured update alongside the estimate, and stop extrapolating — freeze or fade the marker — once the estimate is older than the map's freshness bound — a viewer-side display limit on how old an estimate may look, distinct from the server-side TTL that expires the stored record itself. A viewer that must act on a position, such as dispatching the nearest driver, should act on measured positions and their ages, not on rendered ones.

Sparse measured fixes, smooth interpolated display — and the interpolation is always labeled an estimate.

### Subscribe viewers to a subject or a cell, never to the firehose[​](#subscribe-viewers-to-a-subject-or-a-cell-never-to-the-firehose "Direct link to Subscribe viewers to a subject or a cell, never to the firehose")

**Fan-out** is copying one update to many recipients. The naive design fans every update out to every viewer; the live-location design fans each update out only to viewers subscribed to that moving subject, or to the cell the subject currently occupies and the cells it is entering. A viewer watching one driver receives one driver's updates; a map viewer receives the subjects in the visible cells. Nobody receives the global firehose of all subjects everywhere.

Subscriptions replace ad-hoc polling and make the cost legible: the backend's load is the sum over subjects of their subscribers, so a popular driver or a crowded cell costs more than a quiet one, and that is where capacity planning and monitoring belong — see [Scale fan-out beyond one instance](/docs/networking/realtime-sync.md#scale-fan-out-beyond-one-instance). On subscribe and on reconnect, send the latest snapshot for the subscription first, then the live updates; a viewer that reconnects does not need the ephemeral updates it missed, because the snapshot already contains the newest position. Discarded updates on this path are acceptable for the same reason as at ingestion: the next update or the next snapshot supersedes them.

### Expire stale subjects, show the last-known age, and order per subject[​](#expire-stale-subjects-show-the-last-known-age-and-order-per-subject "Direct link to Expire stale subjects, show the last-known age, and order per subject")

Staleness is the normal state of a subject that has stopped reporting, and the map must say so. When no update refreshes a subject within its TTL, expire it from the live set: stop presenting it as currently located, and where a last-known position is still shown, display its age — "updated 40 seconds ago" — rather than letting a frozen marker impersonate a live one. Keep three states distinct in the product: live (fresh measured position), estimated (dead reckoning still within its bound), and stale or gone (past the bound). Availability decisions need the freshness check most of all; a position past its TTL must never make a subject look available.

Ordering is per subject, not global. Stamp each update with a monotonically increasing sequence number for that subject — or a trustworthy timestamp — and discard any update that is not newer than the one already stored. A delayed or retried report must not move a marker backwards, and a viewer receiving updates out of order must apply the same rule. Discarding an older update is safe precisely because latest-location state only ever needs the newest value.

### Treat precise location as sensitive data[​](#treat-precise-location-as-sensitive-data "Direct link to Treat precise location as sensitive data")

Continuous precise location reveals where a person lives, works, and travels, so handle it as sensitive data even in an internal tool. Retain the latest record only for its TTL, retain trajectory history only for the stated billing, dispute, regulatory, or analytics period, and delete both on schedule. Enforce access control **per subject**: a viewer may subscribe to a subject only if it is authorized for that subject, such as the dispatcher assigned to the driver or the customer on that trip, and public-facing maps should receive coarse positions rather than precise ones. Cell subscriptions need the same check aggregated by area; subscribing to a cell must not become a way to enumerate every subject in it.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Update flood collapsing ingestion.** Every subject reporting on a fixed interval, multiplied by retry storms when ingestion slows, can saturate the write path and then the subscription path behind it. Adaptive triggers, stationary quiet periods, bounded retries, and shedding intermediate updates — acceptable for latest state — keep the flood from becoming self-reinforcing.
* **Clock skew corrupting ordering.** Device clocks run ahead or behind, so ordering by device timestamp alone accepts an old report as newest or rejects the true newest one. Carry a per-subject monotonic sequence number, compare against the stored sequence, and use server receipt time for staleness; treat the device timestamp as a claim, not a fact.
* **Stale driver shown available.** Expiry exists in the store but nobody enforces it on the read path or the viewer, so a driver who went offline an hour ago still renders at their last corner and still receives dispatch offers. Gate availability on TTL freshness everywhere the position is consumed, and show the last-known age where a stale position remains visible.
* **Cell-boundary flicker.** A subject oscillating across a cell border repeatedly joins and leaves subscriptions, so viewers near the border see the marker blink, duplicate, or vanish. Subscribe to neighboring cells, overlap adjacent subscriptions during transitions, and add hysteresis so a border crossing must persist before it switches the viewer's subscription.
* **Interpolation overshoot at turns and stops.** Dead reckoning extends the last velocity in a straight line, so at a turn the marker drives through the corner into the wrong street, and at a stop it glides past the stopping point. Cap the extrapolation horizon, end dead reckoning when a speed-triggered stop arrives, snap to the next measured position, and keep the estimate labeled as estimated.
* **Snapshot and subscription disagreeing after reconnect.** A reconnecting viewer applies live updates before its snapshot, or never re-snapshots, and renders positions from before the disconnect as current. Send the latest snapshot on every subscribe and reconnect, then apply updates newer than the snapshot's sequence.
* **Privacy leak through retention or enumeration.** Trajectory history kept "just in case" outlives its purpose, or an authorized cell subscription becomes a bulk readout of everyone's movements. Enforce retention limits with deletion, authorize per subject, and serve coarse precision where precise location is not needed.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Start with a fixed reporting interval and one latest record per subject** when the fleet is small, viewers are few, and simplicity matters more than battery or bandwidth. Short TTL expiry and per-subject ordering still apply from day one; they are cheap and prevent the stale-marker failure.
2. **Switch to adaptive, movement-triggered updates when reporting volume or device cost bites.** Distance, heading, and speed triggers with quiet stationary periods are the first optimization, because they cut writes at the source without changing what viewers receive.
3. **Add geospatial cells and per-subject or per-cell subscriptions when viewers multiply.** Once fan-out to everyone costs more than indexing by area, cells make both the query and the subscription local to what a viewer can actually see.
4. **Add viewer interpolation when adaptive sparsity makes markers jump.** Dead reckoning with a capped horizon, a snap to each measured update, and an explicit estimated label buys smooth motion without buying more network writes.
5. **Add a retained trajectory only when a named requirement demands it.** Billing, dispute resolution, regulation, or analytics justify a separate history system with its own retention and sampling; let that requirement override the preference for discarding data, and let no requirement quietly extend the live record's TTL instead.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record, per subject type: the TTL for latest-location state, the freshness bound viewers may assume, and which decisions require a measured position.
* Store exactly one latest-location record per subject, keyed by subject, overwritten on each accepted update, and expired by TTL.
* Carry a per-subject monotonic sequence number on every update; discard any update not newer than the stored one.
* Separate trajectory history, if it exists, into its own system with its own sampling and retention period; never serve live positions from it.
* Configure distance, heading, and speed triggers per subject type, with quiet stationary periods and a rare liveness heartbeat.
* Partition space into cells, index each subject by its current cell, and size cells to the map zoom levels you serve.
* Query and subscribe by subject or cell, including neighboring cells at borders; never broadcast a global firehose to viewers.
* Send a latest-state snapshot on subscribe and reconnect, then live updates newer than the snapshot.
* Shed intermediate updates under overload instead of queueing them; latest state does not need every tick.
* Estimate positions on the viewer by dead reckoning from velocity and heading, snap to each measured update, cap the extrapolation horizon, and label estimates as estimates.
* Expire subjects unseen past their TTL, show the last-known age, and gate availability decisions on freshness.
* Enforce access control per subject and per cell, serve coarse precision where precise location is unnecessary, and delete latest and trajectory data on their retention schedules.
* Test the unhappy paths: a report flood at peak fleet size, out-of-order and clock-skewed updates, a subject crossing a cell border repeatedly, a turn and a stop under interpolation, and a viewer reconnecting mid-trip.
* Dashboard ingestion rate, discarded-update rate, hottest cells, subscription fan-out per subject, extrapolation age, and stale-subject counts, with owners for each alert.

## Next[​](#next "Direct link to Next")

* Continue to [Distributed counters](/docs/system-design/distributed-counters.md) for the next system-design exercise: absorbing write bursts on individual objects without a hot partition.
* Revisit [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for subscription, reconnect, and fan-out scaling this design builds on.

## References[​](#references "Direct link to References")

* [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) — subscriptions, snapshots, reconnect, and fan-out beyond one instance.
* [Message queues and event streaming](/docs/messaging/messaging-systems.md) — the ephemeral publish-subscribe model used for live location updates.
* Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly, 2017) — derived views, retention, and scaling reads and writes independently.
* [Geohash](https://en.wikipedia.org/wiki/Geohash) — encoding positions so nearby points share a prefix, at the level this guide uses.
