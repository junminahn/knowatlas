# Keeping browser and backend state in sync

A browser page cannot accept an unsolicited inbound connection from a backend. Every “push” mechanism therefore starts from a browser-initiated connection or request, except web push, where a push service the browser already trusts delivers to a service worker (a background script the browser keeps registered for the site) while the page is closed. Synchronization is the discipline of keeping the backend’s authoritative state and the browser’s copy consistent within a stated freshness bound — not a synonym for real time. The mechanism is the easy part; reconnect, resumption, ordering, authorization, and delivery across intermediaries decide whether the result is correct.

*Audience: engineers designing live updates between a browser client and a backend. Assumes: Hypertext Transfer Protocol (HTTP) request/response basics and the intermediary vocabulary in [Traffic management in web systems](/docs/networking/overview.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=networking/realtime-sync).

## Start from the sync requirements, not the mechanism[​](#start-from-the-sync-requirements-not-the-mechanism "Direct link to Start from the sync requirements, not the mechanism")

Answer these before naming a transport:

* **Direction.** Does data flow only from backend to browser (notifications, feeds, progress), only browser to backend (uploads, telemetry), or both ways during a session (chat, collaborative editing)?
* **Freshness bound.** How stale may the browser copy be, worst case? “Eventually” and “immediately” lead to different designs; short polling has a computable bound; a held or open connection is fast while healthy but has no worst-case bound until its failure is detected.
* **What moves.** A full **snapshot** (complete current state), a **delta/change event** (“message 42 was read”), or an **operation** (“apply patch X”)? Deltas are small but require gap handling; snapshots are self-healing but costly at high frequency.
* **Initiation.** Who may originate changes — only the backend, only this browser, other users, or external systems?
* **Loss tolerance.** May an update be dropped and recovered by refetch, or must every event be applied exactly in order? End-to-end exactly-once delivery is not a realistic promise across reconnects; design for at-least-once delivery (an event may arrive more than once but is not lost) with idempotent application (applying the same event twice has the same effect as applying it once), or at-most-once delivery (an event may be lost) with explicit resync.
* **Closed-page reach.** Must the user be reached when no page is open? That requirement alone points at web push and excludes everything else in this guide.

Separate the **sync protocol** from its transport. A durable shape is: subscribe or start buffering events, fetch a snapshot carrying a cursor (a server-assigned, monotonically increasing position per stream or topic), then apply change events after that cursor, and re-snapshot whenever the event stream reports a gap. The same protocol can run over polling, a stream, or a socket, which is what makes transport fallbacks and later upgrades cheap. The backend remains authoritative; optimistic browser updates (applied in the browser before confirmation) are provisional until the backend confirms them.

## Compare the mechanisms[​](#compare-the-mechanisms "Direct link to Compare the mechanisms")

| Mechanism                | How data moves                                                                               | Best fit                                                        | Main cost                                                                                |
| ------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Request on demand        | Ordinary request/response after a user action, focus change, or mutation                     | Most form-and-list screens; the default                         | Stale until the next fetch; no idle cost                                                 |
| Short polling            | Browser repeats a request on an interval                                                     | Minute-scale freshness, simple or restrictive paths             | Requests while idle; freshness waits for the next poll                                   |
| Long polling             | Browser sends a request the backend holds until data or a timeout, then immediately re-sends | Near-push latency with plain HTTP semantics                     | Backend holds a request per client; timeouts at every hop matter                         |
| Server-Sent Events (SSE) | One HTTP response stream, backend to browser, with browser-managed reconnect                 | One-way live updates: feeds, notifications, progress            | No browser-to-backend channel on the stream; reconnect/resume still needs server support |
| Fetch streaming          | `fetch()` response body read chunk by chunk as a stream                                      | One-way updates needing POST, custom headers, or binary framing | Framing, reconnect, heartbeat detection, and backoff are application code                |
| WebSocket                | Bidirectional framed messages over one connection                                            | Interactive sessions where both sides send at any time          | Stateful connections; no built-in reconnect or resumption                                |
| WebTransport             | Reliable streams and unreliable datagrams over HTTP/3                                        | High-rate streams that tolerate datagram loss, where supported  | Support and intermediary paths still vary; needs a fallback                              |
| WebRTC DataChannel       | Peer-to-peer data channels negotiated through a signaling path                               | Browser-to-peer or browser-to-media collaboration               | Connection establishment is a subsystem of its own                                       |
| Web Push                 | Backend to a push service to the browser’s service worker                                    | Reaching a closed browser                                       | Asynchronous, best-effort, notification-shaped; not a state channel                      |

