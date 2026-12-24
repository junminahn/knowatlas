# Load balancing and traffic distribution

Load balancing is the **function of selecting where work goes**, not necessarily a particular appliance or service. A proxy, application library, routing control plane, or global traffic manager can perform it. The design questions are what counts as work, which endpoints are eligible, and what happens when the selection turns out badly.

*Audience: engineers distributing traffic across instances. Assumes: a reverse-proxy or equivalent entry point exists; selection algorithms and health behaviour are developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/load-balancing).

| Decision             | Examples                                                                      |
| -------------------- | ----------------------------------------------------------------------------- |
| Unit of distribution | Connection, request, message, stream, tenant, or shard                        |
| Selector location    | Server-side intermediary, client library, or lookaside broker                 |
| Endpoint information | Discovery records, capacity weights, health, readiness, and locality          |
| Protection behavior  | Timeouts, bounded retries, circuit breaking, concurrency limits, and draining |

## Balance at the right layer[​](#balance-at-the-right-layer "Direct link to Balance at the right layer")

| Approach                              | Selection unit                                               | Strengths                                                                             | Important caveats                                                                                         |
| ------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Layer 4 transport balancing**       | A TCP connection, UDP flow, or similar transport association | Little application-protocol knowledge; can pass encrypted traffic through             | One transport association can represent very different amounts of work and remain pinned for a long time  |
| **Layer 7 request/message balancing** | An HTTP request, RPC, or protocol message                    | Can use route and application health, redistribute work, and apply per-request policy | Must understand framing, streaming, authentication, and response semantics; protocol processing adds cost |

Decision rule: choose L7 only when per-request route, policy, or health signals are required and you accept TLS termination, its trust boundary, and protocol-processing cost. If encrypted passthrough, maximum throughput, or connection-level distribution is sufficient, L4 is simpler and preserves end-to-end encryption.

```
                    discovery + health + policy

                               │

Client ── connection/request ── selector ── eligible endpoint A

                               ├─────────── eligible endpoint B

                               └─────────── eligible endpoint C

                                      │

                           observe outcomes and saturation
```

Multiplexed protocols weaken the assumption that more connections mean more capacity. Many HTTP/2 requests or gRPC calls can share one connection, so an L4 balancer may leave long-lived concentration even when connection counts look even. An L7 balancer can distribute individual calls only when it supports the protocol and preserves stream semantics. Reconnecting merely moves the problem unless the new connection is also balanced deliberately.

Connection persistence, response streaming, server push (the server initiating streams the client did not request), and bidirectional streams all limit when work can move. Treat migration and redispatch as protocol-specific capabilities, not generic load-balancer promises.

## Choose who selects the endpoint[​](#choose-who-selects-the-endpoint "Direct link to Choose who selects the endpoint")

| Model                   | How selection works                                                                         | Operational consequence                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| **Server-side**         | Clients address an intermediary that chooses an endpoint                                    | Central policy and simple clients, but the data path needs its own scaling and redundancy                     |
| **Client-side/library** | Each client process discovers endpoints and selects one directly                            | Avoids a shared data-path hop, but rollout, language consistency, and client behavior become critical         |
| **Lookaside**           | A client asks a broker or control plane for a choice or ranked list, then connects directly | The broker guides rather than carries traffic; caching, staleness, and broker failure policy must be explicit |

**Service discovery is not load balancing.** Discovery maps a logical service name to candidate endpoints and metadata. A balancer chooses among those candidates; health systems decide eligibility; autoscaling changes their number. A registry can return several healthy endpoints without distributing work, and a balancer can use a statically supplied pool without a discovery service.

Define how endpoint updates propagate, how stale cache entries expire, and whether clients can keep using their last good set during a control-plane outage. Registration alone does not prove readiness, and deregistration alone does not drain existing work.

## Select an algorithm for the workload[​](#select-an-algorithm-for-the-workload "Direct link to Select an algorithm for the workload")

| Algorithm                                  | Useful property                                                                       | What it does not guarantee                                                         |
| ------------------------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Round robin**                            | Simple, deterministic rotation through eligible endpoints                             | Equal cost or equal completion time across requests                                |
| **Weighted round robin/selection**         | Larger intended share for endpoints with more capacity or a deliberate rollout weight | Automatic knowledge of actual capacity or current saturation                       |
| **Random choice**                          | Simple decentralized selection with no global rotation state                          | Perfect short-window balance; small pools can still show skew                      |
| **Least connections/outstanding requests** | Preference for endpoints with less currently assigned work                            | Low CPU, memory, queue delay, or downstream pressure unless those are measured too |
| **Consistent hash**                        | Stable mapping for a key while limiting remapping as the pool changes                 | Uniform key popularity, correct data placement, or state replication               |

Weights can express relative capacity or rollout policy, but they need recalibration when instance size, workload mix, or locality changes. Least-outstanding selection often reacts better than counts of completed requests, yet a request can be queued, cheap, expensive, or blocked on a downstream service. Some implementations use a small random sample to avoid a globally synchronized queue view; that is an engineering tradeoff, not a universal algorithm.

