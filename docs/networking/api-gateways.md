# API gateways and API policy

An **API gateway** is an architectural and product category for routing API traffic and applying shared policy. It often combines a reverse proxy, load balancing, credential checks, resource controls, and administration APIs, but implementations differ. The category does not guarantee any particular security property.

*Audience: engineers placing API policy at an edge boundary. Assumes: HTTP APIs and token/session authentication basics from [Browser ↔ backend authentication](/docs/authentication/browser-backend.md); gateway-versus-service ownership is developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/api-gateways).

The term needs two distinctions:

* RFC 9110 uses **gateway** for an HTTP intermediary that presents itself as an origin server while forwarding requests to other servers. An API gateway commonly builds on that role but adds application-facing routing and policy.
* The **Kubernetes Gateway API** is a specific Kubernetes resource model for traffic routing, not a synonym for every API gateway. See [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md).

```
                               optional management plane

                                        │

Client ──► routing + edge policy ──► API service ──► authoritative data/policy

               │                         │

               ├─ credential boundary    ├─ object/tenant/action authorization

               ├─ limits + validation    ├─ business rules and invariants

               └─ protocol handling      └─ domain behavior and audit events
```

A sound design states which decisions the gateway makes, which the service must still make, and how both sides authenticate the boundary between them.

## Route requests without hiding the API contract[​](#route-requests-without-hiding-the-api-contract "Direct link to Route requests without hiding the API contract")

Gateways commonly route by hostname, path, HTTP method or RPC method, and API version. They may also use headers, tenant, client, or deployment cohort when those inputs are authenticated or deliberately treated as untrusted hints.

| Routing concern      | Design requirement                                                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Host and path**    | Define normalization, trailing slashes, encoded characters, overlapping routes, and the external versus upstream target                        |
| **Version**          | Choose an explicit version mechanism and compatibility policy; do not assume every path segment or media type means the same thing across APIs |
| **Tenant or client** | Use only validated identity/context for security-sensitive routing; never let an arbitrary header select another trust domain                  |
| **Release cohort**   | Separate rollout selection from authorization and document fallback, draining, and rollback                                                    |

Avoid letting path rewriting change the meaning of credentials, signatures, cache keys, or authorization checks. If a client signs or proves possession for a method and target, the validation design must preserve the intended external values. Route configuration needs review, testing, and rollback just like application code.

## Establish identity at the correct boundary[​](#establish-identity-at-the-correct-boundary "Direct link to Establish identity at the correct boundary")

A gateway can integrate with an identity provider, validate an access token or session credential, and reject requests before they reach an API. This can centralize coarse checks, but it does not automatically make identity assertions trustworthy to the origin.

Choose and document one of these boundaries:

* **The API remains a credential verifier.** It validates the credential and required context itself; the gateway may add independent edge checks.
* **The gateway is the credential verifier.** The API accepts identity only from an authenticated gateway over a protected channel, using a narrowly defined and integrity-protected context.

Choose gateway-as-verifier only when the gateway is the mandatory path for all traffic to that API and the gateway-to-API channel can itself be authenticated (for example service-to-service authentication or mTLS). If any direct-to-API path exists, or that channel cannot be authenticated, the API must remain the verifier and gateway checks are defense-in-depth only.

If the gateway forwards identity headers, remove client-supplied versions before setting its own. Network location alone is weak context, and direct-origin access must not bypass the decision. For signed-token verification, issuer/audience policy, and sender-constraint considerations, see [application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy).

### Keep authorization authoritative[​](#keep-authorization-authoritative "Direct link to Keep authorization authoritative")

A gateway is well placed for coarse policy such as whether a credential is accepted, a client is enabled for an API, or a token has a broad required scope. It usually lacks the authoritative relationships and current business state needed for the final decision.

Gateway policy is coarse and early; object-level authorization remains authoritative in the service.

| Decision                                 | Suitable policy inputs                                                 | Usually belongs                 |
| ---------------------------------------- | ---------------------------------------------------------------------- | ------------------------------- |
| May this credential call this API class? | Issuer/audience result, client status, route, broad scope              | Gateway and/or API              |
| May this actor perform this action?      | Action, actor, tenant, purpose, current policy                         | Application authorization layer |
| May they act on this particular object?  | Authoritative object state, ownership, relationships, tenant isolation | Service with authoritative data |

