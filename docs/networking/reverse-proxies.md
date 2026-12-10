# Reverse proxies

A reverse proxy accepts client requests for an origin and forwards them to another server selected by the origin operator. Clients normally address the public origin rather than explicitly choosing the proxy, and may have no knowledge of the backends behind it.

*Audience: engineers placing an origin-side intermediary. Assumes: the role vocabulary in [Traffic management in web systems](/docs/networking/overview.md); TLS and forwarding-header boundaries are developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/reverse-proxies).

This matches the HTTP **gateway** role in [RFC 9110 section 3.7](https://datatracker.ietf.org/doc/html/rfc9110#section-3.7): toward the client, the intermediary acts as an origin server; behind it, another server supplies content. “Reverse proxy” emphasizes deployment direction, while routing, load balancing, caching, and security inspection are optional capabilities.

The proxy is a server on the client-facing connection and usually a client on its backend connection. Those hops have distinct peers, certificates, protocol settings, and failure modes. The exceptions clarify the role: on a cache hit the proxy may answer without any backend connection, and in TLS passthrough it still opens the backend connection but relays encrypted bytes without speaking HTTP to the backend.

## Route hosts and paths consistently[​](#route-hosts-and-paths-consistently "Direct link to Route hosts and paths consistently")

Host-based routing selects a backend using the request authority (`Host` or `:authority`); path-based routing uses the target path. A proxy can combine them with methods, headers, or other request context, but every layer must interpret the same request.

Normalization is security-sensitive. Define one contract for:

* host case, trailing dots, default and non-default ports, and the relationship between absolute targets, `Host`, and `:authority`;
* percent-decoding, encoded slashes, repeated slashes, dot segments, path parameters, and any platform-specific separator handling;
* query preservation, route prefixes, and whether a rewritten path is also what the origin uses for authorization and signing;
* redirects, trailing-slash behavior, and error handling for unknown or malformed authorities.

Do not let the edge, WAF, proxy, framework, and origin independently decode or normalize a path into different resources. Reject ambiguous or invalid forms where practical, use an allowlist of expected public authorities, and test authorization and cache behavior for alternate encodings. A route match must never be broader than the security policy intended to protect it.

Preserve or deliberately reconstruct the original target when generating redirects or validating request-bound signatures. Rewriting the `Host` to an internal service name without retaining the validated public host commonly breaks absolute URLs and tenant isolation.

## Make TLS hop boundaries explicit[​](#make-tls-hop-boundaries-explicit "Direct link to Make TLS hop boundaries explicit")

| Mode                  | Client-to-proxy hop                                                  | Proxy-to-origin hop                                                                                                                         | Consequence                                                                                               |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **TLS termination**   | TLS ends at the proxy.                                               | Often plaintext HTTP, or a separately protected connection (for example mTLS to the origin, or a private network hop treated as protected). | The proxy can inspect HTTP; plaintext exists at the proxy and on any unprotected next hop.                |
| **TLS passthrough**   | The proxy relays encrypted transport without terminating origin TLS. | The origin is the client's TLS endpoint.                                                                                                    | End-to-end TLS is preserved, but HTTP host, path, and headers are unavailable to a blind relay.           |
| **TLS re-encryption** | TLS ends at the proxy.                                               | The proxy creates and validates a second TLS session.                                                                                       | Both hops are encrypted, but the proxy is still a trusted plaintext endpoint; this is not end-to-end TLS. |

Termination, re-encryption, and passthrough differ in where TLS ends and therefore where plaintext exists.

Passthrough routing may use transport or TLS handshake metadata such as SNI, subject to its visibility and policy. That is not equivalent to validating the HTTP `Host` after decryption. Conversely, termination enables HTTP routing but makes private keys and plaintext available to the proxy.

For re-encryption, verify the upstream certificate chain and expected service identity rather than merely encrypting to whatever answers. Protect each hop according to its own threat model and document where client authentication occurs. A client certificate authenticated at a terminator does not automatically authenticate the proxy's separate upstream connection.

See the [transport TLS pattern](/docs/cryptography/application-patterns.md#pattern-1-protect-transport-with-tls) and [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) for certificate identity, chains, and trust. Do not pass client-supplied certificate-identity headers through the edge as though the proxy had verified them.

## Treat forwarding metadata as untrusted input[​](#treat-forwarding-metadata-as-untrusted-input "Direct link to Treat forwarding metadata as untrusted input")

A proxy changes the immediate source address and may change the scheme or authority seen by the origin. Forwarding fields can disclose the earlier context, but they are assertions—not automatically facts.

[RFC 7239](https://datatracker.ietf.org/doc/html/rfc7239) standardizes **`Forwarded`**. Each list element can correlate parameters added by one proxy: `for` identifies the node making the request to that proxy, `host` carries the received Host value, `proto` identifies the incoming protocol, and `by` identifies the proxy's client-facing interface. Node values can also be `unknown` or deliberately obfuscated.

```
Forwarded: for=192.0.2.10;proto=https;host=www.example.com
```

**`X-Forwarded-For`**, **`X-Forwarded-Host`**, **`X-Forwarded-Proto`**, and **`X-Forwarded-Port`** are de facto conventions, not a single standardized alternative with uniform parsing and trust semantics. `Forwarded` keeps parameters for a hop together; separate X-Forwarded fields do not inherently provide that correlation.

### Sanitize at the trusted proxy boundary[​](#sanitize-at-the-trusted-proxy-boundary "Direct link to Sanitize at the trusted proxy boundary")

1. Start with the transport peer's observed address. Trust forwarding fields only when that peer is an explicitly trusted proxy expected to supply them.
2. At the outermost trusted boundary, remove or replace client-supplied `Forwarded` and X-Forwarded fields unless a documented preceding trusted hop owns them. Do not merely append after arbitrary Internet input and assume the result is safe.
3. Add only values observed or validated by the current proxy, using one documented convention. Parse HTTP lists and quoted strings correctly rather than splitting arbitrary text on commas.
4. For a documented append-only chain, evaluate addresses from the trusted end—normally right to left—alongside the known proxy hops and stop at the first untrusted entry. Never assume the leftmost address is authentic.
5. Give the application one canonical, validated view of client address, original host, scheme, and port. Avoid making each framework independently reconcile conflicting `Forwarded` and X-Forwarded values.

The exact chain algorithm depends on which proxies overwrite, append, or remove fields. Record that behavior and test spoofed, missing, duplicated, malformed, obfuscated, IPv4, and IPv6 inputs. Protect proxy-to-proxy hops against modification, and retain only the client metadata required for the application and its privacy policy.

## Reconstruct the public request context safely[​](#reconstruct-the-public-request-context-safely "Direct link to Reconstruct the public request context safely")

Applications often need an **effective request origin**: public scheme, authority, and port. They use it for absolute redirects, generated links, callback comparisons, tenant selection, and security policy. The immediate backend connection might instead be `http` to an internal service name.

| Value                | Trusted source                                                                                        | Risk when accepted blindly                                                                                   |
| -------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Public host and port | Expected-authority allowlist plus a validated received or forwarded Host                              | Host-header poisoning, malicious links, incorrect tenant routing, cache confusion, and open redirects        |
| Public scheme        | Actual client-facing protocol at a trusted terminator, conveyed through validated forwarding metadata | Insecure URL generation, redirect loops, incorrect secure-policy decisions, and request-signature mismatches |
| Client address       | Transport peer plus a sanitized trusted-proxy chain                                                   | Rate-limit evasion, forged audit attribution, and bypass of address-based policy                             |

Prefer server-owned public-origin configuration when the deployment has a fixed origin. If multiple public origins are valid, select only from validated values and define conflicts between Host and forwarding fields. Do not reflect an arbitrary host into password-reset links, redirects, or upstream fetch targets.

An IP address is not a stable user identity: NAT, VPNs, mobile networks, and shared proxies can put many users behind one address, while one user can change addresses. Use the reconstructed address for rate limiting, auditing, or network policy only within those limits, not as a substitute for authentication.

Request-bound credentials add another reason for consistency. DPoP proofs include an HTTP URI (`htu`) whose validation depends on the resource server's target URI; an incorrectly reconstructed host, scheme, port, or path can invalidate legitimate proofs or validate against the wrong URL. Follow the existing [DPoP proof and URL-validation guidance](/docs/authentication/flow-patterns.md#bearer-or-dpop-for-the-local-access-token) and [RFC 9449](https://datatracker.ietf.org/doc/html/rfc9449) rather than inventing a proxy-specific comparison.

## Handle each connection and protocol deliberately[​](#handle-each-connection-and-protocol-deliberately "Direct link to Handle each connection and protocol deliberately")

Client-facing and upstream connections can use different HTTP versions. Translation must preserve HTTP semantics while respecting each version's framing and connection rules.

| Traffic       | Reverse-proxy concerns                                                                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HTTP/1.1**  | Persistent connections, request framing, upgrade handling, and identical interpretation of `Content-Length` and `Transfer-Encoding`; reject ambiguous messages rather than forwarding parser discrepancies. |
| **HTTP/2**    | Multiplexed streams, flow control, resets, header compression limits, and removal or translation of connection-specific fields when crossing versions.                                                      |
| **HTTP/3**    | QUIC streams over UDP, version-specific connection migration and flow control, and correct translation to a different upstream HTTP version.                                                                |
| **WebSocket** | The applicable upgrade or extended-CONNECT mechanism, bidirectional forwarding, long-lived idle policy, close frames, half-closes, and backpressure.                                                        |
| **gRPC**      | Its HTTP transport, concurrent bidirectional streams, metadata and trailers, flow control, cancellation, and avoidance of whole-message buffering where streaming is required.                              |

Do not assume that enabling an HTTP version automatically makes every route, upgrade, or streaming response work through both hops. Bound concurrent streams and connection pools, isolate request state on reused upstream connections, and propagate cancellation so abandoned client work does not continue indefinitely at the origin.

Automatic retries need an end-to-end duplicate policy. Restrict them to requests known to be safe to replay or protected by application idempotency, cap attempts and elapsed time, and avoid retrying when the origin may already have performed the operation.

## Bound buffering, streaming, limits, and timeouts[​](#bound-buffering-streaming-limits-and-timeouts "Direct link to Bound buffering, streaming, limits, and timeouts")

Buffering a request can shield an origin from slow clients and simplify inspection or replay, but consumes memory or disk and delays upstream processing. Buffering a response can help caching or compression, yet adds latency and can prevent incremental delivery.

Use streaming for large transfers and protocols that depend on incremental events. Server-sent events, gRPC streams, WebSockets, and interactive uploads need timely flushing and backpressure; a proxy timeout that is suitable for a short request may kill an otherwise healthy long-lived stream. [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) covers choosing among those browser-facing mechanisms and keeping them alive across this chain.

Apply explicit limits to request targets, header count and bytes, body bytes, concurrent streams, queued requests, and buffered data. Enforce body limits while receiving rather than only after a complete upload. If the proxy decompresses content, also bound expanded size and processing cost.

| Timer or budget                  | Question it answers                                                 |
| -------------------------------- | ------------------------------------------------------------------- |
| Connect and TLS establishment    | How long may a backend or client handshake take?                    |
| Header and request-body read     | How slowly may an incomplete request arrive?                        |
| Upstream response start          | How long may the origin take before producing a response?           |
| Idle stream or connection        | How long may no bytes or messages flow, given the route's protocol? |
| Total operation and retry budget | When must work stop even if small amounts of progress continue?     |

Make timeout ownership observable and compatible across hops. Propagate cancellation, bound queues before memory is exhausted, and load-test slow clients, slow origins, disconnected streams, and backends that accept connections without responding.

## Cache and compress selectively[​](#cache-and-compress-selectively "Direct link to Cache and compress selectively")

A reverse proxy can operate a shared HTTP cache, but [RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111)—not route convenience—determines storage, freshness, validation, authorization-related reuse, and invalidation behavior. Include the correct URI and negotiated request context in the cache key, honor `Vary`, and test that one tenant or user cannot receive another's personalized response.

Do not treat `Set-Cookie` or the mere presence of `Authorization` as a complete personalization policy. Use explicit response cache directives and make CDN or downstream-cache behavior agree with the proxy's decision.

Compression can reduce transfer size but adds CPU, buffering, and interaction with ranges and representation validators. Avoid wasting work on already-compressed content, and assess responses that combine secrets with attacker-controlled reflection because observable compressed lengths can leak information in some settings.

## Close origin-bypass paths[​](#close-origin-bypass-paths "Direct link to Close origin-bypass paths")

If clients can reach the origin directly, they may bypass proxy routing, WAF inspection, rate limits, authentication integration, and logging. An origin address is not a secret security boundary: internal names and addresses routinely leak through public DNS records, certificate-transparency logs, redirects, error messages, and response headers, so assume a motivated client can find a direct path unless the network prevents it.

Restrict origin ingress to authenticated proxy identities and expected network paths using controls appropriate to the environment, such as network policy and mutually authenticated transport. Cover alternate listeners, direct IP access, internal DNS names, health-check routes, failover paths, and management interfaces. Keep application authentication and authorization at the origin as well; network reachability is not permission to perform an operation.

Monitor for requests without the expected authenticated proxy context, but do not solve this by trusting a spoofable header. Test bypass attempts from external clients and from compromised workloads inside the network.

## Assign overlapping capabilities explicitly[​](#assign-overlapping-capabilities-explicitly "Direct link to Assign overlapping capabilities explicitly")

| Capability       | Relationship to a reverse proxy                                                                                                     | Detailed guide                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Load balancing   | An L7 reverse proxy often selects among backend instances; an L4 balancer can instead relay connections without HTTP routing.       | [Load balancing](/docs/networking/load-balancing.md)             |
| API gateway      | Adds API-consumer policy and API lifecycle concerns to origin-side routing; it may use the same proxy data path.                    | [API gateways](/docs/networking/api-gateways.md)                 |
| WAF and CDN edge | Inspects web attacks or adds distributed caching and edge delivery; these can be separate hops or capabilities of the same gateway. | [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) |

A shared process does not make policies identical. Name which layer owns authentication, authorization, request validation, rate limiting, caching, and backend selection, and ensure later layers cannot reinterpret an earlier decision.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Draw client and origin hops with their authorities, TLS endpoints, certificate identities, and protocol versions.
* Test host and path normalization across proxy, security controls, framework, and origin.
* Sanitize all forwarding metadata at a documented trusted boundary and give applications one canonical request context.
* Verify absolute redirects, generated links, tenant routes, client-IP policy, and DPoP validation through every proxy chain.
* Exercise HTTP version translation, WebSocket, gRPC, cancellation, slow streams, and upstream connection reuse.
* Set route-aware buffering, size, concurrency, queue, timeout, and retry budgets with backpressure.
* Test shared-cache separation using authenticated, personalized, redirected, and error responses.
* Block and test direct-origin and alternate-path bypass without relying on secret addresses or trusted headers alone.
* Correlate logs and traces across hops while redacting credentials, cookies, sensitive URLs, and unnecessary personal data.

## Next[​](#next "Direct link to Next")

* Continue to [Load balancing and traffic distribution](/docs/networking/load-balancing.md) for destination selection behind the proxy.
* Revisit [forward proxies](/docs/networking/forward-proxies.md) when the same component also handles outbound traffic.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [HTTP Semantics: intermediaries — RFC 9110 section 3.7](https://datatracker.ietf.org/doc/html/rfc9110#section-3.7)
* [HTTP Semantics: message forwarding — RFC 9110 section 7.6](https://datatracker.ietf.org/doc/html/rfc9110#section-7.6)
* [Forwarded HTTP Extension — RFC 7239](https://datatracker.ietf.org/doc/html/rfc7239)
* [HTTP Caching — RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111)
* [HTTP/1.1 — RFC 9112](https://datatracker.ietf.org/doc/html/rfc9112)
* [HTTP/2 — RFC 9113](https://datatracker.ietf.org/doc/html/rfc9113)
* [HTTP/3 — RFC 9114](https://datatracker.ietf.org/doc/html/rfc9114)
* [The WebSocket Protocol — RFC 6455](https://datatracker.ietf.org/doc/html/rfc6455)
* [OAuth 2.0 Demonstrating Proof of Possession (DPoP) — RFC 9449](https://datatracker.ietf.org/doc/html/rfc9449)