Polling trades idle requests for simplicity; held requests and open connections trade connection state for immediacy.

The timeline shape is the decision in miniature: polling trades idle requests for simplicity, long polling trades held requests for lower latency, and an open stream or socket trades connection state for immediacy. Everything after this comparison is about living with the row chosen.

## Polling: short and long[​](#polling-short-and-long "Direct link to Polling: short and long")

**Short polling** is a scheduled fetch. Its worst-case staleness is roughly the interval plus request duration, and an event that occurs just after a poll waits almost a full interval. Conditional requests (for example `ETag`/`If-None-Match`, answered with `304` Not Modified) shrink payloads but not request count. Jitter the interval so many clients do not synchronize into a herd, slow down or pause while the document is hidden, and poll immediately after the user acts rather than waiting for the timer.

**Long polling** inverts the wait: the client sends a request, the backend holds it until a change is available or a hold timeout expires, and the client immediately sends the next request. A timeout is normal protocol flow, not an error. Latency approaches push, and the traffic remains ordinary HTTP requests that intermediaries already understand. The costs are a held request — and on some stacks a worker or thread — per idle client, and a hold time that must stay below the smallest idle timeout anywhere on the path. That smallest timeout is found by testing the actual chain, not by assuming a value; see [bounding buffering and timeouts](/docs/networking/reverse-proxies.md#bound-buffering-streaming-limits-and-timeouts).

Choose polling when the freshness bound is forgiving or the network path is restrictive enough that held connections are unreliable. It is also the fallback transport behind fancier mechanisms, which is why the snapshot-and-cursor protocol should be transport-independent from the start.

## One-way streaming: SSE and fetch streams[​](#one-way-streaming-sse-and-fetch-streams "Direct link to One-way streaming: SSE and fetch streams")

**Server-Sent Events (SSE)** is an HTTP response of media type `text/event-stream`. The backend writes `data:` lines, optionally named events (`event:`), event identifiers (`id:`), heartbeat comments (lines beginning with `:`), and a recommended retry delay (`retry:`). The browser’s `EventSource` parses the stream and manages reconnection: after a drop it reconnects automatically and sends the last event identifier it applied as a `Last-Event-ID` header, if that event carried an identifier — so every event that must be resumable needs an identifier; an event without one cannot be positioned for replay. Resume therefore works when the backend retains events by identifier and can replay after the cursor, or instructs a fresh snapshot — the browser mechanism alone guarantees neither.

`EventSource` constraints to design around: the connection is a GET with no custom request headers (cookies can be included with `withCredentials`), the stream is one-way, and each open stream consumes a connection from the browser’s per-host pool — HTTP/2 multiplexing removes that pressure where the path supports it. Client mutations still travel as ordinary requests, which is often a feature: authorization and idempotency for writes stay in the normal request path.

**Fetch streaming** reads a `fetch()` response body incrementally. It lifts the `EventSource` limits — POST, custom headers such as `Authorization`, binary payloads, and `AbortController` cancellation — at the price of doing everything manually: framing, because stream chunks are arbitrary byte boundaries rather than messages (use newline-delimited JSON, length prefixes, or an event format of your own and parse across chunk edges), reconnect with the cursor, backoff, and heartbeat detection. Feature-detect `response.body` in target environments instead of assuming it, and keep an SSE or polling fallback where coverage matters.

For both, intermediaries must flush events promptly and must not buffer the response into one late delivery; an event stream behind a buffering proxy is polling with worse latency. Mark streaming responses non-cacheable for shared caches, and test every hop — proxy, load balancer, web application firewall — with the real protocol, per [handling each connection and protocol deliberately](/docs/networking/reverse-proxies.md#handle-each-connection-and-protocol-deliberately).

## Bidirectional connections: WebSocket[​](#bidirectional-connections-websocket "Direct link to Bidirectional connections: WebSocket")

The **WebSocket Protocol** ([RFC 6455](https://datatracker.ietf.org/doc/html/rfc6455)) upgrades an HTTP connection into framed, bidirectional messages with preserved message boundaries (text or binary). It suits sessions where either side initiates at any time: chat, presence, collaborative editing, interactive control. Bootstrapping over HTTP/2 and HTTP/3 is specified by extended CONNECT ([RFC 8441](https://datatracker.ietf.org/doc/html/rfc8441), [RFC 9220](https://datatracker.ietf.org/doc/html/rfc9220)), but browser and intermediary support for those variants varies; test the target path instead of assuming the upgrade form.

What WebSocket does not provide is just as important. The browser API has no automatic reconnection, no resumption, and no application heartbeat primitive client code can send as a protocol ping — detect silence with application-level messages and a deadline, close, and reopen. On (re)connect, re-run the sync protocol: handshake, present the last applied cursor, replay or re-snapshot, then resume live messages. Order matters inside that sequence: subscribe or start buffering before taking the snapshot, so no event falls between the two (for example, snapshot at cursor *C* with events buffered from that moment, then apply buffered events with identifiers greater than *C*).

Treat every incoming frame as untrusted input — schema, size bounds, rate limits, and per-object authorization — regardless of who authenticated the handshake. Bound outbound queues per connection: a slow consumer must trigger merging of droppable updates into their latest value (presence, progress) or a close-and-resync for updates that must not be lost, never unbounded buffering.

## Specialized transports: WebTransport and WebRTC DataChannels[​](#specialized-transports-webtransport-and-webrtc-datachannels "Direct link to Specialized transports: WebTransport and WebRTC DataChannels")

**WebTransport** builds reliable streams and unreliable datagrams on HTTP/3. Datagrams may be dropped or reordered, so they fit telemetry, game state, or media control where a fresher value supersedes a lost one; reliable streams fit ordered delivery. As of December 2026 the browser API specification (World Wide Web Consortium, W3C) is a Candidate Recommendation snapshot and the HTTP/3 binding is still an Internet Engineering Task Force (IETF) draft, and User Datagram Protocol (UDP) paths are absent on many networks, and intermediary support is uneven. Adopt it behind feature detection with a WebSocket, SSE, or polling fallback, not as the only path, and re-check specification status before committing a design.

A **WebRTC DataChannel** is a peer-to-peer channel (Stream Control Transmission Protocol over Datagram Transport Layer Security) reached through `RTCPeerConnection`, with establishment negotiated over a separate signaling path and connection setup through restrictive networks handled as its own subsystem. It fits browser-to-peer and browser-to-media data flows. General browser-to-backend state sync rarely needs it, because the backend usually is not a peer — and when it is one, a relay or media server terminates the peer leg.

Neither replaces the sync protocol. Whichever transport carries events, cursor-based resumption and snapshot recovery remain application responsibilities.

## Reaching a closed browser: web push[​](#reaching-a-closed-browser-web-push "Direct link to Reaching a closed browser: web push")

**Web Push** is the only mechanism here that works when no page is open. The browser application registers a service worker and creates a push subscription; the backend sends an encrypted payload to the subscription’s push service using the Web Push Protocol ([RFC 8030](https://datatracker.ietf.org/doc/html/rfc8030)), identifying itself with Voluntary Application Server Identification for Web Push (VAPID, [RFC 8292](https://datatracker.ietf.org/doc/html/rfc8292)); the push service delivers to the user agent, which wakes the service worker to display a notification or act.

Treat push as a wake-up hint, never as the state channel: delivery is asynchronous and best-effort, messages can be delayed, merged, expired, or dropped under the per-message time-to-live and urgency choices the sending backend selects, and payloads are intentionally small. The normal pattern is “something changed — open the application and fetch authoritative state.” Protect subscription endpoints like credentials (they are bearer capabilities for that device), store them per user and device, delete them on logout, and remove endpoints the push service reports as gone. A server-side **webhook** is backend-to-backend notification and cannot address a browser page directly; web push is the browser-facing counterpart.

## Make reconnects resume, not restart[​](#make-reconnects-resume-not-restart "Direct link to Make reconnects resume, not restart")

Connections fail: Wi-Fi roams, proxies restart, deployments drain, laptops sleep. Design every mechanism for the reconnect, not the steady state.

1. **Assign cursors server-side.** A per-stream or per-topic monotonic sequence (not wall-clock time alone, which skews) lets the client state “I have applied through *N*.”
2. **Retain a bounded event window.** On reconnect, replay events after *N* if still retained; otherwise answer “resync required” and send a fresh snapshot at a new cursor.
3. **Make application idempotent.** Deduplicate by event identifier and apply upserts/deletes so replayed or duplicated events converge instead of corrupting state.
4. **Back off with jitter.** Grow reconnect delays per attempt, reset after a successful sync, honor `Retry-After` on `429` (rate limited) or `503` (unavailable), and retry promptly when the browser reports connectivity restored — cautiously, without a fleet-wide thundering herd. Browser-managed SSE reconnection is the exception: the browser controls the cadence, using the server’s recommended `retry:` delay when one is sent.
5. **Mind browser lifecycle.** Hidden tabs throttle timers and radios; pause or slow polling when hidden, and prefer a resumable connection over wakeful frequent requests. Multiple tabs each opening their own stream multiply connections and presence noise: share one connection through a leader tab or a shared worker (a worker script shared by the site’s tabs) where the complexity is justified, using same-origin tab messaging such as `BroadcastChannel` — which synchronizes tabs inside one browser, not browser and backend.

## Keep intermediaries from breaking long-lived connections[​](#keep-intermediaries-from-breaking-long-lived-connections "Direct link to Keep intermediaries from breaking long-lived connections")

Polling survives intermediaries almost by accident; held requests, streams, and sockets expose every timer and buffer on the path.

* **Find the smallest idle timeout** among browser, proxies, load balancer, firewall, and backend, then set hold times and heartbeat intervals comfortably below it. Heartbeat comments or application messages also prove liveness in both directions; a silently dead connection that neither side notices is worse than a closed one.
* **Disable buffering and flush per event** at each HTTP hop, and bound concurrent streams, connections per user, and per-connection queues. compression or inspection tiers that buffer whole responses to save processing break incremental delivery; test them explicitly.
* **Plan drains.** Deployments must stop new assignments and close existing streams and sockets within a bounded window, with clients reconnecting to the new version and resyncing by cursor; account for this in [draining](/docs/networking/load-balancing.md#drain-before-removal) and [health and rollout](/docs/networking/architecture-selection.md#make-health-checks-and-draining-agree).
* **Test the hostile cases:** idle connections across every hop, network switches mid-stream, proxy restarts, slow consumers, sockets that silently stop responding, and a backend that accepts connections but stops sending.

## Authenticate the connection, authorize every message[​](#authenticate-the-connection-authorize-every-message "Direct link to Authenticate the connection, authorize every message")

Authentication at connect time proves who opened the channel; it does not authorize every later subscription or message.

* Short polling and fetch-based designs reuse ordinary per-request authentication ([browser ↔ backend authentication](/docs/authentication/browser-backend.md) owns credential custody). `EventSource` and the browser WebSocket API cannot set an `Authorization` header, so use the ambient session credential where the design allows, or mint a short-lived, single-use ticket from an authenticated request and redeem it at connect. Credentials in URLs are recorded by browsers, proxies, and logs: if a ticket must appear in a URL, keep it seconds-lived and single-use, and never place a long-lived access token there. If a token is sent as the first WebSocket message instead, the connection is unauthenticated until that exchange completes — bound that window tightly, rate-limit unauthenticated connections, and expose no privileged channel before it succeeds.
* **Validate `Origin` on WebSocket handshakes server-side.** WebSockets are not preflighted like Cross-Origin Resource Sharing (CORS) requests, so without an origin allowlist any site can open a socket in a victim’s browser carrying ambient cookies (Cross-Site WebSocket Hijacking). SSE and fetch connections are ordinary HTTP requests and CORS rules apply as usual.
* **Authorize each subscription and message** against the authenticated principal (the user, device, or workload identity established at connect): its topic (named channel), tenant, object ownership, and rate. A connected chat client is not thereby entitled to every room; a metrics stream is not entitled to other tenants’ series.
* **Revisit authorization during long connections.** Polling rechecks credentials every request; a socket accepted an hour ago may outlive a revoked session, a changed role, or a removed tenant. Revalidate periodically or on sensitive subscriptions, and close or downgrade the connection when the underlying grant ends. Coordinate session termination with [logout layers](/docs/authentication/flow-patterns.md#logout-is-more-than-clearing-browser-state): clearing browser state does not close server-side subscriptions.

## Scale fan-out beyond one instance[​](#scale-fan-out-beyond-one-instance "Direct link to Scale fan-out beyond one instance")

A persistent mechanism turns each idle client into connection state on some backend instance: memory, file descriptors, buffers, and a share of the connection pool. Short polling avoids held state and scales per request; held requests, streams, and sockets must be capacity-planned by concurrent connections and messages per second, including the fan-out multiplier when one event goes to many recipients.

Sticky placement alone does not scale a stream. If the instance holding a browser’s socket is not the instance where an event occurs, delivery still needs a shared path: publish events to a broker (a shared intermediary routing publish/subscribe messages — the delivery models are compared in [Message queues and event streaming](/docs/messaging/messaging-systems.md#compare-the-delivery-models)) or pub/sub topic that every instance subscribes to, keep a presence/connection registry mapping users to the instance holding their connection, and deliver only locally held connections from each instance. Treat registry entries as perishable — a crashed instance leaves stale mappings, so delivery failures must trigger resync rather than silent loss. The broker protocol itself (over WebSocket or otherwise) is an application layer above the transports compared here; it does not change the reconnect and authorization rules.

Overload behavior must be explicit: shed or merge droppable updates, apply backpressure (slow producers when consumers fall behind) to producers, cap connections per user/device, and load-test the reconnect storm after an outage or deployment, when every client reconnects and re-snapshots at once.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Closed browser must be reached?** Web push as a hint, authoritative fetch on open.
2. **One-way or bidirectional?** Server-to-browser only favors SSE or fetch streaming (or polling); frequent client-initiated messages during a session favor WebSocket.
3. **Freshness bound.** Minutes: short polling or refetch triggers suffice. Sub-second to seconds, at idle-friendly cost: a stream, socket, or long poll.
4. **Must every event survive?** Require cursors, retention, replay, and idempotent application — transport-independent protocol work that no mechanism supplies for free.
5. **Path reality.** UDP blocked, upgrades stripped, aggressive idle timeouts, or buffering intermediaries? Test the actual chain; polling and long polling degrade most gracefully.
6. **Fan-out scale.** Many idle connections or one-to-many events require the broker/registry design above, whichever transport front-ends it.
7. **Exotic transports last.** WebTransport datagrams or WebRTC DataChannels only when their specific strengths (partial reliability, peer topology) are required and a fallback exists.

Common failure shapes to test against: silent staleness after a connection dies without either side noticing; duplicated or replayed events applied twice; a subscription granted at connect outliving its authorization; an event published on the wrong instance and never delivered; and a reconnect storm that re-snapshots a fleet into an outage.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* State a freshness bound, direction, and loss policy per stream; choose the simplest mechanism that meets them.
* Implement the sync protocol (snapshot, cursor, replay-or-resync, idempotent apply) independently of transport.
* Set heartbeat and hold times below the measured smallest idle timeout on the full path; flush per event and disable inappropriate buffering/caching at every hop.
* Authenticate at connect, authorize per subscription and message, validate WebSocket `Origin`, keep credentials out of URLs, and revalidate long-lived connections.
* Bound connections per user, per-connection queues, message rates and sizes, and retained event windows; define overload shedding.
* Fan out through a shared pub/sub path with a perishable connection registry; never assume sticky placement delivers events.
* Back off reconnects with jitter, honor `Retry-After`, pause wasteful polling in hidden tabs, and coordinate multi-tab connections.
* Drain streams and sockets on deploy and certificate or configuration change; verify clients resync by cursor to the new version.
* Load-test idle connections, slow consumers, network roams, intermediary restarts, and the post-outage reconnect storm.

## Next[​](#next "Direct link to Next")

* Continue to [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) to compose the chosen mechanism into the full request path, including budgets and draining.
* Continue to [System Design Case Studies](/docs/system-design/read-receipts.md) for worked designs built on this sync protocol: read cursors, checkpointed progress, live location, and cancellable streams.
* Revisit [Browser ↔ backend authentication](/docs/authentication/browser-backend.md) for the credential custody each mechanism assumes.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [Server-Sent Events — HTML Standard (WHATWG)](https://html.spec.whatwg.org/multipage/server-sent-events.html)
* [Fetch Standard (WHATWG)](https://fetch.spec.whatwg.org/)
* [Streams Standard (WHATWG)](https://streams.spec.whatwg.org/)
* [The WebSocket Protocol — RFC 6455](https://datatracker.ietf.org/doc/html/rfc6455)
* [Bootstrapping WebSockets with HTTP/2 — RFC 8441](https://datatracker.ietf.org/doc/html/rfc8441)
* [Bootstrapping WebSockets with HTTP/3 — RFC 9220](https://datatracker.ietf.org/doc/html/rfc9220)
* [HTTP Datagrams and the Capsule Protocol — RFC 9297](https://datatracker.ietf.org/doc/html/rfc9297)
* [WebTransport over HTTP/3 — IETF draft-ietf-webtrans-http3](https://datatracker.ietf.org/doc/draft-ietf-webtrans-http3/)
* [WebTransport — W3C](https://www.w3.org/TR/webtransport/)
* [WebRTC: Real-Time Communication in Browsers — W3C](https://www.w3.org/TR/webrtc/)
* [Generic Event Delivery Using HTTP Push — RFC 8030](https://datatracker.ietf.org/doc/html/rfc8030)
* [Voluntary Application Server Identification for Web Push — RFC 8292](https://datatracker.ietf.org/doc/html/rfc8292)
* [Push API — W3C](https://www.w3.org/TR/push-api/)
