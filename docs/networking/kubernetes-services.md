# Kubernetes Services and Service types

A Kubernetes **Service** gives a changing set of Pods one stable identity: a Domain Name System (DNS) name and, for most types, a virtual Internet Protocol (IP) address (VIP) that does not move when Pods are replaced. The Service's `type` then decides **where that identity is reachable from and what fronts it** — nothing, node ports, a provisioned external load balancer, or DNS redirection alone. The four types are `ClusterIP`, `NodePort`, `LoadBalancer`, and `ExternalName`, plus one important variant, the headless Service, which is not a type but a `ClusterIP` Service configured with no VIP at all.

*Audience: engineers running workloads in a cluster. Assumes: Pods, labels, selectors, and namespaces are familiar; generic connection-versus-request selection is developed in [Load balancing and traffic distribution](/docs/networking/load-balancing.md), and north–south HTTP routing onto Services is developed next in [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/kubernetes-services).

Status — reviewed December 2026

Upstream behavior described here follows the current Kubernetes documentation. Two nearby deprecations matter when reading older material: the legacy `Endpoints` object is deprecated in favour of `EndpointSlice` objects, and the `externalIPs` Service field and `spec.loadBalancerIP` field are deprecated in favour of load balancer implementations and Gateway API. Feature availability still depends on the cluster's Kubernetes version and its networking implementation, so verify behavior on the target cluster.

## Start from the abstraction, not the type[​](#start-from-the-abstraction-not-the-type "Direct link to Start from the abstraction, not the type")

Pods are ephemeral: a workload's Pods are created, replaced, and rescheduled, and their IP addresses change with them. Clients therefore never address Pods directly through a normal Service. Instead, the Service **selector** matches a logical set of Pods, and the cluster control plane (the management components that reconcile desired state) tracks the matching **endpoints** in `EndpointSlice` objects — one or more slices listing endpoint addresses, ports, and readiness conditions. The Service then publishes one stable name, `<service>.<namespace>.svc.cluster.local` by default, so a caller in the same namespace can resolve just `<service>`.

A Service may also be defined **without a selector**, with `EndpointSlice` objects written manually. That form still gets the VIP, DNS name, and node-local forwarding of a normal Service, but the endpoints can be plain IP addresses — for example an external database — rather than Pods. Endpoint addresses must not be loopback or link-local addresses or the VIP of another Service, because the node forwarding rules cannot target those destinations.

Discovery by DNS is the normal path. Pods also receive legacy environment variables such as `<SERVICE>_SERVICE_HOST` when a Service exists before the Pod starts, but that ordering requirement and frozen values make environment variables a fallback, not a design choice; prefer DNS.

## How a Service forwards traffic[​](#how-a-service-forwards-traffic "Direct link to How a Service forwards traffic")

A Service VIP is not an address owned by a single host. Every node runs a Service proxy implementation — `kube-proxy` unless the cluster uses a replacement — that watches Services and EndpointSlices and programs packet-forwarding rules on its node. When traffic arrives addressed to the VIP and Service port (or to an allocated node port or external address, below), those rules rewrite the destination — destination network address translation (DNAT) — to one ready endpoint at its target port. The proxy is a **transport-level** mechanism: selection happens per connection or flow, not per HTTP request, so one long-lived connection stays pinned to its endpoint and multiplexed streams over one connection are not redistributed. See [balance at the right layer](/docs/networking/load-balancing.md#balance-at-the-right-layer) for what that implies. Only endpoints considered ready are normally selected; readiness is the new-work eligibility decision, as developed in [separate health, readiness, and liveness](/docs/networking/load-balancing.md#separate-health-readiness-and-liveness).

The forwarding rules are packet rewriting, not proxying in the HTTP sense used elsewhere in this topic: the Service does not terminate Transport Layer Security (TLS), does not match hosts or paths, and does not rewrite request paths. Those jobs belong to an ingress or gateway data plane in front of the Service.

## Compare the Service types[​](#compare-the-service-types "Direct link to Compare the Service types")

The type decides where the Service is reachable and who fronts it: node-local rules, a node port on every node, a provisioned external load balancer, or DNS alone.

The types are nested — each level adds a front door on top of the previous one — with `ExternalName` as the exception that replaces forwarding with DNS entirely, and one documented exception for `LoadBalancer` implementations that route to Pods directly instead of through node ports.

| Type             | Front door it adds                                                        | Reachable from                              | Typical role                                                |
| ---------------- | ------------------------------------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| **ClusterIP**    | Stable VIP and DNS name (the default)                                     | Inside the cluster only                     | Normal service-to-service calls                             |
| **NodePort**     | ClusterIP, plus the same allocated port on every node                     | Any caller that can route to a node IP      | Bringing your own front door, or exposing nodes directly    |
| **LoadBalancer** | ClusterIP and usually NodePort, plus a provisioned external load balancer | Clients of the provisioned external address | A managed external entry point without writing HTTP routing |
| **ExternalName** | A DNS CNAME alias to an external name; no VIP                             | Inside the cluster, by name                 | Giving an external system a stable in-cluster name          |

### ClusterIP: the internal default[​](#clusterip-the-internal-default "Direct link to ClusterIP: the internal default")

`ClusterIP` is the default when `type` is omitted. The control plane allocates a VIP from the cluster's reserved Service address range, DNS answers with that VIP, and in-cluster callers connect to `<service>.<namespace>:<port>`. Nothing outside the cluster can route to that address, and that is the point: internal callers get a stable name and transport-level distribution across ready endpoints while Pod churn stays invisible. A ClusterIP Service is also what the other forwarding types build on — a `LoadBalancer` Service still serves its internal callers through the same VIP.

### NodePort: the same port on every node[​](#nodeport-the-same-port-on-every-node "Direct link to NodePort: the same port on every node")

`NodePort` keeps the ClusterIP and additionally allocates a port from a configured range — 30000–32767 by default — that listens on **every node** at the same number. A caller that can reach any node IP at that port is forwarded by that node's rules to a ready endpoint, cluster-wide. Which node addresses listen is an implementation setting (all node IPs in some proxy modes, only the node's primary, or main, addresses in others), so confirm the effective listen set on the target cluster instead of assuming "every interface".

