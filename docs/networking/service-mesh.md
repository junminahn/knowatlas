# Service mesh architecture

A **service mesh** is service-networking infrastructure that mediates communication and centrally manages concerns such as discovery, routing, workload identity, security policy, resilience, and telemetry. It moves some functions out of individual application libraries into a data plane controlled as a fleet.

*Audience: engineers evaluating workload-to-workload infrastructure. Assumes: a reverse-proxy/load-balancer entry path exists; proxy placement and failure domains are developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/service-mesh).

A mesh primarily handles **east-west traffic** between services. Its ingress and egress gateways may also handle north-south traffic, but those gateways do not make every external request part of an internal service-to-service policy domain.

A mesh is not just a sidecar container, and installing one does not automatically create zero trust. Security depends on the actual enforcement points, credential custody, policy defaults, application authorization, administrative access, and whether any traffic can bypass mediation.

## Separate the data plane from the control plane[​](#separate-the-data-plane-from-the-control-plane "Direct link to Separate the data plane from the control plane")

The **data plane** forwards or terminates traffic. Its proxies can apply L4 and L7 routing, load balancing, mTLS, authorization checks, timeouts, retries, and telemetry. The **control plane** translates operator intent and registry state into data-plane configuration and may coordinate workload identity.

```
                         Administrative policy

                                   │

                                   ▼

                    ┌──────────────────────────┐

                    │       Control plane      │

                    │ config • discovery • PKI │

                    └─────────────┬────────────┘

                                  │ protected updates

                 ┌────────────────┴────────────────┐

                 ▼                                 ▼

        ┌─────────────────┐               ┌─────────────────┐

        │ Data-plane proxy│   mediated    │ Data-plane proxy│

        │       A         │ ════════════▶ │       B         │

        └────────▲────────┘   request     └────────┬────────┘

                 │                                 ▼

        ┌────────┴────────┐               ┌─────────────────┐

        │    Service A    │               │    Service B    │

        └─────────────────┘               └─────────────────┘
```

The control plane normally does not relay every application request. It consumes service-registry and endpoint information, validates and distributes configuration, exposes administrative interfaces, and integrates with certificate issuance and rotation. Those functions have different availability and security requirements.

Compromise of a control plane can redirect or intercept many workloads, so protect its API, credentials, software supply chain, audit trail, and signing or distribution channels as high-value infrastructure. Data-plane administrative endpoints need equivalent care.

## Compare proxy placement models[​](#compare-proxy-placement-models "Direct link to Compare proxy placement models")

NIST SP 800-233 analyzes service mesh proxy models through their threat profiles rather than declaring one universally best. The useful comparison is where mediation occurs, which identities and tenants share a proxy, and what happens when that component fails.

Where the proxy sits — per workload, per node, or remote — determines identity scope and failure domain.

| Model                                                | Potential advantages                                                                                                           | Security, failure, and resource tradeoffs                                                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Per-service instance, often a sidecar**            | Narrow workload association; fine-grained identity and policy; proxy failure can be localized                                  | Many proxy instances consume CPU and memory; rollout, startup ordering, and version management scale with workloads; co-location still requires protection against local bypass |
| **Per-node or otherwise shared local proxy**         | Fewer proxy instances and centralized node-level mediation; can reduce per-workload overhead                                   | A shared proxy and its credentials form a larger security and failure domain; tenant isolation, resource contention, and all local traffic paths need scrutiny                  |
| **Remote or shared proxy, one sidecarless approach** | Little or no per-workload proxy footprint; can mediate workloads where injection is impractical; shared capacity can be pooled | Extra network hops and a potentially broad blast radius; the workload-to-proxy trust path, tenant isolation, scaling, and availability become critical                          |

“Sidecarless” describes workload packaging, not the absence of an enforcement component. Identify exactly which proxy or other mechanism terminates connections, holds credentials, emits telemetry, and enforces policy. Shared does not always mean less secure, and per-workload does not always mean isolated; implementation details and threat models decide the outcome.

## Distinguish discovery, routing, and load balancing[​](#distinguish-discovery-routing-and-load-balancing "Direct link to Distinguish discovery, routing, and load balancing")

These functions cooperate but answer different questions:

