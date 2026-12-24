# Adaptive bitrate: switch quality without stalling

Adaptive bitrate streaming is media delivery, not web-page rendering: the problem is choosing the quality of successive chunks of video during playback, not deciding when or where HyperText Markup Language (HTML) is produced, as covered in [Ways to render a web page](/docs/rendering/rendering-strategies.md). The same video is prepared at several quality levels, delivered through a content delivery network (CDN) as small pieces, and the player changes level mid-playback as network conditions change.

An **adaptive bitrate (ABR)** player repeatedly asks whether the current connection and the video already downloaded ahead can support the next piece at a higher, the same, or a lower quality. Its goal is continuous playback at the highest quality the connection can sustain — not the highest quality it can reach for one moment.

*Audience: engineers designing video playback delivered over HyperText Transfer Protocol (HTTP). Assumes: basic HTTP request/response concepts; caching and edge-delivery contracts are owned by [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md), and page-production choices by [Ways to render a web page](/docs/rendering/rendering-strategies.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/adaptive-bitrate-streaming).

Exercise scope

This guide is a design exercise built around a video playback case. It teaches decisions about renditions, segments, manifests, and player adaptation, and it makes no claim about the undisclosed internals of any real product or streaming service.

## The problem: one encode cannot fit every connection[​](#the-problem-one-encode-cannot-fit-every-connection "Direct link to The problem: one encode cannot fit every connection")

A single fixed-quality file makes the same promise to every viewer. Encode it richly and a viewer on a slow or congested connection cannot download it as fast as it plays; encode it leanly and a viewer on a fast connection is stuck with a poor picture forever. No single quality is right for all viewers, and conditions for one viewer change during a single viewing — a connection that starts strong can weaken minutes later.

The player, not the publisher, is where those conditions become visible. That pushes the design toward preparing several encodings in advance and letting playback choose among them piece by piece, instead of guessing one quality per session at the start.

| Fixed choice              | What goes wrong                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------- |
| One high-quality file     | Stalls on slower connections that cannot sustain its data rate                      |
| One low-quality file      | Plays everywhere but wastes capacity that faster connections could have used        |
| Adaptive segments (below) | Fetches the rung that fits now, switches at segment boundaries as conditions change |

## Model: a ladder of renditions, cut into aligned segments[​](#model-a-ladder-of-renditions-cut-into-aligned-segments "Direct link to Model: a ladder of renditions, cut into aligned segments")

### Rendition ladder[​](#rendition-ladder "Direct link to Rendition ladder")

A **rendition ladder** is the set of encodings of the same video at different qualities, from lean to rich. **Bitrate** is the amount of data needed to represent each second of encoded video, usually measured in bits per second: a rendition with a higher bitrate generally carries a larger picture, a smoother frame rate, or fewer compression artifacts, and its pieces are correspondingly larger to download. Each rung of the ladder (one quality level) is priced in bitrates the player can compare against measured throughput.

Design the ladder to cover the connections and screens you actually serve. Rungs that are too sparse leave gaps — an estimate landing between rungs forces a choice between wasting capacity on the lower rung and risking a stall on the upper one — while rungs nobody can use cost encoding and storage without improving any playback.

### Segmentation[​](#segmentation "Direct link to Segmentation")

**Segmentation** cuts every rendition into short pieces, typically a few seconds of video each, and makes each piece available in every rendition. The piece is the unit of adaptation: the player fetches one segment at a time and may choose a different rendition for the next segment, so quality can change during playback without restarting anything.

Segment duration trades responsiveness against overhead. Shorter segments let the player react sooner and keep live broadcasts close to real time, but multiply requests and give the player fewer bytes per measurement; longer segments are cheaper to fetch and serve, but delay both quality changes and live latency by up to a segment's length.

### Segment alignment[​](#segment-alignment "Direct link to Segment alignment")

