# Choosing and operating a traffic architecture

Traffic architecture is the composition of paths, policy decisions, and operational responsibilities. Start with the smallest design that meets protocol, security, scale, and ownership requirements. Add a component when it supplies a needed capability that an existing component cannot safely own—not because a reference diagram contains it.

*Audience: engineers composing a complete traffic architecture. Assumes: the role guides in this topic; this page supplies the selection process and operating checks.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/architecture-selection).

## Match the starting stack to the scenario[​](#match-the-starting-stack-to-the-scenario "Direct link to Match the starting stack to the scenario")

The examples below are illustrative optional stacks, not mandatory tiers or product recommendations.

| Scenario                               | Minimal starting point                                                                            | Add only for a demonstrated need                                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| **Public static web app**              | HTTPS static origin with restricted writes and a small deployment path                            | CDN for distributed delivery, cacheable assets, or origin shielding; WAF only for an identified HTTP threat.                         |
| **Public dynamic web app**             | Reverse proxy or load-balanced application origins, TLS, and explicit session/cache policy        | CDN for suitable assets/responses, WAF/bot controls for measured threats, or an application gateway for shared policy.               |
| **Public API**                         | HTTPS API endpoint with authentication, object-level authorization, and bounded backends          | API gateway/reverse proxy for shared routing, quotas, or protocol policy; CDN only for deliberately cacheable operations.            |
| **Outbound fleet / enterprise access** | Direct controlled egress with route, DNS, and destination policy                                  | NAT for address requirements; forward proxy/SWG or identity-aware controls when centralized policy is necessary.                     |
| **Kubernetes ingress**                 | One supported ingress/reverse-proxy path plus service routing and workload network policy         | Additional gateways only for distinct protocol, tenant, or ownership boundaries.                                                     |
| **East-west microservices**            | Direct service communication with discovery, authentication, authorization, and measured timeouts | Service mesh or distributed load balancing when centralized identity, policy, traffic control, or telemetry justifies its operation. |
| **Global delivery**                    | Regional origins behind a deliberate steering and failover design                                 | CDN/shields and regional proxy tiers where latency, capacity, residency, or failure isolation requires them.                         |

For component definitions, use the guides on [reverse proxies](/docs/networking/reverse-proxies.md), [forward proxies](/docs/networking/forward-proxies.md), [API gateways](/docs/networking/api-gateways.md), [Kubernetes Services](/docs/networking/kubernetes-services.md), [Kubernetes ingress](/docs/networking/kubernetes-ingress.md), [service meshes](/docs/networking/service-mesh.md), [load balancing](/docs/networking/load-balancing.md), [CDNs and WAFs](/docs/networking/cdn-and-waf.md), and [network boundaries](/docs/networking/nat-firewalls-and-vpns.md). For long-lived browser connections — polling, streams, and sockets — use [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md). This guide focuses on the interactions between them.

## Evaluate the decision axes together[​](#evaluate-the-decision-axes-together "Direct link to Evaluate the decision axes together")

| Axis                         | Questions that change the design                                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Direction**                | Is traffic inbound, outbound, east-west, administrative, or a mixture? Can any flow take an unintended reverse or direct path?                       |
| **Protocol**                 | Is it HTTP request/response, gRPC, WebSocket, raw TCP, UDP, or several protocols on one listener? Where are connections and messages terminated?     |
| **Policy**                   | Which decisions use user, workload, device, tenant, destination, content, or network inputs? Which component is authoritative?                       |
| **Scale and failure domain** | Is the bottleneck bandwidth, connections, requests, compute, or state? Must a host, zone, region, provider, or control plane be able to fail?        |
| **State**                    | Where do sessions, cache entries, connection pools, rate budgets, certificates, and policy snapshots live? What happens when they expire or diverge? |
| **Trust**                    | Who is trusted with plaintext, identities, keys, and logs at each hop? What is the effect if that component is compromised?                          |
| **Cost**                     | What does each added tier cost to operate safely — latency, on-call, upgrades, failure handling — not only to deploy?                                |
| **Ownership and compliance** | Who changes and debugs each tier? Who can see plaintext, identity, keys, and logs? Are residency and retention requirements different by region?     |

A capability added for one axis often changes another. Central TLS inspection can simplify policy while expanding plaintext access; distributed caching can reduce origin load while increasing invalidation and data-residency work.

