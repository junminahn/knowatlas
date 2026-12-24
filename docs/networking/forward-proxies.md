# Forward proxies and outbound access

A forward proxy handles outbound traffic on behalf of clients. It can centralize destination policy, authentication, caching, and inspection, but it also becomes a highly privileged observer and a route into every network it can reach.

*Audience: engineers controlling outbound client traffic. Assumes: the role vocabulary in [Traffic management in web systems](/docs/networking/overview.md); client-selected versus intercepted placement is distinguished here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/forward-proxies).

The defining question is not whether a box sits “in front of” something. It is whether the client side selects or encounters an intermediary for requests to other origins. For the contrasting origin-side role, see [reverse proxies](/docs/networking/reverse-proxies.md); for shared terminology, see the [networking overview](/docs/networking/overview.md).

## Explicit and interception proxies[​](#explicit-and-interception-proxies "Direct link to Explicit and interception proxies")

An **explicit proxy** is selected by client configuration, application code, or an automatically distributed proxy policy. The client knows that it is speaking to a proxy and uses the appropriate protocol. An **interception proxy** is inserted into the network path without explicit client selection; routing or packet redirection delivers traffic to it.

| Property                | Explicit proxy                                                    | Interception proxy                                                                       |
| ----------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Client awareness        | The application or client platform has proxy configuration.       | The application normally addresses the destination directly.                             |
| Destination information | Supplied through proxy protocol messages and request targets.     | Recovered from the original destination and available protocol metadata.                 |
| Protocol negotiation    | Can use HTTP proxy requests, CONNECT, or SOCKS.                   | Must be compatible with traffic that was not designed to negotiate with a proxy.         |
| Policy scope            | Can follow user, device, application, or workload proxy settings. | Usually follows network location, routing, and redirection policy.                       |
| Main design risk        | Clients bypass or inconsistently implement proxy settings.        | Redirection changes the path without application consent or correct destination context. |

Neither category inherently decrypts TLS. An interception proxy can pass packets or encrypted connections onward, and an explicit proxy can inspect plaintext only when the protocol and trust arrangement permit it. “Transparent” describes configuration and path insertion, not invisibility to the origin or immunity from detection.

## HTTP proxy requests and absolute-form targets[​](#http-proxy-requests-and-absolute-form-targets "Direct link to HTTP proxy requests and absolute-form targets")

For ordinary HTTP proxying, the client connects to the proxy and identifies the desired target resource. In HTTP/1.1, a normal proxy request uses **absolute-form**: the request target is an absolute URI rather than only a path.

```
Client                                                   Forward proxy

  |                                                            |

  |  GET http://example.com/a/resource?lang=en HTTP/1.1        |

  |  Host: example.com                                         |

  |----------------------------------------------------------->|

  |                                                            |-- parse target URI

  |                                                            |-- apply client + destination policy

  |                                                            |-- resolve and connect as required

  |                                                            |

  |                           Proxy to origin:                  |

  |                            GET /a/resource?lang=en HTTP/1.1 |

  |                            Host: example.com                |
```

The example is conceptual, not a configuration template. Other HTTP versions express authority and request targets with their own message syntax. The important point is that an HTTP proxy receives enough information to route to another origin, rather than merely forwarding bytes to a fixed backend.

For plaintext HTTP, the proxy can normally read and modify the method, target, headers, and content. It must route according to the target URI and applicable HTTP rules, remove hop-by-hop fields correctly, and avoid letting ambiguous authority information select different policy and destination decisions.

Proxy configuration can also include bypass rules and separate behavior for local or private destinations. Those rules are part of the security boundary: an application that ignores them, or a client that resolves and connects directly, may take a different path from the one operators intended.

## CONNECT creates a tunnel[​](#connect-creates-a-tunnel "Direct link to CONNECT creates a tunnel")

HTTPS clients commonly ask an HTTP proxy to establish a tunnel with **CONNECT**. The request names an authority—normally a host and port—and a successful 2xx response changes the connection into a relay for subsequent bytes.

```
Client                       Forward proxy                       Origin

  |                                |                               |

  |-- CONNECT example.com:443 ---->|                               |

  |                                |-- establish destination ----->|

  |<--------------- 2xx -----------|                               |

  |                                |                               |

  |================ TCP byte tunnel; TLS handshake and HTTPS =====>|

  |<=============== encrypted application data ====================|

  |                                |                               |
```

