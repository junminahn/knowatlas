import { Arrow, Bar, DiagramText, Figure, Node, PathArrow, Zone } from './primitives';
import styles from './diagrams.module.css';

/**
 * Three illustrative request paths: outbound via a client-selected forward
 * proxy, inbound through composed edge capabilities fanning out to an origin
 * pool, and east–west service traffic through paired local proxies governed
 * by an off-path control plane.
 */
export function RequestPathOverviewDiagram() {
  return (
    <Figure
      title="Three illustrative request paths through traffic intermediaries"
      description="Outbound: a user agent selects a forward proxy that connects to an external origin. Inbound: an internet user reaches composed edge capabilities such as a CDN, WAF, reverse proxy, or load balancer, which fan out to an origin pool. East–west: one workload reaches another through paired local proxies using mTLS, configured by an off-path control plane that never carries requests."
      caption="One request may pass client-selected, edge, and workload intermediaries, with TLS visibility and policy ownership changing at each hop."
      viewBox="0 0 880 490"
    >
      <Node x={180} y={20} w={520} h={58} tone="muted" title="Control plane" />
      <DiagramText x={440} y={70}>
        configuration · discovery · policy — off the request path
      </DiagramText>

      <DiagramText x={24} y={118} anchor="start" className={styles.arrowLabel}>
        Outbound — forward proxy
      </DiagramText>
      <Node x={24} y={130} w={170} h={74} title="User agent" lines={['selects the proxy']} />
      <Node x={300} y={130} w={200} h={74} tone="accent" title="Forward proxy" lines={['client-selected egress']} />
      <Node x={650} y={130} w={206} h={74} title="External origin" lines={['sees proxy as client']} />
      <Arrow x1={194} y1={167} x2={300} y2={167} label="request" labelDy={-10} />
      <Arrow x1={500} y1={167} x2={650} y2={167} label="request" labelDy={-10} />

      <DiagramText x={24} y={238} anchor="start" className={styles.arrowLabel}>
        Inbound — composed edge layers
      </DiagramText>
      <Node x={24} y={250} w={170} h={74} title="Internet user" lines={['public client']} />
      <Node
        x={240}
        y={250}
        w={260}
        h={74}
        tone="accent"
        title="Edge capabilities"
        lines={['CDN · WAF · proxy · LB · gateway']}
      />
      <Node x={600} y={250} w={256} h={74} title="Origin pool" lines={['instances A, B, more']} />
      <Arrow x1={194} y1={287} x2={240} y2={287} />
      <Arrow x1={500} y1={287} x2={600} y2={287} />
      <DiagramText x={728} y={344}>
        fans out to instances
      </DiagramText>

      <DiagramText x={24} y={378} anchor="start" className={styles.arrowLabel}>
        East–west — service-to-service mesh
      </DiagramText>
      <Node x={24} y={390} w={170} h={74} title="Workload A" lines={['service instance']} />
      <Node x={220} y={390} w={206} h={74} tone="accent" title="Local proxy" lines={['sidecar · mTLS']} />
      <Node x={452} y={390} w={206} h={74} tone="accent" title="Local proxy" lines={['sidecar · mTLS']} />
      <Node x={684} y={390} w={170} h={74} title="Workload B" lines={['peer instance']} />
      <Arrow x1={194} y1={427} x2={220} y2={427} />
      <Arrow x1={426} y1={427} x2={452} y2={427} label="mTLS" labelDy={-10} />
      <Arrow x1={658} y1={427} x2={684} y2={427} />

      <PathArrow d="M238 78 V287 H240" dashed muted />
      <Arrow
        x1={323}
        y1={324}
        x2={323}
        y2={386}
        dashed
        muted
        label="configures"
        labelDx={12}
        labelDy={2}
        labelAnchor="start"
      />
    </Figure>
  );
}

/**
 * The same forward-proxy placement exposes very different amounts of traffic
 * depending on whether HTTP is visible, CONNECT tunnels TLS blindly, or TLS
 * is split by an inspecting proxy.
 */
