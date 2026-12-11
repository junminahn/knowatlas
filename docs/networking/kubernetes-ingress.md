# Kubernetes ingress and Gateway API

Ingress is the pattern of accepting traffic from outside a system and directing it to an internal service. It usually combines DNS, an externally reachable address, one or more proxies or load balancers, routing rules, TLS configuration, and backend discovery. This is commonly called **north-south traffic**, in contrast to east-west communication between internal services.

*Audience: engineers exposing cluster services. Assumes: basic Kubernetes Service and pod concepts; ingress controllers and the Gateway API model are developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/kubernetes-ingress).

The generic pattern does not prescribe a particular product or even a separate ingress tier. A small system might use one reverse proxy; a larger one might chain an edge network, cloud load balancer, and application proxy. Each additional intermediary can change the source address, TLS boundary, observable latency, and failure behavior.

Status — reviewed December 2026

Kubernetes Ingress is stable (GA) and frozen: new features are not being added, and there is no plan to remove it. Kubernetes recommends Gateway API for new routing capabilities. Frozen does not mean that existing Ingress resources stopped working.

## Understand the request path[​](#understand-the-request-path "Direct link to Understand the request path")

A logical request path often looks like this:

Controllers reconcile Gateway/Route intent into load balancer and proxy configuration; only the data plane carries requests.

The diagram shows responsibilities, not mandatory network hops. Some implementations program an external load balancer directly; others run proxies inside the cluster. Some send traffic to a Service address, while others track backend endpoints directly.

An external load balancer makes an address reachable and distributes connections or requests. An ingress router additionally understands application routing such as virtual hosts and URL paths. One component can perform both jobs, but neither term alone proves which protocols, TLS modes, or routing features are present.

## Start with a Service, not an Ingress[​](#start-with-a-service-not-an-ingress "Direct link to Start with a Service, not an Ingress")