**Segment alignment** means every rendition is cut at the same playback timestamps, so segment *n* of each rendition covers exactly the same seconds of the video. Because of that alignment, the player can switch renditions at a segment boundary and continue seamlessly — no gap in the timeline, no repeated or skipped frames — which is what makes mid-playback switching possible at all. Misaligned renditions break the bargain: a switch would land mid-segment or between mismatched time ranges, and continuity would depend on buffering or trimming tricks rather than on the published structure.

### Manifest[​](#manifest "Direct link to Manifest")

A **manifest** is an index listing the renditions and segments the player consults before fetching anything. It tells the player which renditions exist, what each costs in bitrate, and where each segment of each rendition can be fetched. Two formats are worth naming: HTTP Live Streaming (HLS) playlists, and the Media Presentation Description (MPD) used by Dynamic Adaptive Streaming over HTTP (DASH). This guide treats both as format names only; the design below is the same either way, because both publish a ladder of aligned segments for the player to choose from.

For a finished video on demand, the manifest is stable once published. For a live broadcast it grows segment by segment, so the player must re-read it on a cadence to learn what new pieces exist — a freshness problem handled under CDN delivery below.

Adaptation is a per-segment player decision over an aligned ladder, buffered ahead so switches never wait on the network.

## Design rules[​](#design-rules "Direct link to Design rules")

### Prepare on the server, decide in the player[​](#prepare-on-the-server-decide-in-the-player "Direct link to Prepare on the server, decide in the player")

The server's job is preparation: encode the ladder, cut aligned segments, publish the manifest, and serve segments reliably. The adaptation decision — which rendition to fetch next — belongs in the player, because the player is where bandwidth is observed: it can time its own segment downloads, count its own buffer, and see the device it is playing on. A server choosing per-viewer quality in advance would be guessing at last-mile conditions it cannot measure. The server may still constrain the choice — for example by publishing only renditions the service offers, or suggesting a starting rendition — but the per-segment decision follows the player's measurements.

The player loop is:

1. Consult the manifest for the renditions and the segment corresponding to the next playback time.
2. Fetch that segment at the currently chosen rendition.
3. Measure the download, update the bandwidth estimate, and update the buffer with the seconds now downloaded ahead.
4. Choose the rendition for the following segment and switch, if the rules below say to, at the segment boundary.

If a segment fetch is slow or fails, alignment gives the player a recovery path: the same seconds exist in every rendition, so it can retry the same time range at a lower rendition instead of abandoning that part of the timeline.

### Estimate bandwidth from segment downloads, then smooth it[​](#estimate-bandwidth-from-segment-downloads-then-smooth-it "Direct link to Estimate bandwidth from segment downloads, then smooth it")

**Bandwidth estimation** means measuring throughput from completed segment downloads — segment size divided by download time — and treating the result as the player's best current estimate of connection capacity. Single measurements are noisy: a brief burst, a slow start, or a varying scene can badly misstate capacity, and a nominal rendition bitrate is itself an average whose individual segments vary in size.

So estimate conservatively and smooth:

* **Smooth the measurements** — average recent segments, weighting recent ones more, or track a cautious percentile — rather than trusting the last download alone. React to sustained change, not to one fast or slow segment.
* **Keep headroom.** Choose a rendition whose bitrate sits comfortably below the estimate, not at its ceiling, leaving margin for estimation error and for the next segment to meet a dip.
* **Discount unrepresentative samples.** A tiny first segment or a download that mostly waited for the server says little about steady throughput; measure transfer time, not just total round-trip time.

### Manage the buffer, not just the estimate[​](#manage-the-buffer-not-just-the-estimate "Direct link to Manage the buffer, not just the estimate")

The **buffer** is the number of seconds of video the player has already downloaded ahead of the playhead (the current playback position) but not yet played. It is a bank of safety time: while the buffer holds seconds, playback continues even if the next download slows. Bandwidth estimates say how fast the connection seems now; the buffer says how long playback can survive being wrong.

Two switching styles use that signal differently:

* **Throughput-based switching** picks the highest rendition the smoothed bandwidth estimate can sustain. It reacts quickly to capacity changes, but an estimate that lags a sudden drop can commit the player to a segment it cannot finish in time.
* **Buffer-based switching** picks quality from buffer health: a healthy buffer permits trying a higher rendition or riding out a dip, while a low buffer forces a lower rendition even if the last download was fast. It protects against stalls directly, at the cost of trusting fewer outside signals.
* **Combined switching** — the robust default — uses the bandwidth estimate to bound what is affordable and the buffer to decide how much risk to take: upgrade only when both estimate and buffer allow it, downgrade the moment either says playback is threatened.

The buffer also prices startup. Waiting to fill a large buffer before playing delays the first picture but banks safety seconds; starting quickly at a modest rendition with a small buffer gets video on screen sooner and can climb the ladder afterward. Startup latency and stall risk trade directly against each other, so choose the starting policy deliberately and measure both.

### Switch down fast, up cautiously[​](#switch-down-fast-up-cautiously "Direct link to Switch down fast, up cautiously")

**Hysteresis** here means making upward and downward switches obey different conditions, so the player does not reverse itself on every measurement. Without it, a connection hovering near a rung boundary produces oscillation: quality pumps up and down segment after segment, which viewers see as distracting quality thrashing and which wastes downloads on renditions that are immediately abandoned.

The asymmetric rule that prevents it:

* **Switch down promptly** when the bandwidth estimate falls sharply or the buffer drains toward danger. Playback continuity matters more than picture quality, and a fast downgrade is cheap insurance taken at a segment boundary.
* **Switch up only on sustained evidence** — headroom above the next rung's bitrate across several segments and a healthy buffer — and preferably by one rung at a time, so a brief burst cannot trigger a climb the connection cannot keep.

### Respect device limits[​](#respect-device-limits "Direct link to Respect device limits")

A rendition the device cannot usefully decode or display buys nothing. Cap the player's choices at what the screen can show and the decoder can handle, so a fast connection and a small screen do not fetch a rich rendition whose extra detail is never visible, and a constrained device is not offered rungs it would fail to play.

### Deliver immutable segments and fresh manifests through a CDN[​](#deliver-immutable-segments-and-fresh-manifests-through-a-cdn "Direct link to Deliver immutable segments and fresh manifests through a CDN")

