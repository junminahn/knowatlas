# CDNs, WAFs, and edge delivery

A **content delivery network (CDN)** distributes delivery through caches and network paths near users. It commonly acts as a reverse proxy for the public origin, but caching, proxying, security inspection, and request routing are separate capabilities. Enable only those whose behavior and failure modes the application can support.

*Audience: engineers designing edge delivery and inspection. Assumes: basic HTTP caching concepts; cache tiers, web application firewall (WAF) placement, and origin protection are developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/cdn-and-waf).

## Map the delivery path[​](#map-the-delivery-path "Direct link to Map the delivery path")

Each cache tier can satisfy, revalidate, or pass a request onward — a miss at one tier need not reach the origin.

| Term                               | Role                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------- |
| **PoP (point of presence) / edge** | A deployment location that accepts client traffic and may cache, inspect, or execute logic. |
| **Origin**                         | The authoritative service or storage from which the CDN retrieves content.                  |
| **Origin shield**                  | An optional intermediate cache that concentrates misses before they reach the origin.       |
| **Cache hit**                      | A reusable stored response satisfies the request under the cache's policy.                  |
| **Cache miss**                     | The cache has no acceptable reusable response and must fetch or generate one.               |

In text form: a client may first satisfy a request from its private browser cache; on a miss the PoP serves a hit or, on its own miss, consults the origin shield if configured and otherwise the origin; the origin response travels back and may be stored at each tier under that response's policy. Concurrent misses for the same key may be collapsed into one upstream fetch where sharing rules allow.

A shield can reduce origin traffic when many PoPs miss the same object, but adds another cache, policy boundary, and source of stale data. A miss is not necessarily an origin request: another tier may satisfy it. Misses caused by revalidation also differ from full response transfers.

When CDN or intermediary tiers are chained, prevent forwarding loops and preserve diagnostics. RFC 8586's `CDN-Loop` field provides a CDN-specific loop-prevention mechanism.

When several requests miss the same object concurrently, **request collapsing** can let one origin fetch supply the waiting requests. This reduces stampedes (many concurrent origin fetches for one suddenly popular object) but requires compatible cache keys and response-sharing rules. It is not universal, and personalized responses must not be collapsed across users.

## Make HTTP caching an explicit contract[​](#make-http-caching-an-explicit-contract "Direct link to Make HTTP caching an explicit contract")

[RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111) defines shared and private cache behavior. A browser cache is private to a user agent; a CDN is normally a shared cache. The following table describes **response** directives, not a universal configuration syntax:

| Directive          | Required meaning and design consequence                                                                                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `no-store`         | Do not store this response or its eliciting request. It is the strongest ordinary response choice for sensitive data, but is not a secure-erasure mechanism for existing copies, logs, or client history. |
| `private`          | A shared cache must not store the response; a private cache may. It does not encrypt the response or make it private from the browser user.                                                               |
| `public`           | Allows any cache to store a response even when it would otherwise be non-cacheable or private-only, subject to other directives. It does not declare the data safe to share.                              |
| `max-age=N`        | Sets a freshness lifetime of `N` seconds, evaluated against the response's current age. Once stale, reuse depends on validation and staleness policy.                                                     |
| `s-maxage=N`       | Overrides `max-age` and `Expires` freshness for shared caches and implies `proxy-revalidate` there. Private caches ignore it.                                                                             |
| `no-cache`         | Storage is allowed, but the cache must successfully validate with the origin before reuse. It does **not** mean “do not store.”                                                                           |
| `must-revalidate`  | Once the stored response is stale, it must not be reused until the cache has successfully revalidated it with the origin. Storage is allowed; stale reuse is not.                                         |
| `proxy-revalidate` | The shared-cache counterpart of `must-revalidate`: applies to shared (proxy/CDN) caches, while private caches may ignore it.                                                                              |

Request directives are different: request `no-cache` requires successful validation before a stored response is reused, while request `no-store` asks caches not to store any part of that request or its response. Neither client directive is a reliable administrative purge of every cache; request `no-store` does not prevent satisfaction from an already stored response.

Freshness **validators** are the response headers the origin provides for conditional revalidation — principally `ETag` and `Last-Modified`. The origin sets response directives and validators; CDN configuration may supplement them (for example forcing a minimum TTL) only under a documented contract, and must never broaden a `private` or `no-store` response into shared-cache storage.

Do not replace these semantics with shorthand such as “`no-cache` disables caching” or “`private` prevents downloads.” Test browser, CDN, shield, and any downstream intermediary independently.

### Cache keys and authenticated responses[​](#cache-keys-and-authenticated-responses "Direct link to Cache keys and authenticated responses")

A cache key identifies which requests may share a stored response. The target URI and method are primary inputs for common HTTP caching; `Vary` names request fields that must also match when selecting a response. A CDN may additionally normalize query parameters, compression variants, or other dimensions according to its documented policy.

