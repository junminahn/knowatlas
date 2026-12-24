# Message queues and event streaming

A message queue decouples producers from consumers through a shared intermediary — a **broker** — instead of a direct call: the producer publishes and moves on, the broker holds and routes the message, and consumers process it when able. That buffer absorbs bursts, survives either side restarting, and lets each side evolve independently. But “message queue” names a family, not a design: the systems people reach for — Kafka, RabbitMQ, NATS, Redis, Pulsar, managed cloud queues, MQTT brokers — implement materially different delivery models, and choosing by brand familiarity instead of model is how messages get silently lost, duplicated, or reordered.

*Audience: engineers adding asynchronous messaging between services. Assumes: basic client/server and distributed-systems vocabulary; retry and idempotency discipline is developed in [Load balancing and traffic distribution](/docs/networking/load-balancing.md), and broker-backed fan-out to browsers in [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=messaging/messaging-systems).

Status — reviewed December 2026

Product capabilities move quickly — for example, RabbitMQ 4.0 removed classic queue mirroring in favour of quorum queues, and persistence in NATS and Redis is an opt-in layer, not the default behavior. This guide describes each system's model rather than version-specific configuration; verify current defaults in the documentation of the version you deploy.

## Start with the delivery model, not the product[​](#start-with-the-delivery-model-not-the-product "Direct link to Start with the delivery model, not the product")

Three models account for nearly every messaging design. They differ in what happens to a message when it is consumed, and everything else — ordering, replay, scaling — follows from that choice:

1. **Work queue (point-to-point).** One queue, many competing consumers. Each message is delivered to exactly one consumer at a time (per attempt — redelivery may choose another); acknowledging (**ack**) after successful processing removes it, while negatively acknowledging (**nack** — returning it to the queue) or letting its visibility timeout (the period a held message stays invisible to other consumers) expire redelivers it. The queue is shared work pulled by whoever is free.
2. **Publish-subscribe (pub/sub fan-out).** A topic or exchange fans each message out to every subscription. Subscribers progress independently — one subscriber's slowness or failure does not consume another's copy — and a subscriber that is offline simply misses messages unless the system adds storage.
3. **Retained log (event streaming).** Producers append records to a partitioned, ordered log that **keeps records after they are read**. Consumers hold an **offset** — a cursor position in a partition — and advance it at their own pace; many consumer groups read the same history independently, and resetting an offset replays the past without republishing.

Most products implement more than one model (a log's consumer groups behave like queues plus pub/sub; a broker's fan-out exchange is pub/sub). First decide which model's consumption semantics your workload needs, then pick the system that implements it with the guarantees you can operate.

## Compare the delivery models[​](#compare-the-delivery-models "Direct link to Compare the delivery models")

Queues share work once, publish-subscribe copies to every subscription, and logs retain records for independent consumer groups to replay.

| Question                     | Work queue                         | Pub/sub fan-out                      | Retained log                                                            |
| ---------------------------- | ---------------------------------- | ------------------------------------ | ----------------------------------------------------------------------- |
| Consumed by                  | One competing consumer per attempt | Every subscription, one copy each    | Every consumer group, at its own offset                                 |
| Reading removes the message? | Yes, on ack                        | N/A — copies are per-subscription    | No — retention keeps it until expiry/compaction (latest record per key) |
| Offline consumer             | Message waits in the queue         | Misses messages (unless stored)      | Waiting at its offset, within retention                                 |
| Natural fit                  | Tasks, jobs, commands              | Notifications, live updates, fan-out | Event history, replay, independent processors                           |

## Message queues: shared work, acknowledgments, redelivery[​](#message-queues-shared-work-acknowledgments-redelivery "Direct link to Message queues: shared work, acknowledgments, redelivery")

