# NAT, firewalls, VPNs, and related boundaries

Networking products often bundle several boundary functions under names such as gateway, firewall, or secure access. Compare them by what they terminate, rewrite, inspect, authorize, and log—not by the appliance label or an assumed protocol layer.

*Audience: engineers drawing network boundaries below HTTP. Assumes: basic IP addressing and routing; translation, filtering, and tunnelling are distinguished here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/nat-firewalls-and-vpns).

## Separate routing, translation, and proxying[​](#separate-routing-translation-and-proxying "Direct link to Separate routing, translation, and proxying")

An **IP router** forwards packets between networks using routing state. “Default gateway” commonly means the next-hop router for a host. An **HTTP gateway**, by contrast, is an application intermediary that accepts requests on one side and translates or forwards them to another server; in many deployments it is a reverse proxy. The same English word does not imply the same connection semantics.

| Mechanism                                                            | What changes                                                                               | What normally understands HTTP                               | Typical purpose                                                                 |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| **IP router / IP gateway**                                           | Forwards packets; routes and normal packet fields may change                               | Nothing required                                             | Connect networks and select packet paths.                                       |
| **NAT (network address translation) / address and port translation** | Rewrites IP addresses and, for common NAPT/PAT, transport ports while maintaining mappings | Nothing required                                             | Share addresses, connect overlapping address spaces, or redirect a flow.        |
| **Forward proxy**                                                    | Accepts a client's outbound request or tunnel and originates another connection or message | Usually HTTP semantics, or at least CONNECT authority policy | Centralize outbound policy and access.                                          |
| **Reverse proxy / HTTP gateway**                                     | Accepts inbound client connections and originates upstream requests                        | HTTP semantics                                               | Present a server-side entry point, route requests, and offload connection work. |

NAT preserves packet-flow semantics more than message semantics: it does not inherently parse a URL, choose an upstream by `Host`, or sanitize an HTTP header. Concretely, a host at 10.0.0.5 sending from ephemeral port 52341 may appear to the internet as the gateway's public address from port 62001, with the gateway remembering the mapping so replies return to the right host. A proxy terminates one application association and creates another, so it can understand and alter messages. Transparent interception and transport-level proxies blur the operational picture, making observed behavior more reliable than the label.

Routing forwards packets, NAT rewrites flow addressing, and proxying terminates and re-originates connections.

NAT is not automatically a firewall, authentication system, or anonymity service. A translation may incidentally prevent some unsolicited inbound packets, but that side effect is not a complete inbound or outbound security policy.

### Port forwarding is not reverse proxying[​](#port-forwarding-is-not-reverse-proxying "Direct link to Port forwarding is not reverse proxying")

**Port forwarding** typically uses destination translation or a transport relay to send connections arriving at one address/port to another socket. The internal server still handles the application protocol, and the forwarding rule usually selects only by transport-facing fields.

A **reverse proxy** accepts HTTP, can terminate TLS, parses the message, applies request policy, chooses an upstream using fields such as authority or path, and creates an upstream request. It may rewrite headers and expose a client context that the origin must learn to trust safely. See [forward proxies](/docs/networking/forward-proxies.md) and [reverse proxies](/docs/networking/reverse-proxies.md) for those trust models.

A product can implement port forwarding with a small transport proxy rather than NAT. Check whether it preserves the end-to-end transport connection, terminates TCP or TLS, and exposes original peer information before assuming either behavior.

## Compare filtering boundaries[​](#compare-filtering-boundaries "Direct link to Compare filtering boundaries")

A **packet filter** (often a stateless firewall) decides on individual packets from addresses, ports, and protocol without tracking conversations. A **stateful firewall** adds flow or connection state, so return traffic matching an allowed conversation passes without separate rules.

| Boundary              | Common policy inputs                                                                                                                                                       | Typical state                                                        | Main limitation                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Stateful firewall** | Addresses, ports, protocol, interface, connection state, sometimes identity established by adjacent authentication (user, device, or workload — not itself a packet field) | Tracks flows so return traffic can match an allowed conversation     | Permitted application traffic can still contain attacks or abuse.        |
| **WAF**               | HTTP method, target, headers, body, protocol structure, request history                                                                                                    | Request/response and sometimes session or behavioral state           | Needs plaintext visibility and cannot replace application authorization. |
| **Network policy**    | Workload, namespace, identity labels, peer, port, and direction, depending on the platform                                                                                 | Enforcement state may be distributed across workload nodes or fabric | Coverage and identity semantics depend on the actual enforcement point.  |

“Stateful” does not mean application-aware, and “network policy” does not guarantee every protocol, traffic direction, host path, or cluster boundary is covered. A WAF is also not simply a stricter firewall: it answers different questions after HTTP is visible. CDNs, DDoS controls, and WAF placement are covered in [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md).

## Understand what a VPN protects[​](#understand-what-a-vpn-protects "Direct link to Understand what a VPN protects")