Fit summary: round robin and random choice suit homogeneous, stateless pools; least-outstanding suits variable request costs only where in-flight counts are observable per endpoint; consistent hashing suits only workloads that require key locality (cache or shard affinity) and can tolerate hot-key imbalance. Two refinements modify consistent hashing rather than replacing it: **virtual replicas** place many tokens per endpoint on the hash ring (the ordered hash space holding endpoint positions and keys) to smooth distribution, and **bounded-load** variants cap load per hashed endpoint and spill excess keys to the next endpoints, trading strict locality for balance.

**Equal request or connection counts do not mean equal load.** Request cost, payload size, cache locality, response duration, tenant hotspots, garbage collection, and downstream latency can differ substantially. Measure per-endpoint utilization, in-flight work, queueing, latency, errors, and saturation—not just assignment totals.

Hashing can provide cache or shard locality, but hot keys and capacity changes can create imbalance. Virtual replicas or bounded-load variants may smooth distribution; none removes the need for an authoritative routing and data-ownership design.

## Separate health, readiness, and liveness[​](#separate-health-readiness-and-liveness "Direct link to Separate health, readiness, and liveness")

| Signal             | Typical mechanism                                                         | Primary limitation                                                                              |
| ------------------ | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Active health**  | The balancer or control plane probes an endpoint on a schedule            | A probe path may succeed while real operations fail, or fail because of an unrelated dependency |
| **Passive health** | Real traffic outcomes mark an endpoint temporarily suspect or unavailable | Client cancellation, one bad route, or protocol errors can be mistaken for endpoint failure     |

**Readiness** asks whether an endpoint should receive new work. **Liveness** asks whether the process should be restarted or replaced. Combining them can cause restart loops: for example, a temporary database outage may justify removing readiness or applying backpressure without killing every application replica. Keep the roles distinct: health signals (active probes and passive outcomes) are *evidence*; readiness is the new-work eligibility *decision* fed by that evidence; liveness is the restart *decision* fed by process state. Conflating evidence with either decision causes flapping or restart loops.

Use enough consecutive evidence and stabilization to avoid flapping, while keeping failure detection responsive. Health probes themselves consume resources and can produce synchronized pressure. Account for route-specific failures, local dependency failures, and the difference between an unhealthy endpoint and a healthy endpoint rejecting overload.

### Drain before removal[​](#drain-before-removal "Direct link to Drain before removal")

Graceful draining is a lifecycle, not just a health-check toggle:

1. Stop advertising the endpoint for new assignments and prevent new connections where the protocol allows.
2. Keep existing requests and streams alive while removing the endpoint from new selection.
3. Wait for in-flight work, bounded by a deadline appropriate to the operation.
4. Stop or terminate remaining work deliberately, then remove the endpoint after connections and registrations are gone.

A drain cannot guarantee completion of unbounded streams or jobs. Define client reconnect behavior and make replacement capacity available before removing too many endpoints. Test ordinary deployment drains as well as crashed processes, which cannot drain cleanly.

## Use affinity without confusing it with state[​](#use-affinity-without-confusing-it-with-state "Direct link to Use affinity without confusing it with state")

Session affinity sends requests associated with a key or cookie toward the same endpoint. It can improve cache locality or accommodate a deliberate partitioning scheme, but it reduces placement freedom and can concentrate hot users or tenants.