A queue turns producer bursts into consumer-paced work. The contract that makes it safe is the acknowledgment protocol: while a consumer holds a message it is invisible to other consumers for a visibility timeout; the consumer processes the message, then acks within that window; if it crashes before acking or the timeout expires, the message becomes visible again and is redelivered — to any consumer. **At-least-once delivery** (one or more attempts, duplicates possible) is the normal result: duplicates are expected, so processing must be idempotent — safe to repeat, with the same effect applied once or twice — exactly as retry safety is handled in [Bound retries and overload](/docs/networking/load-balancing.md#bound-retries-and-overload). Poison messages — payloads that fail every consumer — need a bounded retry count and a **dead-letter queue** (a holding queue for messages that exhausted attempts) so one bad record cannot loop forever or block the queue behind it.

Queues scale horizontally by adding competing consumers, but a single queue is a single ordering and throughput domain: messages are generally delivered in publish order to a single consumer, while across competing consumers completion order is concurrent by design. Backpressure shows up as queue depth and message age — alert on age, not only count, because a fast producer refilling a drained queue still means work is waiting.

## Publish-subscribe: fan-out without shared progress[​](#publish-subscribe-fan-out-without-shared-progress "Direct link to Publish-subscribe: fan-out without shared progress")

Pub/sub inverts the queue: instead of sharing work, it copies each message to every interested subscription. Producers know the topic, never the subscribers; subscribers may come and go without producer changes. This is the model behind live notifications and the broker fan-out that [Scale fan-out beyond one instance](/docs/networking/realtime-sync.md#scale-fan-out-beyond-one-instance) requires for browser delivery.

The model's sharp edge is what happens to absent subscribers. Pure pub/sub keeps nothing: a message published while a subscriber is down is gone for that subscriber, which suits ephemeral signals (cache invalidations, presence ticks) and silently loses anything a disconnected client needed later. Systems that let subscriptions accumulate copies until read are quietly adding queue or log storage — check which behavior you actually bought.

## Retained logs: offsets, replay, partitions[​](#retained-logs-offsets-replay-partitions "Direct link to Retained logs: offsets, replay, partitions")

A retained log keeps its records. Each partition is an append-only sequence; each record's **offset** is its position in one partition only. Consumers read forward from an offset and commit progress per consumer group, so groups are independent: analytics, search indexing, and notifications can each walk the same history at different speeds, and a group can reset its offset to replay history after a bug fix or to rebuild a projection — no producer involvement.

Offsets are consumer-held cursors into retained history, not delivery receipts — resetting one replays the past.

Two consequences dominate design. **Ordering exists only within a partition** (in a queue, delivery order to a single consumer — completion across competing consumers is concurrent): a key hashed to a partition keeps its records ordered and processed by one consumer at a time; anything needing global order must accept a single partition's throughput ceiling. **Partitions are the unit of parallelism**, so partition count caps consumer parallelism per group and is hard to raise casually — records may be redistributed to different consumers and cross-record order changes. Retention is by time or size (or by key with compaction, which keeps only the latest record per key): a consumer that falls behind the retention window loses the gap permanently, and replay is bounded by what retention still holds.

## Where common systems fit[​](#where-common-systems-fit "Direct link to Where common systems fit")

Product names below are landscape markers for their models, not rankings; several systems span models, noted where they do.

| System family                      | Native model(s)                                           | Watch-outs                                                                                                                       |
| ---------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Apache Kafka (and compatible logs) | Retained partitioned log; consumer groups act queue-like  | Ordering is per-partition; replay bounded by retention; external side effects still need idempotency                             |
| RabbitMQ                           | Exchange-routed queues (work queue + pub/sub routing)     | Replication depends on queue type (quorum vs classic); prefetch (max unacked deliveries per consumer) shapes backpressure        |
| NATS — core                        | Ephemeral pub/sub and request-reply                       | No storage: offline subscribers miss messages                                                                                    |
| NATS — JetStream                   | Stored streams with durable consumers (log + queue modes) | Persistence and acks are opt-in per stream; added latency vs core                                                                |
| Redis — Pub/Sub                    | Ephemeral fan-out                                         | Fire-and-forget; no persistence, no offline delivery                                                                             |
| Redis — Streams                    | Retained stream with consumer groups                      | Persistence depends on Redis persistence configuration; trimming (length/age caps) and memory limits are explicit design choices |
| Apache Pulsar                      | Partitioned log with tiered storage offload               | Two-layer store adds operational surface                                                                                         |
| Managed queue / pub-sub services   | Queue, fan-out, or log, operated by the provider          | Semantics, limits, and ordering vary by service; exit costs                                                                      |
| MQTT brokers                       | Pub/sub for constrained devices                           | Specialized protocol; not a general application queue                                                                            |

**Kafka** is the reference retained log: partitioned topics, pull-based consumer groups with committed offsets, replication across brokers, and retention by time/size or key compaction. Its transactions make read-process-write **within Kafka** atomic — output records and input offsets commit together — but that guarantee stops at Kafka's boundary: writing to a database or sending an email in the same step is effectively-once only if that side effect is itself idempotent. Durability is a configuration outcome (replication factor and acknowledgment settings), not a brand property.

**RabbitMQ** is the reference broker: producers publish to an **exchange**, which routes by binding rules (direct, fan-out, topic, headers) into queues that consumers compete on, with push delivery throttled by prefetch limits (the maximum unacknowledged messages delivered to a consumer at once). Acknowledgments, requeueing, per-message and per-queue TTLs (time-to-live, after which messages expire), and dead-letter exchanges — routing failed messages to a dead-letter queue instead of requeueing them — express classic work-queue semantics flexibly. For replicated queues, quorum queues — consensus-replicated, majority-committed — are the current recommended type; classic queues remain supported but are not replicated, and pre-4.0 mirrored classic queues no longer exist. A streams feature provides log-style replay where needed.

**NATS** splits the two ends of the spectrum in one system. Core NATS is subject-based pub/sub and request-reply with wildcards — subjects are routing names that subscribers match, optionally with patterns — extremely light, and deliberately forgetful: if no subscriber is listening, the message is gone. JetStream, its persistence layer, captures subjects into stored streams with server-side durable consumers, acknowledgments, redelivery, retention policies (including work-queue mode, where one ack deletes the message), and replay — the log/queue behaviors, bought per subject with storage and latency.

**Redis** is a data store with messaging features, and the distinction matters. Its Pub/Sub channels are ephemeral fan-out: no persistence, no offline delivery, nothing to ack. Its Streams data type is an append-only log with consumer groups, pending-entry lists (delivered-but-unacknowledged entries the server tracks for redelivery), and acknowledgments — genuinely queue-like — but durability rides on Redis's own persistence configuration (snapshotting or append-only file), trimming policy (explicit caps on stream length or age), and memory/eviction settings. Teams also hand-roll queues from Redis lists; that pattern starts with no consumer-group acknowledgment machinery and must reinvent redelivery and visibility itself.

**Pulsar** is a second retained-log design: partitioned topics over a segmented store with tiered offload of cold segments to cheaper storage, multi-tenant namespaces, and geo-replication. Its model is Kafka-like; its differentiators are storage economics and tenancy, paid for in operational surface.

**Managed services** (the queue, notification, and event-streaming offerings of cloud providers) trade operation for provider-defined semantics: visibility-timeout queues with dead-letter redrive, fan-out topics, and logs with subscription offsets are all available off the shelf. The semantics that matter — ordering scope, duplicate handling, retention, delivery limits — differ per service and are easy to assume rather than verify; read them as part of the platform contract, including exit costs.

**MQTT** brokers serve constrained-device telemetry with publish/subscribe topics, three protocol quality-of-service levels (at-most-once — zero or one delivery, at-least-once, and exactly-once at the delivery-attempt level), retained last-known values, and persistent sessions for intermittently connected clients. It is the right specialist for device fleets and the wrong shape for general service work queues.

## Delivery, ordering, and durability guarantees[​](#delivery-ordering-and-durability-guarantees "Direct link to Delivery, ordering, and durability guarantees")

Name the guarantee before evaluating it, because vendors use the same words at different scopes:

* **At-most-once:** zero or one delivery. Fire-and-forget; loss is acceptable by design (core NATS, Redis Pub/Sub).
* **At-least-once:** one or more deliveries, duplicates possible. The default for ack-based queues and logs; consumers must be idempotent.
* **Effectively-once processing:** at-least-once delivery plus consumer-side deduplication or idempotent effects, so the **outcome** happens once even though delivery may repeat. This is an end-to-end application property, not a broker setting — Kafka transactions and managed exactly-once delivery options cover the broker-internal span, never your database write or email send.
* **Ordering scope:** global order exists only where a single ordered domain does — one partition, one queue consumed serially, one FIFO (first-in, first-out) queue. Partitioned throughput and global order are a direct trade; key-based partitioning buys per-key order.
* **Durability:** in-memory only, single-node disk, or replicated across nodes — and retention after reading is orthogonal (logs) or absent (destructive queues). A “durable” flag on one node, a replicated log under weak acknowledgment settings, and an ephemeral topic are three different promises; verify which one a workload actually holds, including broker-restart and node-loss behavior.

Pull-based consumption (Kafka, JetStream pull consumers, queue polling where offered) lets consumers pace themselves and batch; push-based delivery (RabbitMQ, NATS, MQTT) lowers latency but needs explicit prefetch/flow limits or a burst lands on the slowest consumer.

## The transactional outbox: when the database and broker disagree[​](#the-transactional-outbox-when-the-database-and-broker-disagree "Direct link to The transactional outbox: when the database and broker disagree")

The classic dual-write trap: updating a database **and** publishing an event are two writes with no shared transaction. Commit-then-publish can lose the event on a crash between them; publish-then-commit can announce a change that rolled back. The **transactional outbox** pattern closes the gap on one side: write the event as a row in an outbox table **in the same database transaction** as the business change, then relay outbox rows to the broker asynchronously (by polling publisher or by log-based change-data-capture — reading the database's transaction log). The relay may publish twice after a crash — at-least-once again — so consumers deduplicate by event ID, but the event is never lost relative to the commit. Where a broker transaction can span the publish and the consumer's offset commit, use it for that span and still treat external side effects with the outbox-plus-idempotency discipline.

## Failure modes and security boundaries[​](#failure-modes-and-security-boundaries "Direct link to Failure modes and security boundaries")

* **Poison messages and head-of-line blocking.** A record that always fails processing redelivers forever, or stalls its partition/queue behind it. Bound attempts, dead-letter after a small bounded count, and alert on dead-letter growth.
* **Lag is silent data loss in progress.** Consumer lag past retention deletes unread records in logs; queue age past TTL drops work. Retention and TTL are deletion policies — size them from worst-case consumer outage, not average load.
* **Duplicates are the normal case.** Crashed consumers, visibility expiry during slow processing, and relay retries all redeliver. Any consumer whose effect is not idempotent is a bug waiting for its first redelivery.
* **Rebalance and churn costs.** Consumer-group membership changes redistribute partitions and pause processing; flapping consumers can stall a group. Ephemeral topics and subscriptions churn catalogs the same way.
* **The broker sees payloads.** Brokers route plaintext unless payloads are encrypted before publishing, and operators with broker access can read, delay, or forge messages. Transport Layer Security (TLS) protects hops (each connection leg), as in [Make TLS hop boundaries explicit](/docs/networking/reverse-proxies.md#make-tls-hop-boundaries-explicit); confidentiality from the broker itself needs end-to-end payload encryption, and integrity/authenticity needs signing or verified producer credentials.
* **Authorization is per-destination.** Who may publish to or consume from which queue, topic, exchange, or subject is an authorization boundary independent of network reachability; consumer credentials are machine-to-machine clients whose models follow [OAuth 2.0](/docs/identity-protocols/oauth-2.md). A stolen consumer credential that can read every topic is a breach the network team cannot see.
* **Schema is a contract.** Producers and consumers deploy independently, so payload schemas need versioning and compatibility rules; a breaking field change silently becomes poison messages at scale.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Must every message survive until processed?** Work queue with ack/nack, bounded retries, duplicates absorbed idempotently, and a dead-letter queue — then pick the broker whose queue type is actually replicated if node loss must not lose it.
2. **Must many independent consumers each see every event, and can history be replayed?** Retained log; size partitions for parallelism and retention for worst-case consumer lag plus replay needs.
3. **Is losing messages to absent subscribers acceptable, and is latency the priority?** Ephemeral pub/sub (or MQTT for device fleets); do not let “we'll add storage later” retrofit durability the model lacks.
4. **Mixed needs are normal:** a durable queue for commands, a log for facts worth replaying, pub/sub for live fan-out — one system often hosts two of the three, and forcing one model onto all three workloads is the expensive mistake.
5. **Check the guarantee scope in writing** — delivery, ordering, durability, retention — for the exact configuration you will run, and rehearse broker restart, node loss, consumer crash mid-processing, and poison-message handling before they rehearse themselves in production.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record per flow: model (queue, pub/sub, log), delivery guarantee, ordering scope, retention/TTL, and where duplicates are absorbed.
* Make every consumer idempotent (event-ID deduplication or naturally repeat-safe effects) and prove it with a forced-redelivery test.
* Bound retries with backoff (growing delays between attempts) and attempt caps; route poison messages to a dead-letter queue with alarms on depth and age.
* Alert on consumer lag, queue message age, retention-window headroom, and dead-letter growth — not only broker CPU or connection counts.
* Verify durability under node loss: replication mode, acknowledgment settings, and what a publisher confirm — the broker's receipt acknowledgment to the publisher — actually guarantees.
* Size partitions/queues for the parallelism and ordering you need; document the cost of raising partition count later.
* Version payload schemas with explicit compatibility rules; test old producer against new consumer and vice versa.
* Apply the outbox (or equivalent) wherever a database commit and a publish must agree; deduplicate relay retries by event ID.
* Restrict publish/consume permissions per destination, rotate consumer credentials, encrypt payloads that must be hidden from the broker, and audit administrative access.
* Test broker restart, network partition, consumer crash between process and ack, and full-retention expiry of an offline consumer.

## Next[​](#next "Direct link to Next")

* Continue to [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for the broker fan-out leg when consumers are browsers — and to [Distributed counters](/docs/system-design/distributed-counters.md) for counts rebuilt by replaying retained logs.
* Revisit [Bound retries and overload](/docs/networking/load-balancing.md#bound-retries-and-overload) for the idempotency discipline redelivery assumes.
* Revisit [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) for placing brokers inside the wider request path.

## References[​](#references "Direct link to References")

* [Apache Kafka documentation: Design](https://kafka.apache.org/documentation/#design)
* [RabbitMQ documentation: Quorum queues](https://www.rabbitmq.com/docs/quorum-queues)
* [NATS documentation: JetStream](https://docs.nats.io/nats-concepts/jetstream)
* [Redis documentation: Streams](https://redis.io/docs/latest/develop/data-types/streams/)
* [Redis documentation: Publish/Subscribe](https://redis.io/docs/latest/develop/interact/pubsub/)
* [Apache Pulsar documentation: Messaging concepts](https://pulsar.apache.org/docs/concepts-messaging/)
* [MQTT Essentials: Quality of Service topics — HiveMQ](https://www.hivemq.com/blog/mqtt-essentials-part-6-mqtt-quality-of-service-levels/)