A **virtual private network (VPN)** creates an authenticated, cryptographically protected network tunnel between peers. It can join sites or give a remote device access to selected network routes. Its protection covers the tunnel leg; it does not automatically protect traffic after decryption at the other endpoint or prove that the destination application authorized the user. Compromise of either endpoint itself is likewise outside tunnel protection: malware on a connected device operates inside the tunnel's trust, so endpoint security and application authentication still apply.

| Tool                                  | Client's relationship to intermediary                         | Typical scope                                                                 |
| ------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **Remote-access or site-to-site VPN** | Establishes a network tunnel with a VPN peer                  | Routed networks, selected prefixes, or other traffic supported by the design. |
| **Forward proxy**                     | Selects an intermediary for outbound requests or tunnels      | Configured applications, destinations, or protocols.                          |
| **Reverse proxy**                     | Does not usually know the server-side intermediary's topology | Inbound requests to published applications.                                   |

A VPN can hide a client's original network address from the destination and reveal an exit address instead, but it provides **no automatic anonymity**. The VPN operator, exit network, destination, application accounts, cookies, device identifiers, and traffic metadata can still identify or correlate activity. Existing TLS remains important because VPN termination does not imply end-to-end application encryption or server authentication.

### HTTP CONNECT is a tunnel, not a VPN[​](#http-connect-is-a-tunnel-not-a-vpn "Direct link to HTTP CONNECT is a tunnel, not a VPN")

HTTP `CONNECT` asks a proxy to establish a TCP tunnel to an authority, normally expressed as host and port. After a successful response, the proxy relays connection octets; clients commonly run TLS through that tunnel. The proxy can enforce destination and client policy and can observe connection metadata even when it cannot read the TLS content.

CONNECT usually serves a particular proxied connection rather than configuring operating-system routes for arbitrary network traffic. It therefore differs from a VPN in coverage, client integration, route selection, and available network semantics. Both still require explicit trust and logging decisions.

## Treat secure-access labels as capability bundles[​](#treat-secure-access-labels-as-capability-bundles "Direct link to Treat secure-access labels as capability bundles")

| Category                              | High-level focus                                                                             | Questions to ask                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Secure web gateway (SWG)**          | Outbound web access policy, such as destination, content, malware, or data controls          | Which traffic is intercepted? Is TLS inspected? Which identities and bypass paths exist?                  |
| **Identity-aware proxy (IAP)**        | Access to an application based on authenticated identity and policy                          | Is authorization per request and per application? How are sessions and service calls handled?             |
| **Zero trust network access (ZTNA)**  | Policy-mediated access to resources without granting implicit trust to an entire network     | What is the resource granularity, device/user input, enforcement point, and failure policy?               |
| **Secure access service edge (SASE)** | An architectural category combining networking and security functions delivered as a service | Which actual functions, locations, routes, responsibilities, and data-processing boundaries are included? |

These categories overlap and do not guarantee a particular inspection depth or security outcome. ZTNA is not merely a renamed VPN, but an implementation can reuse VPN-like tunnels. An identity-aware entry point also does not remove the application's obligation to authorize the requested object and action.

## Design split tunneling and DNS together[​](#design-split-tunneling-and-dns-together "Direct link to Design split tunneling and DNS together")

**Split tunneling** sends selected destinations through the protected tunnel while other traffic uses a direct path. It can reduce latency and tunnel capacity use, and can preserve access to local devices. It also creates multiple egress paths with different policy, attribution, and exposure.

DNS resolution is a separate decision from packet routing. A client can resolve through one network and connect through another, causing private-name failures, unexpected public answers, regional differences, or name-resolution disclosure. Document:

* which resolver and search domains each tunnel state uses;
* how private and public zones are separated;
* whether direct, encrypted, or application-specific DNS changes the expected policy path;
* how resolved addresses map to tunnel routes and firewall rules; and
* what happens to DNS and existing connections when the tunnel connects, drops, or reconnects.

Test both the name-resolution path and the connection path. Allowing a route without its required private DNS answer is as broken as resolving a name whose addresses cannot be reached.

## Identify the behavior inside an overlapping bundle[​](#identify-the-behavior-inside-an-overlapping-bundle "Direct link to Identify the behavior inside an overlapping bundle")

One system can perform NAT, stateful filtering, VPN termination, forward and reverse proxying, DNS policy, TLS inspection, and WAF functions simultaneously. Use these observations to build an accurate data-flow diagram:

| Observation                                                        | What it helps establish                                                                       |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Source and destination addresses at every hop                      | Translation, exit attribution, routing, and possible bypass.                                  |
| TCP/TLS endpoints and certificate expectations                     | Where connections terminate and which parties must trust one another.                         |
| Request authority, headers, and body before and after the boundary | Message rewriting, inspection, normalization, and privacy exposure.                           |
| Policy inputs and decision logs                                    | Whether access is based on network location, workload, user, device, destination, or content. |
| Behavior during policy-service or tunnel failure                   | Fail-open/fail-closed behavior, stale policy, and alternate paths.                            |
| Administrative and telemetry ownership                             | Who can change the boundary, read metadata, or access plaintext.                              |

Do not infer that an encrypted tunnel is inspected, that a NAT egress is authenticated, or that an identity-aware service sees every backend call. Record the actual enabled path and exceptions.