export function ForwardProxyTlsDiagram() {
  return (
    <Figure
      title="Forward proxy visibility in visible HTTP, CONNECT tunnel, and TLS inspection modes"
      description="Visible HTTP: the proxy sees the plaintext request. Blind CONNECT: the proxy sees only the authority and relays an opaque tunnel carrying end-to-end TLS. TLS inspection: the proxy terminates TLS from the client with a certificate from a private inspection CA, sees plaintext, and creates a second TLS session to the origin."
      caption="CONNECT tunneling, plaintext proxying, and TLS inspection expose different amounts of traffic to the same intermediary."
      viewBox="0 0 880 534"
    >
      <DiagramText x={24} y={70} anchor="start" className={styles.arrowLabel}>
        Visible HTTP — the proxy reads the request
      </DiagramText>
      <Node x={24} y={84} w={180} h={92} title="Client" lines={['sends plaintext', 'HTTP request']} />
      <Node
        x={350}
        y={84}
        w={210}
        h={92}
        tone="accent"
        title="Forward proxy"
        lines={['sees the full request', 'routing · policy · cache']}
      />
      <Node x={676} y={84} w={180} h={92} title="Origin" lines={['receives the', 'origin-form request']} />
      <Arrow x1={204} y1={130} x2={350} y2={130} label="absolute-URI GET" labelDy={-10} />
      <Arrow x1={560} y1={130} x2={676} y2={130} label="origin-form GET" labelDy={-10} />

      <DiagramText x={24} y={218} anchor="start" className={styles.arrowLabel}>
        Blind CONNECT tunnel — TLS passes through untouched
      </DiagramText>
      <Node x={24} y={232} w={180} h={92} title="Client" lines={['CONNECT + proxy auth', 'then TLS inside']} />
      <Node
        x={350}
        y={232}
        w={210}
        h={92}
        tone="muted"
        title="Forward proxy"
        lines={['sees authority only', 'blind relay']}
      />
      <Node x={676} y={232} w={180} h={92} title="Origin" lines={['TLS endpoint', 'end-to-end with client']} />
      <Arrow x1={204} y1={278} x2={350} y2={278} label="CONNECT authority" labelDy={-10} />
      <Arrow x1={560} y1={278} x2={676} y2={278} label="opaque tunnel" labelDy={-10} />
      <DiagramText x={440} y={348}>
        The proxy sees authority, IP addresses, timing, and byte counts — not the content.
      </DiagramText>

      <DiagramText x={24} y={372} anchor="start" className={styles.arrowLabel}>
        TLS inspection — split TLS at the proxy
      </DiagramText>
      <Node x={24} y={386} w={180} h={116} title="Client" lines={['TLS-1 session', 'cert from inspection CA']} />
      <Node
        x={350}
        y={386}
        w={210}
        h={116}
        tone="warn"
        title="Inspecting proxy"
        lines={['plaintext visible here', 'validates origin cert', 'holds inspection CA key']}
      />
      <Node x={676} y={386} w={180} h={116} title="Origin" lines={['TLS-2 session', 'origin certificate']} />
      <Arrow x1={204} y1={444} x2={350} y2={444} label="TLS-1" labelDy={-10} />
      <Arrow x1={560} y1={444} x2={676} y2={444} label="TLS-2" labelDy={-10} />
    </Figure>
  );
}

/**
 * Termination, re-encryption, and passthrough differ in where TLS ends at a
 * reverse proxy — and therefore where plaintext exists.
 */
export function ReverseProxyTlsDiagram() {
  return (
    <Figure
      title="Reverse proxy TLS termination, re-encryption, and passthrough modes"
      description="Termination: TLS ends at the proxy and plaintext HTTP continues to the backends. Re-encryption: TLS ends at the proxy and a second TLS session is created upstream, so both hops are encrypted but the proxy remains a plaintext endpoint. Passthrough: the proxy blindly relays one end-to-end TLS connection and can route only on metadata such as SNI or IP and port."
      caption="Termination, re-encryption, and passthrough differ in where TLS ends and therefore where plaintext exists."
      viewBox="0 0 880 534"
    >
      <DiagramText x={24} y={70} anchor="start" className={styles.arrowLabel}>
        TLS termination — plaintext continues upstream
      </DiagramText>
      <Node x={24} y={84} w={180} h={92} title="Client" lines={['TLS to the proxy']} />
      <Node
        x={350}
        y={84}
        w={210}
        h={92}
        tone="accent"
        title="Reverse proxy"
        lines={['TLS terminates here', 'can route on Host + path']}
      />
      <Node x={676} y={84} w={180} h={92} title="Backend pool" lines={['receives plaintext', 'HTTP requests']} />
      <Arrow x1={204} y1={130} x2={350} y2={130} label="TLS-1" labelDy={-10} />
      <Arrow x1={560} y1={130} x2={676} y2={130} label="HTTP" labelDy={-10} />
      <DiagramText x={440} y={198}>
        Plaintext exists at the proxy and on the upstream hop.
      </DiagramText>

      <DiagramText x={24} y={218} anchor="start" className={styles.arrowLabel}>
        TLS re-encryption — encrypted legs, plaintext proxy
      </DiagramText>
      <Node x={24} y={232} w={180} h={92} title="Client" lines={['TLS to the proxy']} />
      <Node
        x={350}
        y={232}
        w={210}
        h={92}
        tone="accent"
        title="Reverse proxy"
        lines={['TLS terminates here', 're-encrypts upstream']}
      />
      <Node
        x={676}
        y={232}
        w={180}
        h={92}
        title="Backend pool"
        lines={['TLS-2 endpoint', 'proxy validates its cert']}
      />
      <Arrow x1={204} y1={278} x2={350} y2={278} label="TLS-1" labelDy={-10} />
      <Arrow x1={560} y1={278} x2={676} y2={278} label="TLS-2" labelDy={-10} />
      <DiagramText x={440} y={348}>
        Both hops are encrypted, but the proxy is still a trusted plaintext endpoint.
      </DiagramText>

      <DiagramText x={24} y={372} anchor="start" className={styles.arrowLabel}>
        TLS passthrough — the proxy never terminates TLS
      </DiagramText>
      <Node x={24} y={386} w={180} h={116} title="Client" lines={['TLS to the backend,', 'through the relay']} />
      <Node
        x={350}
        y={386}
        w={210}
        h={116}
        tone="muted"
        title="Reverse proxy"
        lines={['blind relay', 'routing metadata only']}
      />
      <Node x={676} y={386} w={180} h={116} title="Backend pool" lines={['TLS terminates', 'at the backend']} />
      <Arrow x1={204} y1={444} x2={350} y2={444} label="TLS" labelDy={-10} />
      <Arrow x1={560} y1={444} x2={676} y2={444} label="TLS" labelDy={-10} />
    </Figure>
  );
}