Authentication and token validation never replace object-, tenant-, and action-level authorization. Follow the [authorization pipeline after authentication](/docs/authentication/flow-patterns.md#authorization-belongs-after-authentication), including at services behind a gateway.

An **API key** usually identifies an application, integration, or client credential; it does not inherently identify an end user or prove delegated user authority. A design may bind a key to a user or tenant explicitly, but must not infer that relationship from possession alone. Define key scope, ownership, rotation, revocation, and the separate user-identity mechanism where user actions matter.

## Separate rate limits, quotas, and billing[​](#separate-rate-limits-quotas-and-billing "Direct link to Separate rate limits, quotas, and billing")

| Control                    | Question answered                                                            | Typical basis                                               |
| -------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------- |
| **Rate limit**             | Is work arriving faster than the system or client policy permits now?        | Requests, bytes, concurrency, or cost over a short interval |
| **Quota**                  | Has an identity consumed its allowed amount over a defined period or budget? | Operations, data, tokens, compute, or another measured unit |
| **Billing allowance/plan** | What commercial entitlement and charging rule applies?                       | Subscription, contract, usage records, and settlement rules |

Placement follows meaning: rate limiting is runtime enforcement at the gateway or edge, per request; quota is enforced at runtime (gateway or service counters) against allowances defined in the management plane; billing is management-plane metering and settlement built from usage records, never a per-request runtime decision.

These mechanisms can share usage data but should not silently share meaning. Exceeding a short-term rate is not the same as exhausting a monthly quota, and neither proves that a charge was successfully billed. Counting requests alone also misses expensive operations, large payloads, streaming duration, and fan-out.

Specify the identity dimension—IP, key, client, user, tenant, or a combination—and how distributed counters converge. Return protocol-appropriate limit responses and retry guidance. Failover behavior for an unavailable limiter must match the risk: a local bounded fallback, fail-open policy, and fail-closed policy have different abuse and availability consequences.

## Validate inputs and bound their cost[​](#validate-inputs-and-bound-their-cost "Direct link to Validate inputs and bound their cost")

Gateway validation can reject malformed requests before they consume service capacity. Useful bounds include compressed and uncompressed body size, header and URL size, nesting, batch cardinality, upload duration, and content type. Choose limits from protocol and application requirements rather than universal magic numbers.

Schema validation can check structure and declared value constraints. It does not establish object permissions, tenant ownership, business invariants, or whether an operation is currently allowed. Generated schemas and manually maintained gateway rules can drift, so define one contract owner and compatibility tests across gateway and service validation. The owner is the team that publishes the API: the versioned schema lives with the service, and gateway validation rules are generated from it or tested against its contract suite, rather than maintained as a second, independent contract at the edge.

Reject ambiguous parsing deliberately. Differences in duplicate fields, Unicode normalization, numeric ranges, content encoding, or path normalization between gateway and service can create policy bypasses even when each component appears correct in isolation.

## Treat transformation and aggregation as application logic[​](#treat-transformation-and-aggregation-as-application-logic "Direct link to Treat transformation and aggregation as application logic")

Protocol adaptation and request/response transformation can bridge incompatible clients, but every rewrite becomes part of the public contract. Risks include:

* lossy mappings between status codes, metadata, streaming, or error models;
* changed cache keys, conditional requests, signatures, or idempotency behavior;
* incompatible field renaming and hidden default values;
* sensitive data exposed while buffering or logging transformed payloads; and
* business rules implemented as opaque gateway configuration without service tests or ownership.

**Aggregation** combines several backend operations into one response. A **backend-for-frontend (BFF)** is a backend tailored to a particular client experience; it may aggregate, but it also owns client-specific composition and credential boundaries. Neither is a required gateway feature. The [token-vault BFF pattern](/docs/authentication/flow-patterns.md#pattern-2-token-vault-bff-with-local-api-credentials) shows why BFF credential ownership is broader than request composition.

Aggregation needs explicit fan-out limits, deadlines, cancellation, partial-failure semantics, caching, and authorization for every backend operation. A general-purpose gateway plugin is not automatically the right home for domain workflows.

## Distinguish runtime policy from API management[​](#distinguish-runtime-policy-from-api-management "Direct link to Distinguish runtime policy from API management")

**API management** is the broader lifecycle around APIs, not simply another name for the runtime proxy. **Runtime policy** is the per-request enforcement executed in the data path — routing, credential and scope checks, rate limits, validation — while the management plane defines and publishes that policy and lifecycle data for the data path to execute. Depending on organizational needs, it can include:

| Lifecycle area                     | Examples                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------- |
| Discovery and onboarding           | Catalog, documentation, developer portal, ownership, and access requests        |
| Credential and plan administration | Application registration, key workflows, usage plans, and approval policy       |
| Change management                  | Publication, versioning, deprecation, compatibility, and consumer communication |
| Operations and business            | Usage analytics, audit, quotas, and optionally monetization or chargeback       |

Not every API program needs a portal, commercial plans, or monetization. Keep the management plane's administrative credentials and policy publication separate from runtime data-path permissions, and define what happens when the management plane is unavailable.

## Respect each protocol's semantics[​](#respect-each-protocols-semantics "Direct link to Respect each protocol's semantics")

| Protocol style                  | Gateway caveats                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **REST/HTTP APIs**              | Preserve methods, status codes, caching, conditional requests, content types, and idempotency; do not reduce every result to a generic success or failure                |
| **GraphQL**                     | One HTTP response can contain multiple operation results and errors; request count is a weak cost model, and object/field authorization remains application policy       |
| **gRPC and streaming RPCs**     | Account for metadata, deadlines, flow control, long-lived streams, and protocol status details rather than assuming short HTTP request/response exchanges                |
| **Event and asynchronous APIs** | Delivery acknowledgement, duplicates, ordering, retry, and dead-letter behavior replace simple synchronous status semantics; an HTTP accepted response is not completion |

A policy engine built only for unary HTTP calls can miss work performed after headers are sent or after an asynchronous request is accepted. Define where protocol-specific policy runs and how operators observe the full operation lifecycle.

## Preserve errors, secrets, and evidence[​](#preserve-errors-secrets-and-evidence "Direct link to Preserve errors, secrets, and evidence")

Do not collapse every upstream failure into the same status or return success merely because the gateway completed its own work. Distinguish malformed requests, failed authentication, denied authorization, throttling, upstream invalid responses, overload, and timeouts according to the API's protocol contract. HTTP clients rely on distinctions among `401`, `403`, `429`, `502`, `503`, and `504`; do not replace them indiscriminately with `200` or `500`. Supply authentication challenges and retry metadata when the applicable standard requires or permits them.

Where appropriate, use a standard machine-readable problem format without exposing stack traces, internal hosts, credentials, or policy secrets. Telemetry should answer which route and policy acted, which upstream was selected, how long each stage took, and why a request failed. It should not become a credential archive:

* redact authorization headers, cookies, API keys, session handles, and sensitive query parameters;
* treat request and response bodies as potentially sensitive rather than logging them by default;
* keep gateway-to-service credentials separate, least-privileged, rotated, and out of configuration dumps; and
* validate client-supplied correlation identifiers while preserving trustworthy trace context across proxy hops.

A generated request ID aids correlation but does not prove identity or authorize support staff to inspect payloads.

## Prevent bypass and choose failure behavior[​](#prevent-bypass-and-choose-failure-behavior "Direct link to Prevent bypass and choose failure behavior")

If policy is mandatory at the gateway, origins must reject untrusted direct traffic. Enforce that with network policy and service authentication, not an obscure hostname or an easily spoofed header. Cover alternate addresses, administrative endpoints, health routes, and service-to-service paths. Restrict the gateway administration plane independently.

| Dependency failure                                 | Fail-open effect                                 | Fail-closed effect                                              |
| -------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| Authentication or authorization policy unavailable | Unverified requests may cross a trust boundary   | Protected operations become unavailable                         |
| Rate-limit state unavailable                       | Abuse or overload controls may weaken            | Legitimate traffic may be rejected or constrained by a fallback |
| Analytics unavailable                              | Usage visibility or billing evidence may be lost | Traffic may stop for a nonessential data-path dependency        |
| Mandatory audit sink unavailable                   | Activity proceeds without required evidence      | Operations stop to preserve the audit requirement               |

There is no universal choice. Classify each policy as mandatory, degradable, or observational; bound cached-policy age and local fallbacks; alert on degraded enforcement; and test the behavior. Fail-closed authentication must not become indefinite reliance on stale identity data.

## Place gateways alongside proxies, ingress, and meshes[​](#place-gateways-alongside-proxies-ingress-and-meshes "Direct link to Place gateways alongside proxies, ingress, and meshes")

| Component                                           | Primary scope                                                            | Overlap to manage                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Reverse proxy / load balancer**                   | Forwarding, termination, routing, resilience, and endpoint selection     | An API gateway often includes these capabilities; see [reverse proxies](/docs/networking/reverse-proxies.md) and [load balancing](/docs/networking/load-balancing.md) |
| **Kubernetes ingress / Gateway API implementation** | Kubernetes-oriented entry and routing configuration                      | May expose APIs and policies, but the resource model does not replace application authorization                                                                       |
| **Service mesh**                                    | Service-to-service connectivity, identity, telemetry, and traffic policy | Overlaps in routing, retries, and security; avoid conflicting edge and east-west policy                                                                               |
| **BFF or domain service**                           | Client-specific composition and business behavior                        | May sit behind or incorporate a gateway rather than becoming a universal shared proxy                                                                                 |

A [service mesh](/docs/networking/service-mesh.md) is not automatically an external developer-facing gateway, and an API gateway is not automatically a complete mesh. Draw the enforcement points for ingress, east-west traffic, authorization, retries, and telemetry so no team assumes another layer owns a control.

## When not to add a gateway[​](#when-not-to-add-a-gateway "Direct link to When not to add a gateway")

Avoid adding one merely to check an architectural box. A single service with few clients, an existing reverse proxy that already meets routing needs, or a team unable to operate another control plane may be better served by a simpler boundary. Libraries or service-owned policy can be appropriate when policies are genuinely local.

A gateway adds latency and failure modes, privileged credentials, configuration rollout, observability, and upgrade work. It is most useful when shared routing and policy solve a real duplication or governance problem without displacing authoritative application decisions. Do not deploy it to conceal direct-origin bypass or postpone repairing service authorization.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Inventory routes, owners, clients, protocol styles, versions, and the policy enforced at every hop.
* Test host/path normalization, rewrites, version negotiation, route precedence, rollback, and signed request targets.
* Document the token/session validation boundary and protect gateway-issued identity context from spoofing.
* Enforce object-, tenant-, and action-level authorization with authoritative service data.
* Distinguish API-key identity from user identity and define rotation, revocation, and delegated-access behavior.
* Separate rate limits, quotas, and billing semantics; test distributed counters and limiter failure behavior.
* Bound parsing and buffering costs and test gateway/service agreement on ambiguous input.
* Review transformations and aggregation for contract drift, fan-out, partial failure, authorization, and sensitive-data exposure.
* Exercise REST/HTTP, GraphQL, streaming RPC, and asynchronous error and retry semantics where applicable.
* Redact credentials and sensitive payloads from logs, traces, analytics, support tools, and administrative exports.
* Block direct-origin and alternate-path bypass, including management and health endpoints where required.
* Decide fail-open versus fail-closed behavior per policy and rehearse dependency and management-plane outages.
* Reconcile gateway, ingress, mesh, and service retry, timeout, routing, and observability policies.
* Test removal or bypass of the gateway as a failure exercise; mandatory controls should not silently disappear.

## Next[​](#next "Direct link to Next")

* Continue to [Kubernetes Services and Service types](/docs/networking/kubernetes-services.md) for the stable in-cluster front doors gateway routing targets, then to [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md) for the cluster-entry specialization.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [NIST SP 800-204 — Security Strategies for Microservices-based Application Systems](https://csrc.nist.gov/pubs/sp/800/204/final)
* [OWASP API Security Top 10 — 2023](https://api-security.owasp.org/editions/2023/en/0x11-t10/)
* [HTTP Semantics — RFC 9110](https://datatracker.ietf.org/doc/html/rfc9110)
* [Additional HTTP Status Codes — RFC 6585](https://datatracker.ietf.org/doc/html/rfc6585)
* [HTTP Problem Details — RFC 9457](https://datatracker.ietf.org/doc/html/rfc9457)
* [W3C Trace Context](https://www.w3.org/TR/trace-context/)