NodePort is a front door you operate yourself: your own load balancer, DNS records naming nodes, or direct node access can put callers in front of it. The Service type provides no external load balancer, no health-aware distribution across nodes beyond the node's own rules, and no protection from node replacement changing the addresses callers use. Treat it as an exposure mechanism to be fronted or firewalled deliberately, not as a public entry point by itself.

### LoadBalancer: a provisioned external load balancer[​](#loadbalancer-a-provisioned-external-load-balancer "Direct link to LoadBalancer: a provisioned external load balancer")

`LoadBalancer` keeps the ClusterIP (and, typically, a NodePort) and asks an external load balancer implementation — usually driven by a cloud controller (the component that programs provider infrastructure from cluster state) or an equivalent controller — to provision a load balancer for the Service. Provisioning is asynchronous: the external address or hostname appears in the Service status when it exists, and until an implementation provisions one — for example on a cluster with no such controller — the Service simply stays pending with no external address. Typical traffic flows client → external load balancer → node port on a node → ready Pod; implementations that route directly to Pods set `spec.allocateLoadBalancerNodePorts` to `false` and skip the node port.

What kind of reachability that address has is the implementation's property, not the type's guarantee: the same type can produce a public internet-facing address or a private-network one. Likewise, health checks, TLS handling, and any HTTP awareness belong to the provisioned load balancer, not to the Service object. If you need host- and path-based HTTP routing, shared listeners, or explicit TLS policy, put an ingress or Gateway API data plane in front of a ClusterIP Service instead — see [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md).

### ExternalName: DNS redirection, nothing more[​](#externalname-dns-redirection-nothing-more "Direct link to ExternalName: DNS redirection, nothing more")

`ExternalName` abandons forwarding entirely. The Service has no VIP, no selector, and no endpoints; cluster DNS answers lookups for its name with a Canonical Name (CNAME) record pointing at the configured `externalName`. The caller then resolves and connects to that external host directly, outside any Service machinery, so there is no endpoint selection, no health gating, and no load balancing — and a later move of the target into the cluster is just a change of Service type and selector behind the same in-cluster name.

The cost is hostname identity. Clients inside the cluster use the Service name, but the connection ends at a differently named external host, so HTTP `Host` values and TLS server names derived from the Service name may not match what the target expects or presents a certificate for. Verify both sides accept the mismatch before adopting this type for hostname-sensitive protocols.

## Headless Services: discovery, not load balancing[​](#headless-services-discovery-not-load-balancing "Direct link to Headless Services: discovery, not load balancing")

Setting `.spec.clusterIP` to the string `"None"` — explicitly, not by leaving the field unset — makes a Service **headless**: no VIP is allocated and `kube-proxy` does not handle it. Cluster DNS then answers the Service name with address (A or AAAA — IPv4 or IPv6, respectively) records for each ready Pod instead of one VIP, and the caller connects to a Pod address directly and chooses the endpoint itself. Named ports also get Service records that resolve per-Pod hostnames, and a Pod that sets `hostname` and `subdomain` matching the headless Service gains a stable individual name, `<pod>.<service>.<namespace>.svc.cluster.local` — the pattern StatefulSets (workload objects that give each Pod a stable identity and ordinal) use to give each member a durable network identity.