/**
 * Gateway checks are coarse and early; object-level authorization remains
 * authoritative in the service, and the direct client-to-service path must
 * be blocked.
 */
export function GatewayPipelineDiagram() {
  return (
    <Figure
      title="API gateway checks before authoritative service authorization"
      description="A request passes ordered gateway checks for routing, credential validation, coarse scope, and rate limits, rejecting early with appropriate status codes. The gateway asserts integrity-protected identity context to the API service, which performs object-level authorization against authoritative data. A direct client-to-service path must be blocked by network policy and service authentication."
      caption="Gateway policy is coarse and early; object-level authorization remains authoritative in the service."
      viewBox="0 0 880 430"
    >
      <Node x={300} y={28} w={220} h={56} tone="muted" title="Identity provider" />
      <Arrow
        x1={410}
        y1={84}
        x2={410}
        y2={146}
        dashed
        muted
        label="validates token"
        labelDx={12}
        labelDy={-10}
        labelAnchor="start"
      />

      <Node x={24} y={180} w={170} h={90} title="Client" lines={['API consumer']} />
      <Node
        x={270}
        y={150}
        w={230}
        h={150}
        tone="accent"
        title="API gateway"
        lines={['1 · route + version', '2 · credential → 401', '3 · coarse scope → 403', '4 · rate / quota → 429']}
      />
      <Node
        x={600}
        y={150}
        w={256}
        h={150}
        title="API service"
        lines={['object-level authorization', 'tenant + ownership checks', 'business invariants · audit']}
      />
      <Node x={664} y={330} w={192} h={66} tone="muted" title="Data store" lines={['authoritative data']} />

      <Arrow x1={194} y1={225} x2={270} y2={225} label="request" labelDy={-10} />
      <Arrow x1={500} y1={225} x2={600} y2={225} label="asserted identity" labelDy={-10} />
      <Arrow x1={760} y1={300} x2={760} y2={326} label="queries" labelDx={10} labelDy={-8} labelAnchor="start" />

      <PathArrow d="M109 270 V368 H650 V304" dashed muted />
      <DiagramText x={420} y={356}>
        direct path blocked (network policy + service auth)
      </DiagramText>
    </Figure>
  );
}

/**
 * Controllers reconcile Gateway/Route intent into data-plane configuration;
 * only the data plane carries requests.
 */