Start with the Service because an Ingress backend references it by name and port: until a Service defines the stable logical backend set and endpoint selection, an ingress controller has nothing durable to route to as Pod addresses churn. A Kubernetes **Service** defines a logical set of endpoints, usually selected Pods, and a policy for accessing them. It gives clients a stable name and, for common Service types, a stable virtual IP while Pod addresses come and go. EndpointSlices track the changing backends. The four types and their reachability are covered in [Kubernetes Services and Service types](/docs/networking/kubernetes-services.md#compare-the-service-types).

Service networking provides basic traffic distribution, normally at transport level and often per connection. It does not inherently provide HTTP host matching, URL rewrites, or request-level routing. Long-lived connections can also outlive backend changes, so connection counts and request counts need not be balanced equally.

A Service with `type: LoadBalancer` asks the environment to expose that Service through an external load balancer where supported. The provisioning, address family, source-IP preservation, health checks, and traffic path depend on the environment ([Kubernetes Services and Service types](/docs/networking/kubernetes-services.md#loadbalancer-a-provisioned-external-load-balancer)). This is different from defining HTTP routing rules.

| Object or component                | Primary responsibility                                                       | What it does not imply                    |
| ---------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------- |
| **Service**                        | Stable abstraction over a logical backend set and basic traffic distribution | Public exposure or rich HTTP routing      |
| **External load balancer**         | Reachable entry address and distribution toward nodes, proxies, or endpoints | Kubernetes-aware host and path policy     |
| **Ingress or route configuration** | Desired application-routing and TLS rules                                    | A running proxy by itself                 |
| **Application backend**            | Business protocol, authentication, authorization, and response generation    | Safe handling of untrusted proxy metadata |

## Separate Ingress desired state from its controller[​](#separate-ingress-desired-state-from-its-controller "Direct link to Separate Ingress desired state from its controller")

The Kubernetes **Ingress API object** is declarative configuration for external HTTP/HTTPS access. Its portable core can select backends by host and path, reference a Service backend, and configure TLS-related fields. An IngressClass selects the controller responsible for implementing an Ingress.

**Creating only an Ingress object has no traffic-management effect.** An Ingress controller must watch the relevant API objects and reconcile them into a working configuration. The controller may provision infrastructure, generate proxy configuration, update routes, and publish status.

The controller is the reconciliation logic; the **data plane** is the proxy, load balancer, or other forwarding system that actually handles packets and requests. They may be deployed together or separately. A healthy controller process does not prove that its data plane accepted the latest configuration or that backends are reachable.

## Use Gateway API for role-oriented routing[​](#use-gateway-api-for-role-oriented-routing "Direct link to Use Gateway API for role-oriented routing")

Gateway API is a Kubernetes API family for service networking, not a single daemon. A compatible controller implements its resources, which are installed separately from the core Kubernetes APIs. It separates infrastructure from routing so different teams can own different parts of the request path.

| Resource         | Typical owner                                                    | Role in the model                                                                                    |
| ---------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **GatewayClass** | Platform or infrastructure operator                              | Names a controller and defines a class of gateways with common implementation behavior               |
| **Gateway**      | Infrastructure operator, sometimes shared with application teams | Defines listeners, addresses, TLS settings, and permitted route attachments at a traffic entry point |
| **HTTPRoute**    | Application or service owner                                     | Attaches HTTP matching, filtering, and backend-forwarding rules to one or more Gateways              |
| **GRPCRoute**    | Application or service owner                                     | Expresses gRPC service and method routing to backend endpoints                                       |

A Gateway references exactly one GatewayClass. Routes attach to Gateway listeners subject to both route references and listener attachment rules; this bidirectional choice is an important trust boundary. Concretely, a route names its Gateway parents through `parentRefs` (route-owned references to a Gateway, optionally narrowed to specific listeners), and the listener's `allowedRoutes` further restricts which route kinds and namespaces may attach — attachment succeeds only when the route's `parentRefs` and the listener's rules both allow it. The controller translates the combined intent into a cloud load balancer, in-cluster proxy, or another implementation.

This is only the resource model, not an exhaustive API tutorial. Other route types, policy mechanisms, extension points, and conformance levels exist. Use the specification for the installed API version and the implementation's conformance report rather than assuming every field is supported.

## Do not confuse Gateway API with an API gateway[​](#do-not-confuse-gateway-api-with-an-api-gateway "Direct link to Do not confuse Gateway API with an API gateway")

**Gateway API** is the name of a Kubernetes configuration API. **An API gateway** is a product or architectural component that may provide request authentication, authorization, quotas, API keys, protocol transformation, developer policy, versioning, and analytics in addition to routing.

A product can implement Gateway API without offering every API-management feature. Conversely, an API gateway can be managed through its own API and never implement Gateway API. Evaluate required capabilities rather than treating the similar names as equivalent.

## Compare controllers, proxies, load balancers, and gateways[​](#compare-controllers-proxies-load-balancers-and-gateways "Direct link to Compare controllers, proxies, load balancers, and gateways")

These terms describe overlapping roles rather than mutually exclusive boxes:

| Term                   | Main question answered                                                | Typical limitation                                                                |
| ---------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **Controller**         | How is desired API state reconciled into running configuration?       | It need not forward application traffic itself                                    |
| **Reverse proxy**      | How is a client request accepted and forwarded to an upstream server? | It need not watch Kubernetes or distribute across every replica by itself         |
| **Load balancer**      | Which healthy destination should receive this connection or request?  | It can operate at L4 without understanding HTTP routes                            |
| **API gateway**        | Which application API policies surround routing and forwarding?       | Its management features do not replace internal service-to-service controls       |
| **Ingress controller** | Which implementation fulfills Kubernetes Ingress objects?             | The name says nothing universal about annotations, performance, or API management |

A single ingress deployment may contain a Kubernetes controller, several reverse-proxy replicas, and an external load balancer. Clear diagrams should show both the reconciliation path and the request path.

## Design TLS and client-address handling deliberately[​](#design-tls-and-client-address-handling-deliberately "Direct link to Design TLS and client-address handling deliberately")

Choose where TLS terminates: at an external load balancer, at the ingress data plane, or at the backend. Termination allows L7 inspection but creates a new trust boundary afterward. Passthrough preserves an end-to-end TLS session but limits L7 routing. Re-encryption and mutual TLS to backends require their own identities, validation policy, and certificate rollout.

Ingress and Gateway resources can reference certificate material, but supported secret kinds, cross-namespace references, SNI selection, reload behavior, and backend TLS modes need implementation testing. Restrict access to private keys and verify the externally served credential after every rollout.

For chain deployment, hostname verification, and mTLS identity, see [Certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md). For renewal, rekeying, revocation, and trust rollover, see [Certificate lifecycle and PKI operations](/docs/cryptography/certificates-and-pki/lifecycle.md).

NAT and proxies can hide the original client address and protocol. `Forwarded` and `X-Forwarded-*` headers preserve useful metadata only when each trusted proxy sanitizes untrusted input and appends or rewrites values consistently. Applications must trust these headers only from known proxy hops; otherwise clients can spoof addresses, hosts, or HTTPS state. Document which hop sets each field and how redirects, logs, rate limits, and authorization use it. Preserving the original source IP is a separate, environment-dependent mechanism (load-balancer or Service/cloud-provider settings, distinct from forwarding headers); verify what source address the backend actually observes from an external client instead of assuming it was preserved.

## Recognize portability boundaries[​](#recognize-portability-boundaries "Direct link to Recognize portability boundaries")

Ingress annotations commonly configure rewrites, timeouts, body limits, authentication, load-balancer settings, and other behavior absent from the portable Ingress core. Those keys and their values are implementation-specific. Moving a manifest without them can silently change security and availability behavior even when the remaining object is valid.

Gateway API replaces many annotation-driven cases with typed fields and defined extension points, but it does not eliminate implementation differences. Infrastructure provisioning, supported features, filter semantics, policy attachment, conflict handling, and scaling remain important boundaries.

Test at least these areas with the actual controller and data plane:

* host, path-type, header, query, and gRPC match precedence;
* regular-expression support and rewrite behavior;
* unmatched requests, conflicting routes, and cross-namespace references;
* TLS termination, passthrough or backend encryption, SNI, and certificate reloads;
* backend weights, session behavior, connection draining, and health checks;
* client-IP preservation and trusted-header handling;
* admission acceptance versus resource status and actual forwarding; and
* controller upgrades, data-plane rollouts, and rollback with existing connections.

An accepted API object is only the start of verification. Exercise real requests through every externally visible hostname and protocol, including negative cases that must not route or must be rejected.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Draw the external address, controller, data-plane, Service, and endpoint paths separately.
* Select an explicit IngressClass or GatewayClass and define ownership of shared listeners and routes.
* Confirm only intended controllers reconcile each object and that conflicts are visible.
* Minimize implementation-specific annotations and extensions; inventory those that remain.
* Test routing precedence, unmatched traffic, rewrites, headers, protocols, and failure responses.
* Define TLS termination points, backend authentication, key access, renewal, and rollback.
* Sanitize forwarded headers at a known trust boundary and verify client-address policy.
* Configure readiness, health checks, connection draining, timeouts, and backend capacity coherently.
* Monitor reconciliation errors, resource status, data-plane configuration age, certificates, and request outcomes.
* Run redundant controllers and data planes where required, and test failure of each layer independently.
* Restrict private-key and route-management permissions, especially cross-namespace references.
* Test upgrades and rollback against real traffic, including long-lived connections.
* Preserve a recovery path for invalid configuration and unreachable controller or load-balancer infrastructure.

## Next[​](#next "Direct link to Next")

* Continue to [Service mesh architecture](/docs/networking/service-mesh.md) for east-west policy once traffic is inside the cluster.
* Revisit [API gateways and API policy](/docs/networking/api-gateways.md) for the policy layers ingress routing does not replace.

## Primary sources and further reading[​](#primary-sources-and-further-reading "Direct link to Primary sources and further reading")

* [Kubernetes documentation: Ingress](https://kubernetes.io/docs/concepts/services-networking/ingress/)
* [Kubernetes documentation: Ingress controllers](https://kubernetes.io/docs/concepts/services-networking/ingress-controllers/)
* [Kubernetes documentation: Gateway API](https://kubernetes.io/docs/concepts/services-networking/gateway/)
* [Gateway API project specification and conformance](https://gateway-api.sigs.k8s.io/)
* [Kubernetes documentation: Service](https://kubernetes.io/docs/concepts/services-networking/service/)
* [HTTP Forwarded header — RFC 7239](https://www.rfc-editor.org/info/rfc7239)