## Control direct paths and egress[​](#control-direct-paths-and-egress "Direct link to Control direct paths and egress")

A boundary is useful only when relevant traffic cannot silently avoid it. Inventory direct origin addresses, alternate interfaces, IPv4 and IPv6 paths, test routes, resident VPNs, device hotspots, cached DNS answers, and administrative backdoors. Restrict server ingress to intended proxies or gateways while retaining an independently protected recovery path.

Outbound controls can combine route policy, firewall rules, NAT, DNS policy, and an authenticated forward proxy. Their goals differ: a stable NAT exit address helps destination allowlisting, while a proxy can enforce message or destination policy. Neither should be the only control on a compromised workload. Apply least-privilege destination access and prevent open relays or proxies that let untrusted parties borrow the trusted egress path.

TLS and other encrypted tunnels limit intermediary content inspection. Choose deliberately between endpoint enforcement, destination metadata policy, and explicitly managed TLS inspection; do not assume every encrypted flow can or should be decrypted centrally.

## Assign trust, attribution, and logging responsibility[​](#assign-trust-attribution-and-logging-responsibility "Direct link to Assign trust, attribution, and logging responsibility")

Every intermediary changes what downstream systems can know. NAT can place many users behind one address, making source port, timestamp, and mapping records important for attribution where such records are authorized. VPNs and identity proxies can add identity context, but a tunnel IP or asserted header is not proof unless the receiving system trusts and verifies that boundary.

TLS inspection commonly requires a privately issued trust anchor on clients. Scope that trust carefully, protect the issuing keys, and never disable certificate validation to make interception work. See [private PKI trust deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md#treat-private-pki-trust-as-its-own-deployment) and [PKI foundations](/docs/cryptography/certificates-and-pki/foundations.md).

Boundary logs may reveal user identity, device posture, source addresses, DNS queries, destinations, URLs, and content. Minimize and redact fields, restrict administrative access, define retention, and distinguish security telemetry from content monitoring. Record which component generated an event so NAT mappings, proxy sessions, VPN sessions, and application requests are not treated as interchangeable identifiers.

## Choose the narrowest useful boundary[​](#choose-the-narrowest-useful-boundary "Direct link to Choose the narrowest useful boundary")

Start with the required behavior rather than a broad product category. This comparison is a scoping aid, not a claim that one mechanism supplies another's security properties:

| Requirement                                            | Candidate mechanism                          | Separate question that remains                                  |
| ------------------------------------------------------ | -------------------------------------------- | --------------------------------------------------------------- |
| Let private-address workloads reach external addresses | NAT/NAPT with explicit egress policy         | Which destinations and compromised-workload paths are allowed?  |
| Permit established connections but constrain new flows | Stateful firewall policy                     | Is application-layer content or identity also required?         |
| Publish several HTTP routes through one entry point    | Reverse proxy / HTTP gateway                 | Which client context can the origin trust?                      |
| Constrain outbound destinations for configured clients | Forward proxy with CONNECT or request policy | Can clients bypass it through another network path?             |
| Give a remote device selected private routes           | VPN with narrow routes and authorization     | Is application-level access still too broad after connection?   |
| Apply user/device policy to a published application    | Identity-aware proxy or application gateway  | Does the application enforce object-level authorization?        |
| Inspect outbound web content or destination risk       | Secure web gateway functions                 | What plaintext, trust, privacy, and compatibility costs follow? |

Combining mechanisms can be appropriate, but each added intermediary receives metadata, becomes a failure dependency, and may terminate a trusted connection. Remove functions that no longer supply a distinct requirement, and document exceptions where a broad boundary remains for operational reasons.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Draw connections, translations, routes, DNS paths, TLS endpoints, and policy decisions for each traffic direction.
* Verify firewall and network-policy coverage independently of NAT side effects.
* Distinguish port forwarding from HTTP reverse proxying by observed termination and message behavior.
* Specify VPN route scope, CONNECT destination scope, and application proxy scope without assuming anonymity.
* Test split tunneling, DNS changes, reconnects, IPv4/IPv6, alternate networks, and direct-path bypasses.
* Define identity, device, workload, destination, and content inputs used by each access decision.
* Scope private trust for inspection and preserve end-to-end certificate validation where required.
* Control egress and administrative recovery paths without creating an open proxy or unmonitored backdoor.
* Minimize logs, retain necessary attribution data deliberately, and test incident correlation across boundaries.

## Next[​](#next "Direct link to Next")

* Continue to [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for the long-lived connections these boundaries must carry, then to [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) to compose everything into a complete design.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [NIST SP 800-41 Rev. 1 — Guidelines on Firewalls and Firewall Policy](https://csrc.nist.gov/pubs/sp/800/41/r1/final)
* [NIST SP 800-215 — Guide to a Secure Enterprise Network Landscape](https://csrc.nist.gov/pubs/sp/800/215/final)
* [NIST SP 800-207 — Zero Trust Architecture](https://csrc.nist.gov/pubs/sp/800/207/final)
* [HTTP Semantics — RFC 9110](https://datatracker.ietf.org/doc/html/rfc9110)