export function KubernetesIngressDiagram() {
  return (
    <Figure
      title="Kubernetes Gateway API control plane and data plane"
      description="The control plane shows a platform owner defining classes and policies, a controller reconciling Gateway and Route intent, and dashed configuration flowing down to the data plane. The data plane carries requests from the client through an external load balancer and gateway proxies to a Service and its pod replicas."
      caption="Controllers reconcile Gateway/Route intent into load balancer and proxy configuration; only the data plane carries requests."
      viewBox="0 0 880 448"
    >
      <Zone x={16} y={36} w={848} h={150} label="Control plane — reconciliation (dashed, no requests)" />
      <Zone x={16} y={224} w={848} h={200} label="Data plane — carries requests" tone="accent" />

      <Node x={36} y={76} w={180} h={70} title="Platform owner" lines={['classes + policies']} />
      <Node x={280} y={76} w={190} h={70} tone="accent" title="Controller" lines={['watches · reconciles']} />
      <Node x={530} y={76} w={210} h={70} title="Gateway + Routes" lines={['listeners · hosts · TLS']} />
      <Arrow x1={216} y1={111} x2={280} y2={111} label="intent" labelDy={-10} dashed muted />
      <Arrow x1={470} y1={111} x2={530} y2={111} dashed muted />

      <Node x={24} y={280} w={150} h={80} title="Client" lines={['DNS → external', 'address']} />
      <Node x={210} y={280} w={180} h={80} tone="accent" title="External LB" lines={['first distribution']} />
      <Node x={426} y={280} w={200} h={80} tone="accent" title="Gateway proxies" lines={['routes host + path']} />
      <Node x={662} y={280} w={194} h={80} title="Service → pods" lines={['stable VIP', '→ endpoint replicas']} />
      <Arrow x1={174} y1={320} x2={210} y2={320} />
      <Arrow x1={390} y1={320} x2={426} y2={320} />
      <Arrow x1={626} y1={320} x2={662} y2={320} />

      <Arrow x1={330} y1={186} x2={330} y2={276} dashed muted />
      <Arrow x1={430} y1={186} x2={522} y2={276} dashed muted />
    </Figure>
  );
}

/**
 * Each cache tier can satisfy a request, serve a hit, or pass a miss onward;
 * a miss at one tier need not reach the origin.
 */
export function CdnTiersDiagram() {
  return (
    <Figure
      title="Multi-tier CDN cache hit and miss flow"
      description="Requests pass from the browser cache through an edge point of presence and an optional origin shield to the origin pool. At each cache tier a fresh hit is served locally, while a miss proceeds to the next tier. Concurrent misses can collapse into one fetch per compatible cache key, and conditional revalidation can refresh a tier without a full fetch."
      caption="Each cache tier can satisfy, revalidate, or pass a request onward — a miss at one tier need not reach the origin."
      viewBox="0 0 880 440"
    >
      <DiagramText x={460} y={86}>
        misses may collapse into one fetch per compatible key
      </DiagramText>

      <Node x={24} y={120} w={180} h={100} title="Browser cache" lines={['private cache', 'serves fresh hits']} />
      <Node
        x={241}
        y={120}
        w={180}
        h={100}
        tone="accent"
        title="Edge PoP"
        lines={['shared cache · WAF', 'hit served here']}
      />
      <Node x={458} y={120} w={180} h={100} title="Origin shield" lines={['mid-tier cache', 'collapses misses']} />
      <Node
        x={675}
        y={120}
        w={180}
        h={100}
        tone="muted"
        title="Origin pool"
        lines={['app + storage', 'LB instances']}
      />

      <Arrow x1={204} y1={170} x2={241} y2={170} label="miss" labelDy={-10} />
      <Arrow x1={421} y1={170} x2={458} y2={170} label="miss" labelDy={-10} />
      <Arrow x1={638} y1={170} x2={675} y2={170} label="miss" labelDy={-10} />

      <Arrow x1={114} y1={220} x2={114} y2={276} label="hit" labelDx={10} labelDy={6} labelAnchor="start" />
      <Node x={24} y={280} w={180} h={56} tone="muted" title="Served locally" />
      <Arrow x1={331} y1={220} x2={331} y2={276} label="hit" labelDx={10} labelDy={6} labelAnchor="start" />
      <Node x={241} y={280} w={180} h={56} tone="muted" title="Response served" />
      <Arrow x1={548} y1={220} x2={548} y2={276} label="hit" labelDx={10} labelDy={6} labelAnchor="start" />
      <Node x={458} y={280} w={180} h={56} tone="muted" title="Response served" />
      <DiagramText x={765} y={252}>
        origin computes /
      </DiagramText>
      <DiagramText x={765} y={274}>
        fetches the response
      </DiagramText>

      <DiagramText x={440} y={380}>
        Conditional revalidation can refresh a tier without a full fetch.
      </DiagramText>
      <DiagramText x={440} y={404}>
        Purge reaches edge + shield — browser copies expire on their own.
      </DiagramText>
    </Figure>
  );
}

/**
 * Routing forwards packets unchanged, NAT rewrites flow addressing, and a
 * proxy terminates one connection and originates another.
 */