**Sticky sessions do not replicate state.** If an endpoint fails or drains, its process-local session data is still unavailable unless the application has an independent shared or replicated state design. Multiple replicas need the [shared session and replay-store boundary](/docs/authentication/browser-backend.md#choose-deliberately) — saved server-side state shared across replicas — regardless of how consistently requests are routed.

Prefer stateless request handling or authoritative shared state when availability requires arbitrary failover. If affinity is essential, document the key, lifetime, pool-change behavior, fallback after endpoint loss, and protection against attacker-controlled affinity keys.

## Coordinate local and global traffic management[​](#coordinate-local-and-global-traffic-management "Direct link to Coordinate local and global traffic management")

| Scope                         | Main job                                                                       | Typical blind spot                                                                                    |
| ----------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **Local/regional balancing**  | Select healthy endpoints with current capacity and protocol visibility         | Cannot by itself repair loss of the whole location or its network path                                |
| **Global traffic management** | Select a region, site, or entry point using availability, topology, and policy | Usually has coarser health and capacity information and slower or less predictable client convergence |

DNS-based traffic management is subject to resolver and application caching, connection reuse, and resolver-location effects. A shortened TTL does not make failover instantaneous, and weighted DNS answers do not provide per-request feedback from the selected site. Geographic answers are policy inputs, not proof of a user's precise location or fastest path.

Anycast announces the same address from multiple locations and lets network routing select a path. That path reflects routing topology, not necessarily application health, load, or lowest user latency. Routing changes can disrupt stateful connections, and withdrawing an announcement does not drain existing application work. Global steering still needs local health checks, overload controls, and a plan for partial regional failure.

## Bound retries and overload[​](#bound-retries-and-overload "Direct link to Bound retries and overload")

Retry only when the **operation semantics and the observed failure** permit another attempt. RFC 9110 defines safe and idempotent HTTP methods, but an application must still implement those semantics correctly. A lost response is an ambiguous outcome: the original operation may have committed.

For unsafe operations, use an idempotency key or equivalent deduplication protocol **where the API supports it**. Reuse the same key only for the same logical operation, and rely on server-side atomic enforcement, result recovery, conflict handling, and a documented retention period. Client-generated keys alone do not make two different operations safe to merge.

* Apply an end-to-end deadline and per-attempt timeouts; a retry loop must not extend work forever.
* Use exponential backoff with jitter to spread repeated attempts, and cap attempts as well as elapsed time.
* Enforce a retry budget across clients and services so retries remain a small, controlled share of traffic.
* Do not automatically retry authentication failures, validation failures, or most deterministic application errors.
* Preserve correlation context while distinguishing attempts, so operators can see amplification rather than counting only independent user requests.

Circuit breakers temporarily stop calls likely to fail, reducing pressure and latency; they need bounded probes to test recovery and should be scoped to the dependency and operation. Concurrency limits cap in-flight work, while bounded queues and backpressure prevent waiting work from consuming unlimited memory. When capacity is exhausted, shed or defer work using the protocol's explicit overload signals rather than accepting work that can only time out. Treat these controls as one feedback loop, not independent knobs: retries multiply attempts, added attempts saturate endpoints, saturation produces more failures and timeouts, and breakers and shedding are what stop that loop from consuming the capacity that remains.

## Distinguish adjacent capabilities[​](#distinguish-adjacent-capabilities "Direct link to Distinguish adjacent capabilities")

| Capability                | Relationship to load balancing                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Autoscaling**           | Changes capacity over time; balancing uses available capacity but cannot create it instantly or fix scaling limits                  |
| **High availability**     | Removes single points of failure across the entire data and control path, including the balancer itself                             |
| **Failover**              | Moves service to another endpoint or location after failure; requires state, DNS/connection, and recovery behavior beyond selection |
| **Canary release**        | Routes a deliberate cohort to a new version while comparing behavior; it is release policy, not proof of safety                     |
| **Blue-green deployment** | Shifts traffic between environments, requiring compatible data, rollback, draining, and integration handling                        |

TLS termination and passthrough affect whether a balancer can make L7 decisions. See [reverse proxies](/docs/networking/reverse-proxies.md) for TLS modes, forwarding context, and trust boundaries rather than treating encryption as a load-balancing algorithm.

## Operational checklist[​](#operational-checklist "Direct link to Operational checklist")

* Define the unit of work and verify behavior for keep-alive, multiplexing, long responses, and bidirectional streams.
* Record the authoritative endpoint set, discovery freshness, capacity weights, locality rules, and control-plane failure behavior.
* Compare algorithms using realistic request-cost distributions, hot keys, pool changes, and uneven endpoint capacity.
* Measure in-flight work, queueing, saturation, latency, and errors per endpoint rather than assignment counts alone.
* Test active and passive health independently, including probe success during real-request failure.
* Keep readiness separate from liveness and test dependency outages for restart or removal cascades.
* Exercise graceful drains with persistent connections, streaming work, in-flight writes, and replacement capacity.
* Make session and application state available after endpoint loss; never treat affinity as replication.
* Test global steering with cached DNS answers, established connections, route changes, and partial regional failures.
* Set deadlines, retry eligibility, budgets, backoff, jitter, and idempotency behavior as one end-to-end policy.
* Test circuit-breaker recovery, concurrency limits, bounded queues, and backpressure under retry storms.
* Verify balancer redundancy, autoscaling lag, canary rollback, data compatibility, and failure of the traffic control plane.

## Next[​](#next "Direct link to Next")

* Continue to [API gateways and API policy](/docs/networking/api-gateways.md) for policy placed in front of the selected backends.
* Revisit [reverse proxies](/docs/networking/reverse-proxies.md) for termination and forwarding-header boundaries the balancer inherits.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [HTTP Semantics — RFC 9110](https://datatracker.ietf.org/doc/html/rfc9110), especially method safety and idempotency
* [NIST SP 800-204 — Security Strategies for Microservices-based Application Systems](https://csrc.nist.gov/pubs/sp/800/204/final)
* [Operation of Anycast Services — RFC 4786](https://datatracker.ietf.org/doc/html/rfc4786)
* [Domain Names — Concepts and Facilities — RFC 1034](https://datatracker.ietf.org/doc/html/rfc1034)
* [W3C Trace Context](https://www.w3.org/TR/trace-context/)