* Ensure every response-shaping input is either represented in the key or cannot change the shared representation.
* Treat `Vary: Accept-Encoding`, language negotiation, and content negotiation as part of correctness, not optimization.
* Avoid high-cardinality keys such as arbitrary cookies unless the resulting hit ratio and resource use are intentional.
* Confirm that query ordering, ignored parameters, header normalization, and path normalization agree with origin behavior.
* Do not assume `Authorization` or `Cookie` is automatically included in a shared cache's key.

A shared cache must not reuse a response to a request carrying `Authorization` for other requests unless the response explicitly permits it with `must-revalidate`, `public`, or `s-maxage`. Those directives are permission to consider shared caching, not proof that sharing is safe. A user-specific response cached under only its URL can leak across users.

Cookies are **not** a universal cache switch. A request `Cookie` or response `Set-Cookie` does not inherently prohibit HTTP caching, and products differ in their default handling. Set explicit response directives and key behavior; never rely on a cookie's presence to protect a personalized response.

### Choose an invalidation strategy[​](#choose-an-invalidation-strategy "Direct link to Choose an invalidation strategy")

| Strategy                 | Strength                                             | Constraint                                                                                        |
| ------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Short freshness lifetime | Bounds normal reuse without immediate origin contact | Old content can remain visible until expiry; traffic rises as lifetime falls.                     |
| Conditional validation   | Reuses unchanged payloads after an origin check      | Requires origin work and an availability path for stale content.                                  |
| Purge / invalidation     | Targets an emergency or event-driven change          | Propagation, wildcard scope, rate limits, and acknowledgement vary; downstream caches may remain. |
| Versioned URLs           | Gives each immutable representation a new key        | References must change together; old objects are not necessarily erased.                          |
| Serve stale under policy | Can hide origin latency or some outages              | May expose obsolete authorization or content decisions if used indiscriminately.                  |

Version public assets with content-derived names where practical. Keep HTML or manifests that select those assets under a shorter, validated policy. Reserve broad purges for exceptional changes, and define for each data class whether **stale-on-error** (serve the stored stale response when origin validation or fetch fails) or **stale-while-revalidate** (serve stale immediately while refreshing asynchronously in the background) is acceptable.

## Write and test a route-level cache contract[​](#write-and-test-a-route-level-cache-contract "Direct link to Write and test a route-level cache contract")

A cache contract lets the origin and edge make compatible decisions. Starting points below still require adjustment for the actual representation and threat model:

| Route class                      | Starting policy                                                                      | Essential test                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Versioned public asset           | Explicit shared freshness with a versioned URL                                       | A new version cannot reuse the old representation; ignored query inputs do not alter content. |
| Shared public API response       | Explicit shared freshness and complete variant key                                   | Two entitled audiences never receive one another's representation.                            |
| User-specific browser response   | `private` when browser reuse is useful, or `no-store` when storage is not acceptable | The shared tiers do not store or reuse the response across identities.                        |
| Sensitive transaction or secret  | Usually `no-store`, with URL and telemetry minimization                              | No reusable cache entry is created, and debug/log redaction does not expose the secret.       |
| Error and policy-denial response | Deliberate directive rather than an accidental default                               | A transient denial, redirect, or error cannot become a long-lived shared success key.         |

Record the expected cache status at the browser, edge, shield, and origin. Hit ratio alone is not a success metric: segment it by route and response class, and pair it with byte savings, origin work, revalidation, collapsing, staleness, and correctness incidents.

Exercise first request, fresh hit, stale validation, changed representation, purge propagation, origin outage, and simultaneous cold misses. Include two users, two tenants where relevant, compressed and uncompressed variants, and an authorization change before the cached object's normal expiry.

## Prevent cache-assisted data exposure[​](#prevent-cache-assisted-data-exposure "Direct link to Prevent cache-assisted data exposure")

Cache defects often arise from two systems assigning different meanings to the same request:

* **Personalized data leakage:** authentication, tenancy, locale, or feature entitlements affect a response but are absent from its sharing policy.
* **Cache poisoning:** an unkeyed header, host value, scheme, path, or parameter changes a response that is later served under another request's key — for example when a multi-tenant cache key omits host or scheme, one tenant's response can be served to another tenant's name.
* **Normalization disagreement:** the cache and origin decode paths, duplicate fields, or query parameters differently, causing an unsafe object to occupy a benign-looking key.
* **Deceptive caching:** error, redirect, or partial responses become reusable beyond their intended audience.

Prefer deny-by-default caching for authenticated and dynamic responses. Fuzz duplicate and unusual request inputs in a test environment, verify that error responses have suitable cache policy, and monitor cache status alongside status code and audience. A purge removes a poisoned object; it does not fix the disagreement that created it.

**Dynamic acceleration does not imply caching.** Connection reuse, protocol optimization, and improved network paths can accelerate uncacheable API traffic while leaving every response `no-store` or `private`. Evaluate acceleration and cache correctness separately.