| Function              | Question                                                            | Typical inputs and failure concerns                                                |
| --------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Service discovery** | Which endpoints currently represent this logical service?           | Registry and health metadata; stale or incomplete endpoint updates                 |
| **Routing**           | Which service, version, or destination should receive this request? | Host, path, headers, protocol, method, weights, locality, and policy               |
| **Load balancing**    | Which eligible endpoint should receive this connection or request?  | Endpoint health, locality, load signals, connection state, and balancing algorithm |

A DNS answer or registry record is not an L7 route. A proxy may discover endpoints through an existing platform registry rather than operate a registry itself. It can route one logical request to a service version and then load-balance among that version's endpoints.

Design behavior for stale discovery, partially healthy endpoints, long-lived connections, and updates that arrive at different proxies at different times. Removing an endpoint from discovery does not necessarily drain its established connections immediately.

## Treat mTLS as an identity building block[​](#treat-mtls-as-an-identity-building-block "Direct link to Treat mTLS as an identity building block")

Mesh mTLS can authenticate the two mediated peers and protect their network hop. A certificate or other credential represents a workload identity that policy can use, rather than relying only on a mutable IP address. Enrollment must bind that identity to the intended workload and trust domain.

Certificate validation, service identity, and key possession still follow PKI rules; see [Certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md). Rotation, rekeying, revocation, and trust-anchor changes need repeatable operations; see [Certificate lifecycle and PKI operations](/docs/cryptography/certificates-and-pki/lifecycle.md).

The certificate identifies the peer represented by the proxy, not automatically the human user or every application principal. If the proxy terminates mTLS and forwards plaintext on a local channel, that channel and the proxy's assertion of identity become part of the trust boundary. Short certificate lifetimes reduce exposure but do not repair weak enrollment or stolen keys.

Zero trust additionally requires least-privilege policy, strong enrollment, complete mediation, continuous monitoring, and protection against compromised workloads and administrators. A permissive authorization policy over mTLS can faithfully authenticate callers while allowing far too much.

## Separate authentication from authorization[​](#separate-authentication-from-authorization "Direct link to Separate authentication from authorization")

**Authentication** establishes which workload, proxy, device, or user is making a request. **Authorization** decides whether that principal may perform a specific operation under current policy. mTLS can provide peer authentication; it does not by itself authorize an RPC, HTTP method, data record, or administrative action.

Define the principal used at each layer. A workload credential can identify the calling service while a separately validated token identifies the end user. Propagating a user header without verifying its source only creates spoofable metadata. Token audiences, scopes, expiry, and service-to-service delegation remain application or identity-system concerns.

Authorization can run at proxies and in applications. Proxy policy is useful for consistent coarse-grained reachability, while application code often owns object-level and business decisions. Document which layer denies each action and test deny cases, not just successful authenticated calls.

## Build consistent, bounded telemetry[​](#build-consistent-bounded-telemetry "Direct link to Build consistent, bounded telemetry")

L4 telemetry describes connections, bytes, durations, transport failures, and TLS outcomes. L7 telemetry can add requests, response status, methods, routes, latency, and retry attempts, but only for protocols the data plane understands. Encrypted passthrough does not expose application responses to an intermediary merely because it is part of a mesh.

Standardize service and workload names, route templates, status classification, histogram boundaries, and time synchronization across applications, mesh proxies, and gateways. Otherwise dashboards count different events and latency percentiles cannot be compared safely.

Inbound and outbound proxies can observe the same logical call twice. Decide whether a dashboard measures attempts or end-to-end requests, and make retries visible rather than accidentally multiplying success and error totals. Correlate proxy spans with application traces through deliberate context propagation and sampling policy.

Control **cardinality** from the start. Do not use raw user IDs, session IDs, arbitrary URLs, full query strings, or unbounded error messages as metric labels. Aggregate by bounded route and service dimensions, keep detailed investigation in sampled traces or protected logs, and redact credentials and sensitive payloads.

## Assign resilience policy ownership[​](#assign-resilience-policy-ownership "Direct link to Assign resilience policy ownership")

Retries, timeouts, and circuit breaking interact across the client library, application, mesh, ingress gateway, and external load balancer. No layer should enable them invisibly without an end-to-end budget.

| Mechanism                                 | Purpose                                                            | Ownership and design checks                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| **Deadline or timeout**                   | Bound waiting and release resources                                | Distinguish an overall request deadline from per-attempt timeouts; propagate cancellation where supported     |
| **Retry**                                 | Recover from selected transient failures                           | Application semantics determine safety; limit attempts and use exponential backoff, jitter, and retry budgets |
| **Circuit breaking or concurrency limit** | Shed load or fail fast when a dependency is unhealthy or saturated | Set thresholds from capacity and SLOs; distinguish this from temporary endpoint ejection                      |
| **Outlier or passive health detection**   | Temporarily avoid endpoints returning failures                     | Coordinate with active health checks, recovery probes, and small endpoint pools                               |