With a blind CONNECT tunnel, TLS remains **end to end between the client and origin**. The proxy is not a TLS endpoint and cannot read HTTP paths, headers, or response bodies inside the tunnel. It can still observe the requested CONNECT authority, resolved addresses, connection timing, byte counts, and other network metadata.

CONNECT is not automatically restricted to HTTPS. Unless destination and port policy constrain it, a tunnel can become a general-purpose relay for other protocols. After the tunnel is established, ordinary HTTP caching and header inspection no longer apply to the encrypted messages inside it.

## Compare HTTP proxying with SOCKS5[​](#compare-http-proxying-with-socks5 "Direct link to Compare HTTP proxying with SOCKS5")

[SOCKS5](https://datatracker.ietf.org/doc/html/rfc1928) provides a separate protocol for relaying transport connections and datagrams. It negotiates an authentication method (which need not provide encryption), then supports commands including CONNECT (a TCP relay to an address and port), BIND (a TCP relay accepting inbound connections back through the proxy, rarely usable behind modern NAT and firewalls), and UDP ASSOCIATE (an association for relaying UDP datagrams — individual UDP packets — to addressed destinations).

| Property                   | HTTP absolute-form proxying                      | HTTP CONNECT                                        | SOCKS5                                                          |
| -------------------------- | ------------------------------------------------ | --------------------------------------------------- | --------------------------------------------------------------- |
| Primary abstraction        | Forward an HTTP request over TCP                 | Relay a TCP byte tunnel to an authority             | Relay TCP associations and UDP datagrams to an address and port |
| HTTP awareness             | Yes                                              | Only while establishing the tunnel                  | No inherent HTTP semantics                                      |
| Common HTTP use            | Plain HTTP or another supported HTTP scheme      | HTTPS and other explicitly permitted tunnel traffic | Carries HTTP as opaque application data                         |
| Caching and HTTP filtering | Possible on visible messages                     | Not inside an uninspected TLS tunnel                | Not provided by SOCKS itself                                    |
| Address forms              | Target URI supplies scheme, authority, and path  | Authority-form host and port                        | IPv4, IPv6, or domain-name address types                        |
| UDP support                | Not supplied by ordinary HTTP request forwarding | Not supplied by basic CONNECT semantics             | UDP ASSOCIATE is part of SOCKS5                                 |

SOCKS is not automatically an encrypted VPN or an anonymity service. Confidentiality and integrity depend on the selected authentication/encapsulation method and any protected transport around it; ordinary application encryption such as TLS still matters.

## Decide where DNS resolution happens[​](#decide-where-dns-resolution-happens "Direct link to Decide where DNS resolution happens")

Proxying changes which party may resolve a destination name. This affects privacy, split-horizon DNS (different answers inside and outside a network), allowlists, and the addresses to which a client can connect.

| Client input                              | Typical resolver                       | Consequence                                                                                                  |
| ----------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Absolute HTTP URI containing a hostname   | Proxy                                  | The proxy needs DNS access and sees the destination name; the client need not resolve it for the connection. |
| CONNECT containing a hostname             | Proxy                                  | The proxy resolves for its outbound connection and can apply policy to both name and results.                |
| CONNECT or SOCKS containing an IP address | Client has already obtained an address | The proxy may not know the original hostname unless another protected metadata channel supplies it.          |
| SOCKS domain-name address type            | Proxy                                  | The client delegates name handling instead of requiring a local answer first.                                |

Client-side DNS can reveal queries to a local resolver even when the eventual connection uses a proxy. Proxy-side DNS makes the proxy's resolver and network view authoritative for the connection, which can produce different answers from the client's view.

Do not validate a hostname, resolve it again without safeguards, and then connect to an unchecked result. Policy must cover the actual connected address, redirects, address-family changes, and DNS answers that change over time. Preserve the expected hostname for TLS certificate validation even if the implementation pins a validated address for a particular connection. A related failure is **DNS rebinding**: a hostname first resolves to a public address to pass validation, then re-resolves to a private or internal address when the connection is made, tricking the proxy or client into reaching internal services; pinning the validated address for that connection prevents the switch.

## Separate proxy authentication from origin authorization[​](#separate-proxy-authentication-from-origin-authorization "Direct link to Separate proxy authentication from origin authorization")

HTTP has distinct challenges and credentials for proxies and origins:

| Boundary                    | Challenge                                                       | Client credential field | Meaning                                                                                      |
| --------------------------- | --------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------- |
| Client to proxy             | **407 Proxy Authentication Required** with `Proxy-Authenticate` | `Proxy-Authorization`   | Authenticate for use of the proxy's protection space (the resources that credential covers). |
| Client to origin or gateway | **401 Unauthorized** with `WWW-Authenticate`                    | `Authorization`         | Authenticate for access to the target resource's protection space.                           |

`Proxy-Authorization` is scoped to the proxy hop that requested it. It is not an origin credential and must not be relayed indiscriminately through a proxy chain. Origin authorization still applies after successful proxy authentication; permission to use an egress proxy does not imply permission to read or modify the destination resource.

A CONNECT client may need to satisfy proxy authentication before the tunnel exists. Credentials therefore require a protected client-to-proxy channel where the threat model needs it, independent of TLS that will later run inside the tunnel.

## TLS inspection changes the trust boundary[​](#tls-inspection-changes-the-trust-boundary "Direct link to TLS inspection changes the trust boundary")

TLS inspection is different from both interception and CONNECT tunneling. An inspecting intermediary terminates one TLS session with the client and creates another with the origin.

CONNECT tunneling, plaintext proxying, and TLS inspection expose different amounts of traffic to the same intermediary.

To avoid a certificate mismatch, the inspector commonly presents a site-specific certificate issued by a private inspection CA that clients have been configured to trust. This deliberately makes the proxy a plaintext endpoint. It can inspect content, but client-to-origin end-to-end TLS confidentiality and integrity no longer hold across the proxy.

Installing a private trust root expands the set of certificates a client accepts and creates a high-value signing key. Govern its issuance scope, key custody, chain deployment, expiry, revocation strategy, and removal. Some applications use additional certificate or public-key constraints and may fail rather than accept inspection; do not respond by disabling their certificate validation.

The proxy must still validate the origin's certificate and hostname correctly. Accepting any upstream certificate would replace deliberate inspection with undetected upstream impersonation. See [certificate and PKI foundations](/docs/cryptography/certificates-and-pki/foundations.md), [validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md), and the [transport TLS pattern](/docs/cryptography/application-patterns.md#pattern-1-protect-transport-with-tls) for those trust mechanics.

## Shared caching and privacy are separate concerns[​](#shared-caching-and-privacy-are-separate-concerns "Direct link to Shared caching and privacy are separate concerns")

A forward proxy may operate a shared cache for responses that HTTP caching rules permit it to reuse. [RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111) governs freshness, validation, cache keys, `Vary`, authorization-related restrictions, and shared-cache behavior. A proxy label does not make personalized or authenticated responses safe to share.

Use a correct URI and request-context cache key, and separate public shared entries from private client state. CONNECT tunnels without inspection do not expose responses for this cache to store. TLS inspection makes caching technically possible but does not relax consent, privacy, or cacheability requirements.

A proxy may change the source address seen by an origin, but **it does not promise anonymity**. The proxy operator can correlate client and destination metadata; origins can still receive cookies, account credentials, explicit forwarded identifiers, browser fingerprints, and plaintext HTTP content. Logs, DNS resolvers, inspection systems, and network observers add further records. Assess those parties and their retention practices instead of describing ordinary forward proxying as anonymous.

## Place SWGs and egress gateways in the model[​](#place-swgs-and-egress-gateways-in-the-model "Direct link to Place SWGs and egress gateways in the model")

**Secure web gateway (SWG)** and **egress gateway** are capability categories, not additional wire protocols.

| Category                | Typical emphasis                                                                               | Possible implementation                                                                           |
| ----------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Secure web gateway      | User and device web policy, destination reputation, malware controls, and data-handling policy | Explicit or interception HTTP proxy, DNS controls, network filtering, and optional TLS inspection |
| Workload egress gateway | A controlled outbound route for services, often with workload identity and destination policy  | Forward proxy, SOCKS relay, mesh gateway, NAT gateway, firewall, or a composition                 |
| Forward proxy           | Client-selected or client-side request forwarding                                              | One component within either category                                                              |

Neither name guarantees content inspection, strong client identity, or default-deny policy. Document the actual protocols, DNS behavior, reachable destinations, and trust boundaries. A workload mesh can also combine an egress gateway with service identity; that does not turn all outbound traffic into east–west traffic.

## Constrain destinations and prevent proxy abuse[​](#constrain-destinations-and-prevent-proxy-abuse "Direct link to Constrain destinations and prevent proxy abuse")

Apply default-deny policy to both **destinations** and **ports**. Restrict CONNECT and SOCKS commands as well as ordinary HTTP methods; allowing an arbitrary tunnel to any port can expose mail, database, management, or internal control services even when web URLs are filtered.

For URL-fetching services and other server-side clients, defend against **server-side request forgery (SSRF)** in both the application and egress layer:

* allow only required schemes, authorities, and ports after consistent parsing and normalization;
* reject or explicitly authorize loopback, link-local, private, multicast, metadata-service, and administrative destinations for the environment, including IPv6 and mapped-address forms;
* validate every resolved address actually used and repeat policy checks across redirects and relevant DNS changes;
* prevent alternate URL parsers, userinfo, unusual numeric addresses, and redirect targets from producing different policy and routing decisions;
* keep application authorization separate from network reachability, and return errors that do not disclose fetched internal content.

An **open proxy** accepts unauthorized relay use and can be abused to attack third parties, scan reachable networks, consume resources, or evade source-based controls. Require appropriate client authentication and authorization, restrict network access to the proxy itself, bound tunnels and concurrency, and monitor abuse. A secret proxy URL is not an authentication design.

## Protect credentials and operational data[​](#protect-credentials-and-operational-data "Direct link to Protect credentials and operational data")

Proxy telemetry can contain full URLs, query strings, user identifiers, source addresses, destinations, `Authorization`, `Proxy-Authorization`, cookies, and—after decryption—request or response content. Treat that collection as sensitive production data.

* Redact credential and cookie fields before logging, tracing, error reporting, or support capture.
* Avoid recording complete query strings unless their data exposure is justified; never use them for proxy credentials.
* Encrypt credential-bearing hops as required, rotate proxy credentials independently of origin credentials, and restrict their audiences.
* Apply least-privileged log access, defined retention, tamper-evident audit controls where needed, and safe deletion.
* Do not include private CA keys, TLS session secrets, or decrypted payloads in routine diagnostics.
* Measure denied connections, DNS failures, tunnel duration, concurrency, and upstream errors without turning every request body into telemetry.

## Distinguish NAT, firewalls, and VPNs briefly[​](#distinguish-nat-firewalls-and-vpns-briefly "Direct link to Distinguish NAT, firewalls, and VPNs briefly")

NAT translates network addresses and ports; it does not inherently parse an absolute HTTP target or authenticate a proxy user. A firewall permits or denies flows using its available network or application metadata; that can complement proxy policy without implementing proxy protocols. A VPN provides a protected network tunnel and may route traffic through a proxy afterward, but the tunnel itself is not HTTP forwarding.

These controls are often composed at the same egress boundary. See [NAT, firewalls, and VPNs](/docs/networking/nat-firewalls-and-vpns.md) for their packet-path and tunnel models.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Inventory explicit proxy settings, interception routes, bypass rules, and clients that can connect directly.
* Define which side resolves DNS and ensure allowlists cover the connected addresses and every redirect.
* Restrict destination networks and ports independently for HTTP, CONNECT, and SOCKS commands.
* Authenticate proxy use without confusing `Proxy-Authorization` with origin `Authorization`.
* Document every TLS endpoint, private trust root, certificate-validation decision, and inspection exception.
* Make shared caching obey RFC 9111 and exclude private responses through protocol-correct cache policy.
* Set connection, tunnel, header, body, concurrency, and idle limits; propagate cancellation and apply backpressure.
* Exercise open-proxy, SSRF, DNS-rebinding, bypass, credential-leak, and direct-egress tests.
* Define proxy and resolver failure behavior, capacity headroom, log retention, and abuse response.

## Next[​](#next "Direct link to Next")

* Continue to [Reverse proxies](/docs/networking/reverse-proxies.md) for the origin-side counterpart and its TLS termination choices.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [HTTP Semantics: intermediaries — RFC 9110 section 3.7](https://datatracker.ietf.org/doc/html/rfc9110#section-3.7)
* [HTTP Semantics: CONNECT — RFC 9110 section 9.3.6](https://datatracker.ietf.org/doc/html/rfc9110#section-9.3.6)
* [HTTP Semantics: authenticating clients to proxies — RFC 9110 section 11.7](https://datatracker.ietf.org/doc/html/rfc9110#section-11.7)
* [HTTP/1.1: request-target forms — RFC 9112 section 3.3](https://datatracker.ietf.org/doc/html/rfc9112#section-3.3)
* [SOCKS Protocol Version 5 — RFC 1928](https://datatracker.ietf.org/doc/html/rfc1928)
* [HTTP Caching — RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111)
* [OWASP Server-Side Request Forgery Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html)