export function NatRouterProxyDiagram() {
  return (
    <Figure
      title="Router, NAT, and proxy packet handling compared"
      description="A router forwards packets unchanged. NAT rewrites source or destination addressing within the same flow using mapping-table state, without creating a new connection. A proxy terminates the first connection, including TLS if present, and originates a second connection to the destination."
      caption="Routing forwards packets, NAT rewrites flow addressing, and proxying terminates and re-originates connections."
      viewBox="0 0 880 530"
    >
      <DiagramText x={24} y={70} anchor="start" className={styles.arrowLabel}>
        Router — forwards the packet
      </DiagramText>
      <Node x={24} y={84} w={170} h={92} title="Sender" lines={['packet']} />
      <Node x={350} y={84} w={210} h={92} title="Router" lines={['forwards packets', 'unchanged']} />
      <Node x={676} y={84} w={180} h={92} title="Destination" lines={['same packet']} />
      <Arrow x1={194} y1={130} x2={350} y2={130} label="packet" labelDy={-10} />
      <Arrow x1={560} y1={130} x2={676} y2={130} label="same packet" labelDy={-10} />

      <DiagramText x={24} y={218} anchor="start" className={styles.arrowLabel}>
        NAT — rewrites flow addressing
      </DiagramText>
      <Node x={24} y={232} w={170} h={92} title="Sender" lines={['10.0.0.5:1234']} />
      <Node
        x={350}
        y={232}
        w={210}
        h={92}
        tone="accent"
        title="NAT / NAPT"
        lines={['rewrites address + port', 'same flow continues']}
      />
      <Node x={676} y={232} w={180} h={92} title="Destination" lines={['203.0.113.9:443']} />
      <Arrow x1={194} y1={278} x2={350} y2={278} label="flow starts" labelDy={-10} />
      <Arrow x1={560} y1={278} x2={676} y2={278} label="rewritten flow" labelDy={-10} />
      <DiagramText x={458} y={344}>
        mapping table holds flow state — no new connection
      </DiagramText>

      <DiagramText x={24} y={372} anchor="start" className={styles.arrowLabel}>
        Proxy — ends one connection, starts another
      </DiagramText>
      <Node x={24} y={386} w={170} h={92} title="Sender" lines={['connection 1 (TLS)']} />
      <Node
        x={350}
        y={386}
        w={210}
        h={92}
        tone="warn"
        title="Proxy"
        lines={['terminates connection 1', 'originates connection 2']}
      />
      <Node x={676} y={386} w={180} h={92} title="Destination" lines={['connection 2 (new TLS)']} />
      <Arrow x1={194} y1={432} x2={350} y2={432} label="TLS-1 ends here" labelDy={-10} />
      <Arrow x1={560} y1={432} x2={676} y2={432} label="new TLS" labelDy={-10} />

      <DiagramText x={440} y={512}>
        Port forwarding rewrites the destination only — the server still terminates the protocol.
      </DiagramText>
    </Figure>
  );
}

/**
 * Proxy placement — per workload, per node, or remote — decides identity
 * scope and failure domain, under a shared off-path control plane.
 */