Once published, a finished segment never changes, which makes it an ideal shared-cache object: give segments versioned, immutable Uniform Resource Locators (URLs) and long-lived treatment under the contract in [Choose an invalidation strategy](/docs/networking/cdn-and-waf.md#choose-an-invalidation-strategy) and [Make HTTP caching an explicit contract](/docs/networking/cdn-and-waf.md#make-http-caching-an-explicit-contract). The manifest is the opposite case: it selects those immutable pieces, so it needs the shorter, careful treatment described in [Write and test a route-level cache contract](/docs/networking/cdn-and-waf.md#write-and-test-a-route-level-cache-contract), and for live broadcasts it must stay fresh as new segments appear at the edge.

Live delivery stresses both halves: each new segment is immutable once published, but it appears continuously and the first requests for it cannot be cache hits everywhere yet, while the manifest announcing it must not be served stale. Test the live edge — segment publication, manifest refresh cadence, and cache behavior for the newest segment — rather than assuming on-demand behavior carries over.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Oscillation (thrashing).** Switching up and down every few segments as estimates hover near a boundary. The picture quality visibly pumps, downloads are wasted on abandoned renditions, and no rendition stays long enough to be judged. Hysteresis and smoothing are the fix; measure switch frequency, not just average quality.
* **Buffer underrun (stalling).** The playhead catches up to the downloaded-ahead seconds because fetches ran slower than playback — the player committed to a rendition above sustained throughput, or reacted too slowly to a drop. Playback pauses to refill the buffer. Prevent it with buffer-based downgrades and headroom, not by hoping estimates stay accurate.
* **Stuck at low quality.** Overly conservative smoothing, excessive headroom, or up-switch rules that demand too much evidence leave the player on a lean rung long after capacity recovered. It never stalls and never looks good. Watch time-at-each-rung and recovery time after bandwidth improves, and loosen upward rules that never fire.
* **Startup delay from over-buffering.** Insisting on a deep buffer — or a first segment at a rich rendition — before showing anything makes playback feel broken on slow connections, even though steady-state playback would be fine. Start modestly and climb, balancing first-frame time against early stall risk.
* **Live latency versus segment length.** A live broadcast cannot be played before its segments exist, so longer segments raise minimum live latency and slow adaptation, while very short segments multiply requests and shrink each bandwidth measurement. Choose segment duration from the latency target first, then tune the player within it.
* **Ladder gaps.** Sparse rungs force a bad choice whenever capacity sits between them: waste on the lower rung or stall risk on the upper. Densify the ladder where your audience's connections actually land, rather than adding rungs at the extremes.
* **Misalignment and discontinuity.** Renditions cut at different timestamps, or a player switching mid-segment, produce gaps, overlaps, or repeated frames at the switch. Alignment is a publishing property to verify mechanically, not a player problem to patch around.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Set the delivery shape first:** on demand or live, and what startup delay and live latency are acceptable. Those answers bound segment duration and manifest freshness before any encoding choices.
2. **Build the aligned ladder next:** renditions covering the poor-to-good connections and screens you serve, all cut at identical segment timestamps, published with a manifest.
3. **Place adaptation in the player:** bandwidth estimates smoothed from segment downloads, buffer-aware switching, down-fast/up-slow hysteresis, and device caps. Keep the server to preparation and constraints, not per-viewer guesses.
4. **Put segments behind the CDN as immutable objects** under a versioned-URL contract, and give manifests their own short-lived or revalidated contract — separately tested for live edge behavior.
5. **Tune against measured playback, not nominal bandwidth:** startup time, stalls, switch frequency, and time stuck low. Adjust headroom, hysteresis, and starting rendition to the measurements, and revisit the ladder if the measurements show gaps.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Verify every rendition shares identical segment timestamps, and that switching at boundaries produces no gap, overlap, or repeated frame.
* Test bandwidth drops and recoveries mid-playback, not only at startup: the player must climb down fast and climb back cautiously.
* Exercise buffer underrun and slow-start network conditions; confirm playback starts promptly at a modest rendition instead of waiting for a deep buffer.
* Measure and dashboard startup time, stall frequency and duration, switch frequency, time at each rung, stuck-low episodes, and live latency where applicable.
* Confirm smoothed estimates with headroom: a single fast or slow segment must not by itself trigger an upgrade or a panic downgrade.
* Confirm hysteresis: sustained hovering near a rung boundary must not produce visible quality oscillation.
* Test the recovery path: a slow, failed, or missing segment is retried at a lower rendition for the same time range before the buffer runs out.
* Verify the CDN contract separately for segments and manifests — immutable segments served from cache, manifests fresh enough for their on-demand or live cadence — using [Write and test a route-level cache contract](/docs/networking/cdn-and-waf.md#write-and-test-a-route-level-cache-contract).
* For live: test segment publication timing, manifest refresh, and cache behavior for the newest segment at the edge, against the latency target.
* Cap renditions by device screen and decoding capability, and confirm a lean rung remains usable on the poorest connections you intend to serve.
* Record per-switch telemetry — rendition chosen, estimate, buffer seconds, and switch reason — so stuck-low and thrashing are diagnosable after the fact.
* Re-check the ladder against measured connection distribution; densify rungs where capacity actually lands and remove rungs nobody can use.

## Next[​](#next "Direct link to Next")

* Continue to [Cancellable generation](/docs/system-design/cancellable-generation.md), the next guide in this topic.
* Revisit [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) for the caching contracts the segment delivery above depends on.

## References[​](#references "Direct link to References")

* Apple, *HTTP Live Streaming (HLS) Authoring Specification* — the playlist-based adaptive streaming format, cited by name.
* MPEG-DASH standard — Dynamic Adaptive Streaming over HTTP (DASH) and its Media Presentation Description (MPD) format, cited by name.
* [Ways to render a web page](/docs/rendering/rendering-strategies.md) — the page-production decisions this media-delivery problem is distinct from.
* [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) — cache contracts for immutable segments and fresh manifests.