Nested retries multiply work: three attempts at each of two layers can produce nine downstream attempts, and an ingress retry can multiply them again. Assign one primary retry owner per call path and disable or explicitly budget other layers. Retrying non-idempotent operations can duplicate writes; use idempotency mechanisms and transactional design where the application supports them.

A mesh timeout that exceeds the caller's deadline wastes work after the response is no longer useful. Resilience features can improve availability, but they can also conceal defects and turn overload into a retry storm. Test slow dependencies and partial failures, not only clean connection refusals.

## Compare mesh, ingress, and API gateways[​](#compare-mesh-ingress-and-api-gateways "Direct link to Compare mesh, ingress, and API gateways")

| Component                         | Usual traffic and focus                                                                           | Boundary to remember                                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Service mesh**                  | East-west service connectivity, workload identity, routing, policy, and telemetry                 | Its ingress and egress gateways can participate without replacing all edge or application policy |
| **Ingress or gateway data plane** | North-south exposure, virtual hosts, paths, TLS, and backend routing                              | It may also perform retries and authentication that interact with mesh policy                    |
| **API gateway product**           | Application API exposure plus functions such as quotas, keys, transformation, or lifecycle policy | API management is broader than the Kubernetes Gateway API resource model                         |

The same product may fill several roles, but ownership still needs to be explicit. For the Kubernetes resource model and terminology, see [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md).

The practical difference is scope: an ingress or gateway mediates calls arriving from outside at the perimeter, while a mesh mediates calls services make to **each other** inside the system. Perimeter mediation alone does not identify east-west callers, apply per-service identity policy, or produce consistent service-to-service telemetry — filling those gaps fleet-wide is the mesh's reason to exist.

## Choose egress controls deliberately[​](#choose-egress-controls-deliberately "Direct link to Choose egress controls deliberately")

An **egress gateway** is a controlled exit point for selected mesh traffic. It can apply destination routing, workload-aware policy, TLS origination, and consistent telemetry. **A forward proxy** accepts explicitly proxied outbound requests, often using HTTP proxy semantics or `CONNECT`, and applies destination policy. **NAT** translates addresses and ports without inherently understanding application identity or intent.

These functions can be combined, but they are not synonyms. An egress gateway does not automatically support arbitrary forward-proxy protocols, and NAT does not authenticate a workload. An application can ignore an intended exit unless routing and network controls make that path mandatory.

Inventory direct outbound routes, alternate namespaces, host networking, unresolved external DNS names, and non-HTTP protocols. Define whether denied egress fails closed, which team can add destinations, and how external certificate validation works when a gateway originates or re-encrypts TLS.

## Plan for control-plane failure[​](#plan-for-control-plane-failure "Direct link to Plan for control-plane failure")

Do not assume a universal result when the control plane becomes unavailable. Existing data-plane proxies may continue with their last valid configuration, but behavior depends on the implementation, caches, policy, credential lifetime, and whether a proxy or workload restarts.

Evaluate independent failures:

* **Configuration distribution:** new routes and policies stop converging while old state may remain active.
* **Discovery updates:** endpoints change but proxies retain stale membership or health information.
* **Identity issuance and rotation:** existing credentials may work temporarily; new workloads may be unable to join, and expiry can turn a prolonged outage into traffic failure.
* **Telemetry export:** buffering, dropped data, and resource pressure differ from forwarding behavior.
* **Authorization dependencies:** local cached decisions and remote policy services may fail differently, open or closed according to explicit policy.

Test partitions as well as process crashes, including new workload startup, proxy restart, certificate expiry, recovery after a long partition, and a backlog of configuration updates. A surviving request path is not proof that the system can remain unchanged indefinitely, and an outage is not proof that every proxy must stop immediately.

## Migrate gradually and close bypass paths[​](#migrate-gradually-and-close-bypass-paths "Direct link to Migrate gradually and close bypass paths")

