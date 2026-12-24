# Traffic management in web systems

Traffic-management names describe a mixture of **roles**, **deployment locations**, and **capabilities**. A reverse proxy is an HTTP role; load balancing is something that role can do; an application delivery controller is a broader product or system category. One component can therefore be a reverse proxy, load balancer, TLS endpoint, cache, and web application firewall at the same time.

*Audience: engineers designing request paths through intermediaries. Assumes: basic HTTP client/server concepts; role vocabulary is defined here before the detailed guides use it.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/overview).

Start with the request path rather than a product label. Identify who selected an intermediary, which connections it terminates, what it can read or change, and which policy it enforces. Then draw the remaining hops to the program that can give an authoritative response.

## Compare the roles[​](#compare-the-roles "Direct link to Compare the roles")

| Role or category                                                     | Usual direction and owner                           | Distinguishing responsibility                                                                                                      |
| -------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| [Forward proxy](/docs/networking/forward-proxies.md)                 | Outbound; chosen by or inserted for the client side | Receives requests for other origins and applies client-side egress policy.                                                         |
| [Reverse proxy](/docs/networking/reverse-proxies.md)                 | Inbound; deployed for the origin side               | Presents an origin-like HTTP interface to clients and forwards to one or more backends.                                            |
| [Load balancer](/docs/networking/load-balancing.md)                  | Either direction, usually inbound                   | Selects a healthy destination from a pool using connection- or request-level information.                                          |
| [API gateway](/docs/networking/api-gateways.md)                      | Inbound at an API boundary                          | Adds API routing, consumer policy, authentication integration, quotas, and protocol mediation.                                     |
| [Kubernetes Services](/docs/networking/kubernetes-services.md)       | Inside a cluster; fronts a logical Pod set          | Stable DNS name and address, endpoint selection, and transport-level forwarding — the backend most entry points ultimately target. |
| [Ingress and Gateway API](/docs/networking/kubernetes-ingress.md)    | North–south entry to a cluster                      | Exposes services outside a cluster; Gateway API is a declarative routing model, not a proxy by itself.                             |
| [Service mesh](/docs/networking/service-mesh.md)                     | Predominantly east–west between workloads           | Adds workload-to-workload routing, identity, policy, resilience, and telemetry through coordinated proxies.                        |
| [Content delivery network](/docs/networking/cdn-and-waf.md)          | Inbound through distributed edge locations          | Places caching and request processing near users while fetching cache misses from an origin.                                       |
| [Web application firewall](/docs/networking/cdn-and-waf.md)          | Usually inbound at an HTTP boundary                 | Inspects HTTP traffic and applies rules against web attacks and abuse.                                                             |
| Application delivery controller (ADC)                                | A deployment category, usually inbound              | Combines capabilities such as reverse proxying, load balancing, TLS handling, acceleration, and sometimes WAF functions.           |
| [NAT, firewall, and VPN](/docs/networking/nat-firewalls-and-vpns.md) | Network boundaries in either direction              | Translate addresses, filter network flows, or create protected network tunnels; none is inherently an HTTP proxy.                  |

An ADC does not have a separate protocol definition or a required feature checklist. Likewise, “gateway” in API gateway and Gateway API should not be confused with every use of the word in HTTP. The detailed guides own their routing algorithms and policy models; this overview supplies the shared vocabulary.

## Use the HTTP definitions precisely[​](#use-the-http-definitions-precisely "Direct link to Use the HTTP definitions precisely")