export function ServiceMeshPlacementDiagram() {
  return (
    <Figure
      title="Service mesh proxy placement models"
      description="Three panels under an off-path control plane. Per-workload sidecars give each workload its own proxy and identity. A per-node shared proxy serves several workloads with one node identity. A remote shared proxy sits outside the workload's node, adding an extra hop and a shared failure domain. Dashed arrows show control-plane configuration, which never carries requests."
      caption="Where the proxy sits — per workload, per node, or remote — determines identity scope and failure domain."
      viewBox="0 0 880 490"
    >
      <Node x={190} y={20} w={500} h={58} tone="muted" title="Control plane" />
      <DiagramText x={440} y={70}>
        configuration · discovery · certificates — off-path
      </DiagramText>

      <Zone x={16} y={110} w={272} h={330} label="A · Per-workload sidecar" />
      <Zone x={304} y={110} w={272} h={330} label="B · Per-node shared proxy" tone="accent" />
      <Zone x={592} y={110} w={272} h={330} label="C · Remote shared proxy" />

      <Node x={36} y={150} w={232} h={60} title="Workload A" />
      <Node x={36} y={226} w={232} h={60} tone="accent" title="Proxy A" lines={['own identity']} />
      <Node x={36} y={302} w={232} h={60} tone="accent" title="Proxy B" lines={['own identity']} />
      <Node x={36} y={378} w={232} h={60} title="Workload B" />
      <Arrow x1={152} y1={210} x2={152} y2={222} />
      <Arrow x1={152} y1={286} x2={152} y2={298} />
      <Arrow x1={152} y1={362} x2={152} y2={374} />

      <Node x={324} y={150} w={110} h={60} title="App A" />
      <Node x={444} y={150} w={110} h={60} title="App B" />
      <Node x={324} y={226} w={230} h={60} tone="accent" title="Shared proxy" lines={['one node identity']} />
      <Node x={324} y={302} w={110} h={60} title="App C" />
      <Node x={444} y={302} w={110} h={60} title="App D" />
      <Node x={324} y={378} w={230} h={60} tone="accent" title="Shared proxy" lines={['node 2']} />
      <Arrow x1={379} y1={210} x2={379} y2={222} />
      <Arrow x1={499} y1={210} x2={499} y2={222} />
      <Arrow x1={439} y1={286} x2={439} y2={298} />
      <Arrow x1={379} y1={362} x2={379} y2={374} />
      <Arrow x1={499} y1={362} x2={499} y2={374} />

      <Node x={612} y={150} w={110} h={60} title="App A" />
      <Node x={722} y={150} w={110} h={60} title="App B" />
      <Node x={612} y={302} w={232} h={60} tone="accent" title="Remote proxy cluster" lines={['outside the node']} />
      <Node x={612} y={378} w={232} h={60} tone="muted" title="Destination workloads" lines={['via other nodes']} />
      <Arrow x1={667} y1={210} x2={700} y2={298} />
      <Arrow x1={777} y1={210} x2={756} y2={298} />
      <DiagramText x={722} y={258}>
        extra hop
      </DiagramText>
      <Arrow x1={728} y1={362} x2={728} y2={374} />

      <Arrow x1={152} y1={78} x2={152} y2={106} dashed muted />
      <Arrow x1={440} y1={78} x2={440} y2={106} dashed muted />
      <Arrow x1={728} y1={78} x2={728} y2={106} dashed muted />

      <DiagramText x={152} y={466}>
        failure domain: one workload
      </DiagramText>
      <DiagramText x={440} y={466}>
        failure domain: whole node
      </DiagramText>
      <DiagramText x={728} y={466}>
        failure domain: shared cluster
      </DiagramText>
    </Figure>
  );
}

/**
 * Four sync mechanisms as timelines over the same span: short polls are
 * brief repeated requests, long polls hold each request until data, and
 * SSE/fetch streams and WebSockets keep one connection open.
 */
export function BrowserSyncMechanismsDiagram() {
  return (
    <Figure
      title="Browser-to-backend sync mechanisms as timelines"
      description="Short polling repeats brief requests separated by idle gaps. Long polling holds each request until an event or timeout, then immediately sends the next request. Server-sent events and fetch streaming keep one response open while events flush as they occur, with client writes on separate requests. A WebSocket keeps one connection open with frames flowing in both directions. All four still require cursor-based snapshot and replay to survive reconnects."
      caption="Polling trades idle requests for simplicity; held requests and open connections trade connection state for immediacy."
      viewBox="0 0 880 500"
    >
      <DiagramText x={210} y={52} anchor="start">
        earlier
      </DiagramText>
      <DiagramText x={856} y={52} anchor="end">
        later
      </DiagramText>

      <Node x={24} y={72} w={168} h={60} title="Short polling" lines={['per interval']} />
      {[210, 292, 374, 456, 538, 620, 702, 784].map((x) => (
        <Bar key={x} x={x} y={72} w={54} h={60} tone={x === 538 ? 'accent' : 'muted'} />
      ))}
      <DiagramText x={440} y={152}>
        mostly empty answers — an event waits for the next request
      </DiagramText>

      <Node x={24} y={172} w={168} h={60} title="Long polling" lines={['held for data']} />
      <Bar x={210} y={172} w={190} h={60} tone="accent" />
      <Bar x={412} y={172} w={190} h={60} tone="accent" />
      <Bar x={614} y={172} w={242} h={60} tone="muted" />
      <DiagramText x={305} y={199}>
        held until data
      </DiagramText>
      <DiagramText x={305} y={221}>
        then answered
      </DiagramText>
      <DiagramText x={507} y={199}>
        immediately re-request
      </DiagramText>
      <DiagramText x={507} y={221}>
        timeout is normal flow
      </DiagramText>
      <DiagramText x={735} y={199}>
        still waiting…
      </DiagramText>
      <DiagramText x={735} y={221}>
        or timed out
      </DiagramText>
      <DiagramText x={440} y={252}>
        lower latency than polling; a held request per idle client
      </DiagramText>

      <Node
        x={24}
        y={272}
        w={168}
        h={60}
        tone="accent"
        title="SSE / fetch"
        titleSize={15}
        lines={['one open response']}
      />
      <Bar x={210} y={272} w={646} h={60} tone="accent" />
      <DiagramText x={533} y={299}>
        events flush as they occur
      </DiagramText>
      <DiagramText x={533} y={321}>
        client writes use separate requests
      </DiagramText>
      <DiagramText x={440} y={352}>
        one-way stream; cursor replay only if the backend retains events
      </DiagramText>

      <Node x={24} y={372} w={168} h={60} tone="accent" title="WebSocket" lines={['bidirectional']} />
      <Bar x={210} y={372} w={646} h={60} tone="accent" />
      <DiagramText x={533} y={399}>
        frames flow both ways as they occur
      </DiagramText>
      <DiagramText x={533} y={421}>
        reconnect + resync is application code
      </DiagramText>
      <DiagramText x={440} y={462}>
        every mechanism still needs snapshot + cursor recovery to survive a drop.
      </DiagramText>
    </Figure>
  );
}