A normal Service hides Pod churn behind one virtual IP; a headless Service hands the caller the Pod addresses themselves.

Headless Services exist for clients that must address individual members: databases and coordination systems with their own membership, election, or shard routing, and clients that implement their own selection and failure handling. Nothing balances, retries elsewhere, or hides a Pod's disappearance; an address record list is discovery data, and any resolver-side rotation of answer order is not a load-balancing guarantee. Whether not-yet-ready endpoints are published is a separate, explicit Service choice (`publishNotReadyAddresses`), appropriate only when join-time discovery genuinely needs it.

## Ports: the three numbers[​](#ports-the-three-numbers "Direct link to Ports: the three numbers")

Each Service port entry has up to three numbers, and confusing them is a common source of "the Service works on one path but not another" incidents:

| Field        | Meaning                                                                              | Present on                             |
| ------------ | ------------------------------------------------------------------------------------ | -------------------------------------- |
| `port`       | The port clients dial on the VIP (and on the external load balancer address)         | All forwarded types                    |
| `targetPort` | The endpoint port traffic is rewritten to; a number, or the name of a container port | Every forwarded Service                |
| `nodePort`   | The allocated per-node port                                                          | `NodePort`, and usually `LoadBalancer` |

Ports carry a protocol — Transmission Control Protocol (`TCP`) by default, with User Datagram Protocol (`UDP`) and Streams Control Transmission Protocol (`SCTP`) where the cluster supports them; multi-port Services name each port, and whether a load balancer implementation accepts mixed protocols varies by provider. An illustrative Service showing the shape:

```
apiVersion: v1

kind: Service

metadata:

  name: checkout

  namespace: shop

spec:

  selector:

    app.kubernetes.io/name: checkout

  type: ClusterIP

  ports:

    - name: http

      protocol: TCP

      port: 80

      targetPort: 8080
```

*Illustrative manifest, not applied here: `port` 80 is what in-cluster callers dial on the allocated VIP, and traffic is rewritten to endpoint port 8080 (or to the container port named by `targetPort` instead of a number).*

## Traffic policies and affinity are not types[​](#traffic-policies-and-affinity-are-not-types "Direct link to Traffic policies and affinity are not types")

Three orthogonal settings refine where forwarded traffic may go, and none of them changes the Service type:

* **Internal traffic policy** (`internalTrafficPolicy`, default `Cluster`) governs traffic originating inside the cluster. `Local` restricts forwarding to endpoints on the caller's own node and drops the traffic when the node has none — callers then time out even though ready endpoints exist on other nodes; `Cluster` allows any ready endpoint.
* **External traffic policy** (`externalTrafficPolicy`, default `Cluster`) governs traffic arriving through `NodePort` or `LoadBalancer` front doors. `Cluster` forwards from the receiving node to any ready endpoint — possibly a second hop across nodes — and the client source address seen by the Pod is rewritten, not the original caller. `Local` forwards only to endpoints on the receiving node and preserves the original client source IP, but then the external load balancer may send traffic only to nodes that actually host endpoints (signalled through health checks against a dedicated health-check node port, which the load balancer probes to learn whether a node should receive traffic), and uneven Pod placement turns into uneven node load.
* **Topology preferences** such as `trafficDistribution: PreferSameZone` or `PreferSameNode` bias endpoint choice toward nearby endpoints (same topology zone — a provider-defined, failure-isolated location — or same node) without the strictness of a `Local` policy; when both are set, a `Local` traffic policy takes precedence. Verify support on the target cluster, since these are newer, implementation-sensitive fields.