Start with an inventory of service dependencies, protocols, identity requirements, deadlines, retry behavior, and baseline latency and error rates. Introduce the control plane and a small low-risk cohort, then compare mediated and unmediated behavior before expanding. Set pass and rollback criteria from those baselines and your own latency/error budgets for the cohort; there is no universal overhead threshold, because acceptable cost depends on each service's objectives.

A safe migration commonly uses these stages:

1. Establish ownership, supported protocols, rollback criteria, and baseline telemetry.
2. Enroll a cohort without enforcing restrictive policy; verify both inbound and outbound capture.
3. Reconcile application and mesh timeouts, retries, tracing, health checks, and startup behavior.
4. Add identity and policy in an observing or permissive mode where available, and investigate unexpected traffic.
5. Enforce narrow authorization and mTLS requirements only after coverage and recovery are proven.
6. Expand by cohort while retaining a tested way to restore the previous request path.

Mixed meshed and unmeshed periods need explicit interoperability policy. Direct Pod or IP access, excluded ports, host-network workloads, loopback paths, batch jobs, and external clients can bypass assumptions. Use network controls where bypass prevention is a security requirement rather than relying solely on voluntary proxy injection.

Plan ongoing upgrades as carefully as initial adoption. Test control-plane and data-plane version skew, configuration compatibility, connection draining, rollback, and a representative sample of every protocol in use.

## Account for operational cost[​](#account-for-operational-cost "Direct link to Account for operational cost")

A mesh adds proxy CPU and memory, possible latency and connection overhead, configuration state, certificates, telemetry volume, upgrades, incident surfaces, and specialist knowledge. Shared models shift rather than erase these costs. High-cardinality telemetry and synchronization across large fleets can dominate expectations based on a small demonstration.

The benefit may still be substantial when many teams need consistent identity, policy, routing, and observability without maintaining separate libraries. Measure that benefit against platform capabilities already in place and include on-call effort, debugging time, capacity reserves, and control-plane recovery in the calculation.

## Recognize when a mesh is unnecessary[​](#recognize-when-a-mesh-is-unnecessary "Direct link to Recognize when a mesh is unnecessary")

A mesh may be unnecessary for a small number of stable services with simple routing, for a platform that already supplies the required identity and telemetry, or for a team unable to operate another critical distributed system safely. Strict resource or latency constraints can also favor a simpler design after measurement.

If the only requirement is external HTTP routing and TLS, an ingress or gateway may be enough. If the requirement is one outbound firewall path, a controlled egress proxy and network policy may be simpler. Declining a mesh does not remove the need for authenticated communication, authorization, secure deployment, observability, and sensible timeouts.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Document the mediated traffic scope, trust domains, protocol support, and every intentional bypass.
* Choose a proxy placement model from threat, isolation, failure, and resource analysis rather than labels.
* Protect control-plane administration, enrollment, data-plane administration, and configuration supply chains.
* Define workload and user identities separately; test authentication and authorization deny paths.
* Establish certificate rotation, trust rollover, revocation response, and behavior during identity outages.
* Assign owners for deadlines, retries, circuit breaking, health checks, and idempotency across every layer.
* Standardize L4/L7 telemetry semantics, avoid double counting, and enforce cardinality and redaction budgets.
* Distinguish ingress, API gateway, mesh, egress gateway, forward proxy, and NAT responsibilities.
* Test stale discovery, partial endpoint health, long-lived connections, and configuration convergence.
* Exercise control-plane partitions, proxy restarts, new workload startup, credential expiry, and recovery.
* Migrate by cohort with baseline measurements, interoperable mixed-mode policy, and tested rollback.
* Budget proxy capacity, control-plane capacity, telemetry storage, upgrade effort, and on-call expertise.
* Verify that network controls prevent security-sensitive bypass rather than assuming complete capture.
* Reassess periodically whether the mesh's measured benefits justify its operational cost.

## Next[​](#next "Direct link to Next")

* Continue to [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) for the north-south edge layers a mesh does not replace.

## Primary sources and further reading[​](#primary-sources-and-further-reading "Direct link to Primary sources and further reading")

* [NIST SP 800-233: Service Mesh Proxy Models for Cloud-Native Applications (final)](https://csrc.nist.gov/pubs/sp/800/233/final)
* [NIST SP 800-204: Security Strategies for Microservices-based Application Systems](https://csrc.nist.gov/pubs/sp/800/204/final)
* [NIST SP 800-204C: Implementation of DevSecOps for a Microservices-based Application with Service Mesh](https://csrc.nist.gov/pubs/sp/800/204/c/final)