/**
 * Four Kubernetes Service types as request paths: ClusterIP serves only
 * in-cluster callers at a virtual IP, NodePort opens the same allocated port
 * on every node IP, LoadBalancer fronts the node port with a provisioned
 * external load balancer, and ExternalName is a DNS CNAME with no proxying.
 */
export function KubernetesServiceTypesDiagram() {
  return (
    <Figure
      title="Kubernetes Service types as request paths"
      description="ClusterIP: a client Pod resolves the Service name to a virtual IP and port, and kube-proxy on the node rewrites the destination to one ready Pod's address and target port. NodePort: an external client connects to any node IP at the allocated node port, which every node forwards to a ready Pod. LoadBalancer: an external client connects to a provisioned external load balancer address, which typically forwards to a node port and on to a ready Pod; some implementations route directly to Pods instead. ExternalName: a client Pod asks cluster DNS, receives a CNAME record naming an external host, and connects to that host directly — no virtual IP, endpoint selection, or proxying exists."
      caption="The type decides where the Service is reachable and who fronts it: node-local rules, a node port on every node, a provisioned external load balancer, or DNS alone."
      viewBox="0 0 880 606"
    >
      <DiagramText x={24} y={28} anchor="start" className={styles.arrowLabel}>
        ClusterIP — internal callers, stable virtual IP (the default)
      </DiagramText>
      <Node x={24} y={42} w={180} h={88} title="Client Pod" lines={['resolves the Service', 'DNS name']} />
      <Node
        x={300}
        y={42}
        w={216}
        h={88}
        tone="accent"
        title="ClusterIP Service"
        lines={['10.96.0.10:80 (virtual IP)', 'kube-proxy picks a Pod']}
      />
      <Node
        x={612}
        y={42}
        w={244}
        h={88}
        title="Pod endpoints"
        lines={['A · 10.32.0.11:8080', 'B · 10.32.0.12:8080']}
      />
      <Arrow x1={204} y1={86} x2={300} y2={86} label="connect" labelDy={-10} />
      <Arrow x1={516} y1={86} x2={612} y2={86} label="DNAT" labelDy={-10} />
      <DiagramText x={440} y={150}>
        reachable only from inside the cluster
      </DiagramText>

      <DiagramText x={24} y={182} anchor="start" className={styles.arrowLabel}>
        NodePort — the same node port on every node IP
      </DiagramText>
      <Node x={24} y={196} w={180} h={88} title="External client" lines={['connects to any', 'node IP']} />
      <Node
        x={300}
        y={196}
        w={216}
        h={88}
        tone="accent"
        title="NodePort Service"
        lines={['192.0.2.20:30080', 'same port on every node']}
      />
      <Node
        x={612}
        y={196}
        w={244}
        h={88}
        title="Pod endpoints"
        lines={['A · 10.32.0.11:8080', 'B · 10.32.0.12:8080']}
      />
      <Arrow x1={204} y1={240} x2={300} y2={240} label="connect" labelDy={-10} />
      <Arrow x1={516} y1={240} x2={612} y2={240} label="forwards" labelDy={-10} />
      <DiagramText x={440} y={304}>
        also keeps the ClusterIP — reachable from outside only where a node IP is routable
      </DiagramText>

      <DiagramText x={24} y={336} anchor="start" className={styles.arrowLabel}>
        LoadBalancer — a provisioned external load balancer fronts the cluster
      </DiagramText>
      <Node x={16} y={350} w={150} h={88} title="External client" lines={['public caller']} />
      <Node
        x={196}
        y={350}
        w={180}
        h={88}
        tone="accent"
        title="External LB"
        lines={['192.0.2.30:80', 'provisioned address']}
      />
      <Node
        x={406}
        y={350}
        w={190}
        h={88}
        tone="accent"
        title="Node + kube-proxy"
        lines={['192.0.2.20:30080', 'DNAT to a ready Pod']}
      />
      <Node
        x={626}
        y={350}
        w={230}
        h={88}
        title="Pod endpoints"
        lines={['A · 10.32.0.11:8080', 'B · 10.32.0.12:8080']}
      />
      <Arrow x1={166} y1={394} x2={196} y2={394} />
      <Arrow x1={376} y1={394} x2={406} y2={394} />
      <Arrow x1={596} y1={394} x2={626} y2={394} />
      <DiagramText x={440} y={458}>
        typical path — some implementations route the load balancer to Pods directly instead
      </DiagramText>

      <DiagramText x={24} y={490} anchor="start" className={styles.arrowLabel}>
        ExternalName — a DNS alias only, no proxying at all
      </DiagramText>
      <Node x={24} y={504} w={180} h={88} title="Client Pod" lines={['resolves the Service', 'DNS name']} />
      <Node
        x={300}
        y={504}
        w={216}
        h={88}
        tone="muted"
        title="Cluster DNS"
        lines={['returns a CNAME record', 'db.external.example.com']}
      />
      <Node
        x={612}
        y={504}
        w={244}
        h={88}
        title="External system"
        lines={['outside the cluster', 'no virtual IP · no selection']}
      />
      <Arrow x1={204} y1={548} x2={300} y2={548} label="lookup" labelDy={-10} />
      <Arrow x1={516} y1={548} x2={612} y2={548} label="direct" labelDy={-10} />
    </Figure>
  );
}