[RFC 9110 section 3.7](https://datatracker.ietf.org/doc/html/rfc9110#section-3.7) defines three common HTTP intermediaries:

| Term        | HTTP meaning                                                                                                                                                                                 |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Proxy**   | A message-forwarding agent chosen by the client to receive requests for some other server or servers. A proxy acts as a server on one connection and a client on another.                    |
| **Gateway** | An intermediary that acts as an origin server toward the downstream client, but obtains the requested content from another server. The client need not know that another server is involved. |
| **Tunnel**  | A blind relay between two connections. It does not participate in the HTTP communication inside the tunnel and can forward bytes without interpreting their messages.                        |

Everyday “forward proxy” and “reverse proxy” language adds deployment direction to these definitions. A reverse proxy normally plays the RFC **gateway** role; an everyday forward proxy normally plays the RFC **proxy** role (the client chooses it and addresses other servers through it); and a CONNECT tunnel between client and origin is the RFC **tunnel** role, whatever device carries it. Some products switch roles by request, so the label on the process matters less than its behavior on a given hop.

An **explicit proxy** is selected through client or application configuration. An **interception proxy**, sometimes called a transparent proxy — transparent here means invisible to client configuration, not that traffic is plaintext or uninspected — is inserted in the network path without that explicit selection. Interception describes how traffic arrives, not whether the proxy is forward or reverse, and it does not by itself imply TLS decryption.

A **cache** is a local store of previous responses plus the logic that stores, retrieves, and removes them. Caches can be private to one user agent or shared among users, and can live in clients, proxies, gateways, CDNs, or origins. Cacheability and shared-cache rules come from [RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111), not from the fact that a component is called a proxy.

## Resolve directional ambiguity[​](#resolve-directional-ambiguity "Direct link to Resolve directional ambiguity")

“Client” and “server” are connection-relative: a proxy is a server to its incoming peer and a client to its outgoing peer. An **origin server** is specifically a program that can originate authoritative responses for the target resource; “the backend” is not automatically the HTTP origin when another gateway answers authoritatively.

RFC 9110 uses **upstream** and **downstream** in relation to message flow: every request or response flows from its upstream sender to its downstream recipient. Because requests and responses travel in opposite directions, a fixed diagram labeled only “upstream” is easy to misread. Infrastructure documentation often uses “upstream server” to mean a proxy's selected backend, which is a separate, deployment-specific convention.

Prefer explicit names in designs and incidents:

```
Browser --request--> Edge gateway --request--> Application origin

Browser <--response-- Edge gateway <--response-- Application origin
```

If the word “client” matters, qualify it as the user agent, the immediate connection peer, or the application making an outbound call. The same advice applies to “inbound” and “outbound”: state whether they refer to a request route, a network boundary, or a workload's connections.

## Separate common shorthand[​](#separate-common-shorthand "Direct link to Separate common shorthand")

| Shorthand         | Useful meaning                                                                                                | What it does not guarantee                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **L4**            | Decisions use transport information such as IP addresses, ports, connection state, or sometimes TLS metadata. | No universal layer boundary or access to HTTP fields; an encrypted connection's paths and headers remain unavailable. |
| **L7**            | Decisions use application messages such as HTTP method, authority, path, headers, or status.                  | Authentication, authorization, encryption, or protection from application attacks.                                    |
| **North–south**   | Traffic crosses an environment boundary, such as user to edge or workload to an external service.             | A particular proxy type or a physically separate network.                                                             |
| **East–west**     | Traffic moves between workloads or services within an environment.                                            | That the traffic is trusted, internal-only, or handled by a service mesh.                                             |
| **Control plane** | Distributes desired configuration, service discovery, certificates, and policy; reports management state.     | Being on the request path or proxying application data.                                                               |
| **Data plane**    | Handles actual packets, connections, requests, and responses.                                                 | That every data-plane decision requires a control-plane call.                                                         |

L4/L7 is practical shorthand, not a complete description of implementation layers. An HTTP/3 gateway also handles QUIC and UDP, while an L4 load balancer can use TLS handshake metadata without parsing HTTP. Record the actual inputs to a decision rather than relying on the label.

A control-plane outage should have a documented data-plane effect: existing configuration might continue while updates and discovery stop, or a tightly coupled design might fail sooner. Certificate rotation, route updates, health state, and policy distribution all need consistency and failure behavior.

## Distinguish servers from origins[​](#distinguish-servers-from-origins "Direct link to Distinguish servers from origins")

A **web server** commonly handles HTTP connections and serves static representations. An **application server** executes application logic and may expose HTTP itself or sit behind another server. These are software roles, not necessarily separate machines or processes.

An HTTP **origin** is defined by the authority for which authoritative responses can be produced, not by where application code runs. A reverse proxy can route one public origin to several web and application servers; a service can also be an origin for one request and a client for the next.

This distinction matters for URL generation, certificate identity, cache keys, redirects, and authorization. Name the public origin, internal authority, and selected backend separately when they differ.

## Follow three illustrative paths[​](#follow-three-illustrative-paths "Direct link to Follow three illustrative paths")

One request may pass client-selected, edge, and workload intermediaries, with TLS visibility and policy ownership changing at each hop.

### Outbound through a forward proxy[​](#outbound-through-a-forward-proxy "Direct link to Outbound through a forward proxy")

The user agent or its network environment selects the egress path. The origin sees a connection from the proxy, while the proxy may know both the client and requested destination. HTTPS tunneling and TLS inspection create very different visibility boundaries.

### Inbound through composed edge layers[​](#inbound-through-composed-edge-layers "Direct link to Inbound through composed edge layers")

These boxes are capabilities, not mandatory separate appliances. A single gateway might perform several of them, or a request might bypass a layer that does not apply. Each HTTP-terminating hop can inspect and alter messages; each tunnel generally cannot. In a typical composition — broadly client, then CDN edge, WAF inspection, reverse proxy/load balancer terminating TLS, then the origin application — the CDN owns cache and edge delivery, the WAF owns HTTP inspection rules, the reverse proxy/load balancer terminates TLS and routes, and only the origin application makes authorization decisions; a composed gateway may combine several of these capabilities, but each one still needs an explicit owner.

### Service-to-service through a mesh[​](#service-to-service-through-a-mesh "Direct link to Service-to-service through a mesh")

The workload-to-proxy and proxy-to-workload connections depend on the mesh architecture. The important distinction is that coordinated data-plane proxies enforce service policy while a control plane distributes the desired state; the control plane need not relay each request.

## Design the chain, not just the component[​](#design-the-chain-not-just-the-component "Direct link to Design the chain, not just the component")

1. Draw every connection, including DNS resolution, redirects, health checks, and failover paths.
2. Mark where TLS starts and ends, where plaintext is available, and which identities are verified on each hop.
3. Assign routing, authentication, authorization, caching, and abuse controls to explicit owners; duplicated policy can disagree.
4. Preserve the public authority, scheme, path, and client context only through a documented trusted-proxy contract.
5. Define connection limits, timeouts, retries, buffering, and backpressure across the whole chain rather than one hop at a time.
6. Make health signals distinguish a live proxy from a usable route to its origins.
7. Test direct-origin access and alternate routes so they cannot silently bypass edge policy.
8. Correlate telemetry with request identifiers without putting credentials, sensitive URLs, or unnecessary client identifiers in logs.
9. Document behavior during DNS, control-plane, certificate, cache, and backend failures.

Layers compose, but their security properties do not automatically add. Two TLS hops still expose plaintext at the intermediary between them; two authorization layers can use different identities; two caches can apply different keys. Evaluate the complete path under normal operation, partial failure, and an actively malicious client.

For long-lived browser connections that these layers must carry — polling, streaming, and sockets — see [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) after the role guides. For scenario-based tradeoffs and operational ownership across these layers, keep [choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) for after the role guides; it assumes the vocabulary established here and in the role guides.

## Next[​](#next "Direct link to Next")

* Work through the role guides in topic order starting with [Forward proxies and outbound access](/docs/networking/forward-proxies.md) for the client-selected path, then [reverse proxies](/docs/networking/reverse-proxies.md) for the origin-side role. [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) is the capstone after them.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [HTTP Semantics: intermediaries — RFC 9110 section 3.7](https://datatracker.ietf.org/doc/html/rfc9110#section-3.7)
* [HTTP Semantics: connections, clients, and servers — RFC 9110 section 3.3](https://datatracker.ietf.org/doc/html/rfc9110#section-3.3)
* [HTTP Semantics: origin servers — RFC 9110 section 3.6](https://datatracker.ietf.org/doc/html/rfc9110#section-3.6)
* [HTTP Caching — RFC 9111](https://datatracker.ietf.org/doc/html/rfc9111)
* [Forwarded HTTP Extension — RFC 7239](https://datatracker.ietf.org/doc/html/rfc7239)
* [Kubernetes Gateway API specification](https://gateway-api.sigs.k8s.io/reference/api-spec/main/spec/)