## Do not treat the reference chain as mandatory[​](#do-not-treat-the-reference-chain-as-mandatory "Direct link to Do not treat the reference chain as mandatory")

```
Client

   │

   ▼

CDN / WAF

   │

   ▼

API gateway / reverse proxy

   │

   ▼

Load-balanced origins
```

This chain is one possible arrangement. A small application may need only the last two elements, while static content may bypass the gateway entirely. One component can perform several functions, or separate teams may split one function across tiers. The order can also change for internal calls, streaming protocols, and health or administrative endpoints.

Document which tier owns authentication, authorization inputs, rate limits, request-size limits, caching, compression, and error generation. Duplicate enforcement can be intentional defense in depth, but inconsistent identity or budgets create confusing denials and retry amplification. A gateway's coarse scope check never replaces the origin's resource-level authorization.

## Establish the trusted proxy chain[​](#establish-the-trusted-proxy-chain "Direct link to Establish the trusted proxy chain")

Client-supplied `Forwarded`, `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`, and similar headers are assertions, not facts. At the public boundary, remove or overwrite untrusted forwarding headers. Each subsequent proxy should accept them only from a configured trusted peer and add its own observation according to one consistent convention (documented once for the whole chain: which hop overwrites versus appends, list order, and which position the backend reads — tested at every hop, never assumed from a neighboring product's default).

Backends need an explicit trusted-hop or trusted-proxy policy to derive client address, original protocol, and public authority. Do not blindly select the first or last address from a list, and do not let spoofed host/scheme data influence password-reset links, redirects, cache keys, or authorization. Preserve original values only when required and label them as untrusted. The [reverse proxy guide](/docs/networking/reverse-proxies.md#treat-forwarding-metadata-as-untrusted-input) covers forwarded-header handling and client-context preservation in more detail.

## Assign control-plane and data-plane behavior[​](#assign-control-plane-and-data-plane-behavior "Direct link to Assign control-plane and data-plane behavior")

The **data plane** carries live traffic. The **control plane** distributes configuration, policy, identities, routes, and desired state. Name the owner and administrative boundary for each, including emergency changes and audit access.

Define what happens when the control plane is unavailable: whether the data plane continues with last-known-good state, how long cached identities or policies remain valid, and which operations must fail closed. Availability preferences do not justify indefinite use of revoked credentials or unsafe routes. Bound last-known-good use explicitly: cached identities and policies may continue only until their own validity expires, after which affected operations fail closed until the control plane recovers. Test stale configuration, partially applied updates, clock errors, and recovery without assuming every tier fails identically.

## Design independent failure domains[​](#design-independent-failure-domains "Direct link to Design independent failure domains")

Replication helps only when replicas do not share the same unnoticed dependency. Map load-balancer pairs, origin pools, DNS, certificate automation, policy stores, databases, observability, and control-plane endpoints to their host, zone, and regional failure domains.

* Spread data-plane capacity across intended independent domains and reserve overload headroom.
* Keep administrative recovery available when normal identity or traffic systems are impaired.
* Use backpressure, admission control, bounded queues, and load shedding before retries turn overload into collapse.
* Exercise loss of a proxy tier, origin pool, region, policy service, and telemetry backend—not only a single process.
* Test failover with real connection state, DNS caches, and in-flight requests; a standby is not proven until it carries traffic.

Global steering, health-based removal, and regional load distribution are detailed in [load balancing](/docs/networking/load-balancing.md).

## Make health checks and draining agree[​](#make-health-checks-and-draining-agree "Direct link to Make health checks and draining agree")

A health check should answer a specific operational question. Liveness can justify restarting a stuck process; readiness controls whether it should receive new work; a dependency-heavy check can remove every replica at once during a shared backend outage. Keep those decisions separate and protect health endpoints from becoming expensive or unauthenticated information leaks.

During rollout or shutdown, first stop new assignments, then allow existing requests and connections to finish within a bounded drain period. Account for long polling, WebSockets, streams, and queued work — see [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md#keep-intermediaries-from-breaking-long-lived-connections) for reconnect and resync expectations. Removing an address from DNS alone is not prompt draining because clients and intermediaries cache answers and retain connections.

## Budget timeouts and retries across every hop[​](#budget-timeouts-and-retries-across-every-hop "Direct link to Budget timeouts and retries across every hop")

Set an end-to-end deadline for the user operation, then allocate connection, TLS, request-header, response-header, body, idle, and upstream-processing time within it. An inner hop cannot productively use the entire budget after outer hops have already consumed it. Propagate remaining deadline or cancellation where the protocol supports it.

Retries multiply across tiers: three attempts at each of two retrying hops can produce nine origin attempts. Assign retry ownership, cap total attempts, add bounded jitter, and respect server backoff signals. Retry only operations known to be safe, idempotent, or protected by an application-supported idempotency mechanism; a timeout does not prove the upstream did not commit the operation.

Test slow connection establishment, stalled headers, streaming bodies, half-closed connections, exhausted pools, and an origin that accepts work but never completes it. A larger timeout may hide saturation rather than create capacity.

## Observe the whole request path[​](#observe-the-whole-request-path "Direct link to Observe the whole request path")

Combine three views rather than treating one as complete:

| Signal      | Useful measurements                                                                                              | Caution                                                                                      |
| ----------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **Metrics** | Request rate, errors, latency percentiles, saturation, connection/pool use, cache outcome, upstream health       | High-cardinality labels can overwhelm telemetry; aggregate and per-hop timings need context. |
| **Logs**    | Hop, route, status source, upstream outcome, retry/timeout reason, policy decision, and safe request identifiers | URLs, cookies, credentials, personal data, and bodies require minimization or redaction.     |
| **Traces**  | Parent/child timing across application and infrastructure hops                                                   | Sampling and missing spans can hide errors; external trace input is untrusted.               |

`Forwarded` (RFC 7239) carries forwarding elements in requests; `Via` identifies intermediate message handling; `Proxy-Status` (RFC 9209) communicates proxy-generated response and error information. W3C `traceparent` carries distributed trace context. None is an authentication mechanism. Sanitize spoofable inbound values at trust boundaries, validate formats, and define which hops append, replace, or export them.

Trace and proxy metadata can reveal topology, user identifiers, internal hostnames, or sensitive state. Redact unsafe parameters, avoid placing personal data in trace context, restrict telemetry access, and retain a safe correlation ID when possible. Preserve the distinction between the status an origin returned and a status synthesized by an intermediary.

### Use status codes as clues, not hop proof[​](#use-status-codes-as-clues-not-hop-proof "Direct link to Use status codes as clues, not hop proof")

| Status | Standards-based meaning and diagnostic starting point                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ |
| `401`  | Authentication is missing or not accepted; inspect `WWW-Authenticate` and the responsible authority, not merely the UI.        |
| `403`  | The server understood the request but refuses it; check authorization and policy without assuming the user is unauthenticated. |
| `407`  | A forward proxy requires proxy authentication; inspect `Proxy-Authenticate` and the outbound path.                             |
| `429`  | A rate-limit decision applies; inspect the limit dimension and `Retry-After` when present.                                     |
| `502`  | A gateway/proxy received an invalid upstream response or could not obtain a valid one; compare upstream protocol and logs.     |
| `503`  | Temporary unavailability, overload, or maintenance is plausible; inspect admission control and capacity.                       |
| `504`  | A gateway/proxy did not receive a timely upstream response; inspect budgets and slow dependencies.                             |

`499` is **nonstandard**, although some systems use it in logs for a client-closed connection. Confirm implementation-specific meaning before alerting on it. Origins, gateways, clients, and security controls can generate or map errors differently; not every proxy emits these codes, and an edge can replace an origin response.

## Troubleshoot from name resolution to application semantics[​](#troubleshoot-from-name-resolution-to-application-semantics "Direct link to Troubleshoot from name resolution to application semantics")

1. **DNS:** verify the queried name, resolver path, answer type, addresses, TTL, and split-horizon expectations.
2. **TCP/transport:** test route, firewall/NAT policy, listener, connection exhaustion, reset, and timeout at the intended address and port.
3. **TLS:** check SNI, ALPN, certificate chain, hostname, validity time, trust store, key availability, and peer authentication.
4. **HTTP:** verify authority/`Host`, scheme, path normalization, protocol version, headers, authentication, redirects, body framing, and status origin.
5. **Application semantics:** verify the authenticated principal and authorization outcome, the request/response contract (schema, cacheability, idempotency handling), and the business result for a known test operation; a transport- and HTTP-successful response with the wrong principal or payload is a failure at this layer, not a pass.

Repeat the smallest useful test at successive trusted hops and correlate safe request identifiers and timestamps. A direct-origin test can isolate the edge but must not become an unprotected public bypass. Also check UDP-based transports or alternate protocol negotiation when the selected stack uses them rather than assuming every path is TCP-only.

## Test composition-specific security risks[​](#test-composition-specific-security-risks "Direct link to Test composition-specific security risks")

Different HTTP parsers can disagree about message framing, paths, duplicate fields, or protocol downgrade. **Request smuggling** exploits those disagreements to make a frontend and backend see different request boundaries. Reject ambiguous framing, use consistent normalization, keep components maintained, and test frontend/backend pairs together; see RFC 9112 for HTTP/1.1 message syntax and framing.

Also test cache poisoning, direct-origin access, unintended open-proxy behavior, alternate hostnames, untrusted forwarded headers, and inconsistent WebSocket or upgrade handling. A control that is correct in isolation can be bypassed when two tiers decode the same request differently. Cross-check route exposure with the [CDN/origin guidance](/docs/networking/cdn-and-waf.md#protect-the-origin-and-the-delivery-metadata) and [network-boundary guide](/docs/networking/nat-firewalls-and-vpns.md#control-direct-paths-and-egress).

## Roll out configuration and certificates safely[​](#roll-out-configuration-and-certificates-safely "Direct link to Roll out configuration and certificates safely")

Validate configuration structure, referenced resources, resource limits, and policy before distribution. Stage changes through a representative canary, use atomic activation where supported, watch data-plane and business outcomes, and drain replaced instances. Keep rollback configuration compatible with state and schemas already used by the new version; an old binary with an incompatible snapshot is not a reliable rollback.

Inventory certificates, names, chains, private-key custody, renewal ownership, and trust distribution across every TLS leg. Deploy the new chain before retiring the old one, verify SNI-selected certificates and client validation, and rehearse missed renewal and compromised-key response. See [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) and [certificate lifecycle operations](/docs/cryptography/certificates-and-pki/lifecycle.md).

## Follow a repeatable selection process[​](#follow-a-repeatable-selection-process "Direct link to Follow a repeatable selection process")

1. Draw current and required flows, including outbound, administrative, health, and failure paths.
2. State measurable protocol, policy, latency, capacity, availability, residency, and ownership requirements.
3. Identify the minimal existing component that can satisfy each requirement and the cost of making it do so safely.
4. Add a tier only for an unresolved gap; assign its policy, state, telemetry, scaling, and on-call owner.
5. Model parser, trust, retry, cache, and failure interactions across the complete chain.
6. Load-test and fault-test the selected path, including overload and recovery, then document rollback and bypass procedures.
7. Revisit the design after traffic or ownership changes and remove tiers whose original need has disappeared.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Keep a current flow diagram showing every protocol, TLS endpoint, trusted peer, policy decision, state store, and owner.
* Sanitize forwarded and trace metadata at trust boundaries and verify backend client/authority derivation.
* Test independence of failure domains, control-plane loss, readiness, draining, overload, and administrative recovery.
* Allocate one end-to-end deadline and prevent nested retries from multiplying non-idempotent work.
* Correlate metrics, logs, and traces without recording secrets or unnecessary personal data.
* Diagnose DNS, transport, TLS, and HTTP separately; confirm which hop synthesized each response.
* Test request smuggling, normalization differences, cache/direct-origin bypass, and open-proxy behavior.
* Canary configuration with a compatible rollback and rehearse certificate renewal, rotation, and failure.
* Verify that every added component still supplies a needed, owned, observable capability.

## Next[​](#next "Direct link to Next")

* Revisit [Traffic management in web systems](/docs/networking/overview.md) to re-check the request path against the role vocabulary.
* Cross to [Browser ↔ backend authentication](/docs/authentication/browser-backend.md) for the identity flows these traffic layers carry.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [HTTP Semantics — RFC 9110](https://datatracker.ietf.org/doc/html/rfc9110)
* [HTTP/1.1 Message Syntax and Routing — RFC 9112](https://datatracker.ietf.org/doc/html/rfc9112)
* [Forwarded HTTP Extension — RFC 7239](https://datatracker.ietf.org/doc/html/rfc7239)
* [The Proxy-Status HTTP Response Header Field — RFC 9209](https://datatracker.ietf.org/doc/html/rfc9209)
* [W3C Trace Context](https://www.w3.org/TR/trace-context/)
* [NIST SP 800-204 — Security Strategies for Microservices-Based Application Systems](https://csrc.nist.gov/pubs/sp/800/204/final)