## Separate edge security capabilities[​](#separate-edge-security-capabilities "Direct link to Separate edge security capabilities")

| Capability                         | Primary question                                                               | What it does not replace                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| **Web application firewall (WAF)** | Does this HTTP message match an allow/deny or inspection policy?               | Secure design, patching, authentication, and object-level authorization. |
| **DDoS protection**                | Can the service absorb, filter, or shed hostile traffic at the relevant layer? | Ordinary capacity planning and application abuse controls.               |
| **Bot management**                 | Is this client automated, and how should automation be treated?                | Per-action authorization and fraud investigation.                        |
| **Rate limiting**                  | Has an identity, address, token, route, or other dimension exceeded a budget?  | Detection of distributed, low-rate, or permitted-but-abusive behavior.   |

A WAF can inspect URLs, headers, bodies, and protocol behavior when it can see plaintext HTTP. **Virtual patching** uses such an external rule to reduce exposure to a known weakness before or while the origin is fixed. It is a temporary risk-reduction layer with false positives and bypass potential, not a substitute for a secure-code change and regression test.

DDoS work spans different problems: packet/connection floods can exhaust network or state capacity, while HTTP floods can exhaust application resources even at modest bandwidth. A WAF rule alone cannot provide upstream network capacity. Bot classification and rate limits likewise need tuning by route and business action; credential stuffing, inventory hoarding, scraping, and transaction fraud do not share one threshold.

An **application delivery controller (ADC)** is an umbrella category that may combine load balancing, reverse proxying, TLS termination, caching, and security functions. **Edge compute** runs application logic at distributed locations. Neither label guarantees a particular cache key, security policy, data location, or failure mode; inspect the enabled behavior. Global traffic steering and regional failover are covered in [load balancing](/docs/networking/load-balancing.md).

## Protect the origin and the delivery metadata[​](#protect-the-origin-and-the-delivery-metadata "Direct link to Protect the origin and the delivery metadata")

If clients can reach the origin directly, they may bypass WAF, rate-limit, and cache policy. Restrict origin ingress to intended edge paths, authenticate edge-to-origin requests where appropriate, and protect alternate hostnames, admin interfaces, test environments, and old DNS records. Network allowlisting alone is not application authorization.

Use validated TLS on both client-to-edge and edge-to-origin legs when confidentiality and peer authentication are required. Termination at the edge exposes plaintext to that trust boundary; disabling origin certificate verification would remove server authentication on the remaining leg. Mutual TLS can strengthen origin authentication but introduces certificate lifecycle ownership. Client access to edge-cached objects can additionally be gated with signed URLs or signed cookies — short-lived, resource-bound capability tokens validated at the edge — which authorize retrieval of a specific object only and are not application authorization for actions at the origin.

CDN and WAF logs can contain IP addresses, device data, URLs, query strings, cookies, authorization metadata, and inspected payloads. Minimize collection, redact secrets and personal data, restrict access, define retention and residency, and include edge vendors or operators in incident response. Intermediary diagnostics such as [Proxy-Status](/docs/networking/architecture-selection.md#observe-the-whole-request-path), alongside documented cache-status metadata, aid diagnosis only if they are trusted and logged safely.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Classify each route as shared-cacheable, privately cacheable, revalidation-required, or non-storable.
* Verify cache keys against every input that changes content, authorization, tenancy, encoding, or language.
* Test authenticated responses, cookies, errors, redirects, and concurrent misses across every cache tier.
* Use versioned assets and a documented purge, expiry, validation, and staleness policy.
* Test for cross-user leakage, unkeyed-input cache poisoning, and cache/origin normalization differences.
* Keep dynamic acceleration, WAF rules, DDoS capacity, bot policy, and business-abuse controls as separate designs.
* Tune WAF virtual patches with an owner, expiry/review point, origin fix, and false-positive rollback plan.
* Block unauthorized direct-origin paths and validate TLS between edge and origin.
* Protect edge telemetry and test cache/WAF behavior during origin overload and partial outages.

## Next[​](#next "Direct link to Next")

* Continue to [NAT, firewalls, VPNs, and related boundaries](/docs/networking/nat-firewalls-and-vpns.md) for the network-layer controls beneath edge delivery.
* Continue to [Adaptive bitrate streaming](/docs/system-design/adaptive-bitrate-streaming.md) for the player-side quality switching that immutable, cacheable segments make possible.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [HTTP Caching — RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111)
* [CDN Loop Prevention — RFC 8586](https://datatracker.ietf.org/doc/html/rfc8586)
* [The Proxy-Status HTTP Response Header Field — RFC 9209](https://datatracker.ietf.org/doc/html/rfc9209)
* [OWASP Virtual Patching Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Virtual_Patching_Cheat_Sheet.html)
* [OWASP API Security](https://api-security.owasp.org/)