/**
 * What cluster DNS returns differs by Service kind: a normal ClusterIP
 * resolves to one stable virtual IP that kube-proxy redirects, while a
 * headless Service resolves to the individual ready Pod addresses and the
 * client connects to a Pod directly.
 */
export function KubernetesDnsOutcomesDiagram() {
  return (
    <Figure
      title="Cluster DNS answers for a normal Service versus a headless Service"
      description="Normal ClusterIP Service: the caller resolves the Service name and DNS returns a single address record pointing at the Service virtual IP; the caller connects to that virtual IP and kube-proxy redirects to a ready Pod, so Pod churn is invisible. Headless Service with clusterIP set to None: DNS returns one address record per ready Pod, and the caller connects straight to a Pod IP, choosing the endpoint itself with no virtual IP and no kube-proxy redirection."
      caption="A normal Service hides Pod churn behind one virtual IP; a headless Service hands the caller the Pod addresses themselves."
      viewBox="0 0 880 348"
    >
      <DiagramText x={24} y={28} anchor="start" className={styles.arrowLabel}>
        Normal ClusterIP — DNS returns one stable virtual IP
      </DiagramText>
      <Node x={24} y={42} w={180} h={84} title="Caller Pod" lines={['resolves checkout.shop']} />
      <Node
        x={300}
        y={42}
        w={216}
        h={84}
        tone="accent"
        title="Cluster DNS"
        lines={['A record → 10.96.0.10', 'the Service virtual IP']}
      />
      <Node
        x={612}
        y={42}
        w={244}
        h={84}
        tone="accent"
        title="Service virtual IP"
        lines={['10.96.0.10:80', 'kube-proxy → ready Pod']}
      />
      <Arrow x1={204} y1={84} x2={300} y2={84} label="lookup" labelDy={-10} />
      <Arrow x1={516} y1={84} x2={612} y2={84} label="connect" labelDy={-10} />
      <DiagramText x={440} y={146}>
        Pod addresses churn underneath — the caller never sees them
      </DiagramText>

      <DiagramText x={24} y={188} anchor="start" className={styles.arrowLabel}>
        Headless (clusterIP: None) — DNS returns every ready Pod address
      </DiagramText>
      <Node x={24} y={202} w={180} h={84} title="Caller Pod" lines={['resolves checkout.shop']} />
      <Node
        x={300}
        y={202}
        w={216}
        h={84}
        tone="accent"
        title="Cluster DNS"
        lines={['A records → each ready Pod', '10.32.0.11 · 10.32.0.12']}
      />
      <Node
        x={612}
        y={202}
        w={244}
        h={84}
        title="Pods, directly"
        lines={['caller picks an endpoint', 'no virtual IP · no kube-proxy']}
      />
      <Arrow x1={204} y1={244} x2={300} y2={244} label="lookup" labelDy={-10} />
      <Arrow x1={516} y1={244} x2={612} y2={244} label="connects" labelDy={-10} />
      <DiagramText x={440} y={306}>
        discovery, not load balancing — endpoint choice moves into the client
      </DiagramText>
    </Figure>
  );
}