**Session affinity** is separate again: `sessionAffinity: ClientIP` pins a client IP address to the same endpoint for a timeout (three hours by default) instead of selecting per connection. Affinity is a placement preference, not state replication — callers behind a shared network address translation (NAT) address collapse together, and if the chosen endpoint fails, its process-local state is gone. See [use affinity without confusing it with state](/docs/networking/load-balancing.md#use-affinity-without-confusing-it-with-state) before relying on it.

## Choose by caller and front door[​](#choose-by-caller-and-front-door "Direct link to Choose by caller and front door")

Decide from the caller's location and who operates the front door, in this order:

1. **Callers inside the cluster, ordinary service-to-service traffic:** `ClusterIP`. This is the default and the right answer for most Services.
2. **Callers that must discover and address individual Pods:** headless (`clusterIP: None`), with endpoint choice, election, or sharding implemented in the client.
3. **An external system that needs a stable in-cluster name and tolerates DNS-only redirection:** `ExternalName`, after verifying hostname-sensitive behavior. If the external backends need VIP forwarding and transport-level selection instead, use a selector-less Service with manually maintained EndpointSlices.
4. **Direct node reachability, your own front door, or short-lived debugging access:** `NodePort`, with node addresses, firewall rules, and churn handled outside the Service.
5. **A provisioned external entry point without HTTP routing rules:** `LoadBalancer`, accepting implementation-defined addressing, health checks, and provisioning latency. If the requirement is really host/path routing, TLS policy, or a shared entry point, choose a ClusterIP Service behind an ingress or Gateway API data plane instead.

## Recognize the boundaries[​](#recognize-the-boundaries "Direct link to Recognize the boundaries")

* **Reachable is not trusted.** Any Pod that can route to a ClusterIP can call it; the Service provides no authentication, authorization, or encryption. Restrict intended callers with network policy (cluster rules controlling which Pods may reach which destinations and ports) and firewall rules at the boundaries described in [NAT, firewalls, VPNs, and related boundaries](/docs/networking/nat-firewalls-and-vpns.md), and authenticate at the application protocol.
* **Exposure accumulates.** A `NodePort` is reachable wherever a node IP is routable, and a `LoadBalancer` address is reachable wherever the implementation routed it. Audit the effective address set from the intended callers' side, including negative tests from sides that should not reach it.
* **DNS is part of the data path.** Resolution depends on the caller's namespace, search domains (resolver suffixes appended to short names), and resolver caching. Cross-namespace callers must qualify the name, and `ExternalName` targets inherit the availability and answers of external DNS.
* **Existing connections do not migrate.** Endpoint removal stops new selections, but flows already forwarded stay with their endpoint until they end; test drains and rolling updates with real long-lived connections, following [drain before removal](/docs/networking/load-balancing.md#drain-before-removal).
* **Provisioning is asynchronous and owned elsewhere.** A `LoadBalancer` Service with no external address in its status has no front door yet, whatever the manifest says; deletion cleanup and address release are the implementation's responsibility and can lag.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record, per Service: type, intended callers, front door owner, and the negative cases that must not reach it.
* Resolve the Service name from a caller's namespace and from another namespace; confirm the expected VIP, Pod addresses, or CNAME answer.
* Check the EndpointSlice ready set during rollout, scale-down, and node loss — not only the Service object.
* Verify `port`, `targetPort` (including named ports), protocol, and any allocated `nodePort` on every path the type creates.
* For `NodePort`, confirm the allocated range, port collisions, and which node addresses actually listen.
* For `LoadBalancer`, confirm an external address is provisioned in status, whether it is public or private-network only, and how health checks treat nodes with and without local endpoints.
* Choose internal and external traffic policies deliberately; verify the source address Pods actually observe when `Local` preservation matters.
* Treat session affinity as placement only; keep session state shared or replicated independently of routing.
* For headless Services, implement endpoint selection and failure handling in the client, and decide explicitly whether not-ready endpoints are published.
* For `ExternalName`, verify the target accepts the connection's host and TLS server name, and that external DNS failure is an accepted dependency.
* Restrict callers with network policy or firewall rules; do not treat in-cluster reachability as a trust boundary.
* Test node drain, Pod termination, and long-lived connections against the Service, including behavior when a `Local` policy node has no local endpoints.

## Next[​](#next "Direct link to Next")

* Continue to [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md) for north–south HTTP routing and TLS policy in front of ClusterIP Services.
* Revisit [Load balancing and traffic distribution](/docs/networking/load-balancing.md) for the selection units, health signals, and draining behavior every Service type inherits.

## References[​](#references "Direct link to References")

* [Kubernetes documentation: Service](https://kubernetes.io/docs/concepts/services-networking/service/)
* [Kubernetes documentation: Virtual IPs and Service Proxies](https://kubernetes.io/docs/reference/networking/virtual-ips/)
* [Kubernetes documentation: DNS for Services and Pods](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/)
* [Kubernetes documentation: EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/)
* [Kubernetes documentation: Creating an external load balancer](https://kubernetes.io/docs/tasks/access-application-cluster/create-external-load-balancer/)
* [Domain Names — Concepts and Facilities — RFC 1034](https://datatracker.ietf.org/doc/rfc1034)
