# Ways to render a web page

Rendering is producing the HyperText Markup Language (HTML) a user sees, plus the data inside it. The familiar labels — client-side rendering (CSR), server-side rendering (SSR), static site generation (SSG), incremental static regeneration (ISR), streaming, islands, and React Server Components (RSC) — look like seven competing strategies, but they are not peers: some decide **when HTML is made**, some decide **how much JavaScript ships**, and some are refinements that compose with the others. Real applications almost always mix several of them, route by route and even component by component.

*Audience: engineers choosing how pages are produced and delivered. Assumes: basic HTTP request/response and browser JavaScript concepts; caching contracts are owned by [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md), and browser credential custody by [Browser ↔ backend authentication](/docs/authentication/browser-backend.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=rendering/rendering-strategies).

Status — reviewed December 2026

Several labels here (ISR, partial prerendering, RSC, islands) originated as framework vocabulary and their implementations are still evolving. This guide uses the terms for the underlying concepts and avoids framework-specific configuration; verify the exact mechanism and availability in the documentation of the framework you actually deploy.

## Start with three decisions, not a label[​](#start-with-three-decisions-not-a-label "Direct link to Start with three decisions, not a label")

Every rendering design answers three independent questions — separable per page section or component, which is exactly how blends arise: Keeping them separate explains most combinations that the one-dimensional labels hide:

1. **When and where is the HTML produced?** At build time (static generation), per request on a server or at an edge location near the user, or in the browser after JavaScript loads (CSR). Blends produce different sections of one page at different times.
2. **When and where is data fetched?** At build time and baked into the HTML; on the server before or during rendering, so the first byte (the server's first flush) waits for it unless the response streams; or in the browser after the bundle runs, which serializes bundle download, execution, and data fetching into a **waterfall** — each step waits for the previous one.
3. **How much JavaScript ships, and when does the page become interactive?** A server-delivered page is **visible** as soon as the browser paints its HTML, but **interactive** only when its behavior works. **Hydration** is the browser running JavaScript to attach state and event handlers to server-delivered HTML so it becomes interactive; a page can also be natively interactive with no JavaScript at all (links and forms), hydrate only small widgets, or hydrate the whole application. Visible and interactive are different endpoints, and conflating them is the most common misreading of comparison timelines that rank strategies by first load.

Illustrative first-load timelines, not to scale: what changes is when HTML and data are produced, and how much JavaScript must load before the visible page becomes interactive.

Read the timelines as illustrative first loads, not measurements: lengths are not to scale, segments can overlap (streamed data arrives while JavaScript loads), and subsequent in-app navigations follow different paths than the first load. What the diagram does show truthfully is ordering: who produces the HTML, who fetches the data, and what must finish before the page is merely visible versus fully interactive.

## Client-side rendering (CSR)[​](#client-side-rendering-csr "Direct link to Client-side rendering (CSR)")

In CSR the server delivers a small HTML shell — often little more than a root element and a script tag, and often cached by a content delivery network (CDN) — and the browser loads and runs an application bundle, fetches data through an application programming interface (API), and renders the Document Object Model (DOM) itself. Nothing contentful is visible until rendering runs, unless the shell carries a skeleton or pre-rendered snapshot.

CSR fits application-like experiences: authenticated tools and dashboards where interactions, client-side navigation, and frequent state updates dominate, and where every user already loads the shell after sign-in. Its costs are front-loaded on the client: blank or skeleton first paint on slow networks and devices, the full bundle and data waterfall before content appears, and HTML that says nothing to a reader (human, crawler, or social-preview fetcher) that does not execute JavaScript. Data APIs are called from the browser, so credential custody follows the browser-side models in [Browser ↔ backend authentication](/docs/authentication/browser-backend.md#two-common-application-designs) — a single-page application (SPA) design decision, not something rendering choice makes for free.

A build-time **prerender** of a CSR app captures its first client render as static HTML to soften the blank start; the page still re-renders and hydrates in the browser afterward.

## Server-rendered pages without hydration[​](#server-rendered-pages-without-hydration "Direct link to Server-rendered pages without hydration")

The oldest strategy is missing from most posters: the server renders a complete page per request from templates, and the browser displays it natively — links navigate, forms submit, and no application JavaScript is required. **Progressive enhancement** layers JavaScript on top so interactions improve (inline validation, partial updates, richer widgets) while the no-JavaScript page still works.

This multi-page application (MPA) shape makes the first HTML both visible and interactive at once, with no hydration cost and no bundle to fail. Its costs are server work per request, full-page reloads between views, and friction for interaction-heavy interfaces — though fragment-swapping techniques narrow that gap without adopting a full client application. Choose it deliberately for content and form flows where robustness without JavaScript matters more than app-like transitions.

## Server-side rendering with hydration (SSR)[​](#server-side-rendering-with-hydration-ssr "Direct link to Server-side rendering with hydration (SSR)")

Terminology note: the previous section is also server-rendered; this guide reserves plain “SSR” for the hydrated form below so the visible/interactive endpoints stay distinct. SSR renders the full HTML on the server per request, fetching data as part of rendering and typically embedding that data in the response so the browser does not refetch it. The browser can paint content as soon as HTML arrives — before any application JavaScript — and then loads the bundle and **hydrates**: the framework re-runs the initial render on the client and attaches state and handlers to the existing DOM.

The trade is freshness and personalization against per-request server cost. Time to first byte waits on the slowest data the server awaits before flushing, so unstreamed SSR couples first paint to the slowest dependency. Hydration also repeats render work on the client: the HTML is already correct, but the bundle download, parse, and component execution still gate interactivity, especially on low-end devices. SSR HTML is also only safe to cache at a shared CDN when it is identical for every visitor; personalized responses need private caching or none — see [Prevent cache-assisted data exposure](/docs/networking/cdn-and-waf.md#prevent-cache-assisted-data-exposure).

## Static generation (SSG)[​](#static-generation-ssg "Direct link to Static generation (SSG)")

SSG moves rendering to build or deploy time: the generator fetches data once and writes every page as a finished HTML file, which a CDN then serves like any static asset. First load is as fast as static delivery gets, and pages that need no application interactivity can ship zero JavaScript — readable on arrival, with native links and forms working immediately.

The costs are build scalability and freshness. Build time grows with page count and data volume, and content stays frozen until the next build, redeploy, or revalidation pathway runs. SSG suits pages that are public, shareable, and identical for everyone — documentation and marketing pages are the canonical fit — with dynamic or personalized regions handled by one of the refinements below rather than by making the whole page dynamic.

## Incremental regeneration (ISR)[​](#incremental-regeneration-isr "Direct link to Incremental regeneration (ISR)")

ISR is SSG plus a revalidation pathway: pages are still generated ahead and served from cache, but after a revalidation window expires, the next visitor triggers regeneration while continuing to receive the stale page; subsequent visitors get the fresh one. An on-demand purge instead invalidates the entry ahead of time — exactly what the triggering request then receives is implementation-defined, so test it rather than assuming. The term comes from specific frameworks, but the underlying pattern — background regeneration behind a cached static page — is the durable idea, equivalent to stale-while-revalidate behavior (serve the cached copy, refresh it in the background) as described in [Make HTTP caching an explicit contract](/docs/networking/cdn-and-waf.md#make-http-caching-an-explicit-contract).

ISR removes the redeploy-to-publish step for large or frequently changing catalogs at the price of a bounded stale window by design. Anything that cannot be stale — a price correction, a legal takedown, an unpublished draft — needs the on-demand path tested, not just the timer.

## Streaming and partial prerendering[​](#streaming-and-partial-prerendering "Direct link to Streaming and partial prerendering")

Streaming is a refinement of server rendering, not a separate strategy. Instead of awaiting every byte of data before responding, the server flushes a **shell** first — layout, headers, and placeholders or skeletons at reserved sizes (a fuller shell than CSR's root-element-and-script) — then streams each slow section as its data resolves, and the client swaps sections in. First paint no longer waits for the slowest dependency, at the cost of intermediate placeholder states the design must own.

**Partial prerendering** (PPR) composes streaming with static generation: the shell is prerendered at build time and served from cache, while dynamic regions — session state, personalized blocks, live data — are declared as holes and rendered per request, streamed into the same response. One page thus gets static delivery speed for its shared frame and request-time freshness only where needed.

Both techniques depend on intermediaries forwarding flushed chunks promptly instead of buffering the whole response; that behavior must be configured and tested at every proxy hop, as covered in [Bound buffering, streaming, limits, and timeouts](/docs/networking/reverse-proxies.md#bound-buffering-streaming-limits-and-timeouts).

## Islands and partial hydration[​](#islands-and-partial-hydration "Direct link to Islands and partial hydration")

The islands architecture inverts full hydration: the page ships as static or server-rendered HTML that is complete and readable with no JavaScript, and discrete interactive widgets — a search box, a cart button, a chart — are **islands** that load their own JavaScript and hydrate independently. Loading can be deferred until an island is near the viewport, idle, or interacted with, so the JavaScript bill tracks actual interactivity instead of page size.

Islands are often listed beside SSG because the static majority is usually generated, but islands compose with any server-rendered HTML. The costs are integration complexity: multiple component runtimes on one page, boundaries for shared state between islands, and discipline to keep genuinely inert content out of client bundles.

Full hydration is only one point on a spectrum. At the other end, **resumability** serializes application state and event-handling information into the HTML so the browser can restore interactivity lazily — on first interaction — without executing all component code up front. The choice is per region: static is cheapest, islands pay per widget, resumability trades upfront execution for serialized state, and full hydration is simplest when nearly everything is interactive anyway.

## Server components: a boundary, not a strategy[​](#server-components-a-boundary-not-a-strategy "Direct link to Server components: a boundary, not a strategy")

React Server Components (RSC) are persistently mis-filed as another peer strategy beside SSG and SSR. They are instead a **component boundary** that answers the second and third questions above at the component level, inside whichever strategy produces the page: designated server components run only on the server — at build time or per request — fetch data next to its source, and render output that is serialized to the client; designated client components ship as JavaScript, receive that output and serializable props (plain data, not functions or live objects), and hydrate in the browser. Server-component code, expensive rendering libraries, and credentials never enter the client bundle, and the server-rendered output can be static, streamed, or request-time like any other HTML. Other frameworks express analogous boundaries with server-rendered components, loaders, or template/data separation; the durable distinction is code and data that never ship to the browser versus code that must run there.

The boundary has teeth in both directions. Anything passed from a server component to a client component is serialized and visible to anyone who loads the page, so secrets belong behind server-side data access, never in props. And importing server-only code into a client component pulls it toward the bundle — boundary discipline is a build-time property to verify in bundle output, not a comment convention.

## Compare the strategies[​](#compare-the-strategies "Direct link to Compare the strategies")

| Strategy                   | Kind                  | HTML produced                                | Data fetched                      | Interactive when                                      |
| -------------------------- | --------------------- | -------------------------------------------- | --------------------------------- | ----------------------------------------------------- |
| CSR                        | Primary               | In the browser                               | Client, after JS (waterfall)      | After bundle, fetch, and render                       |
| Server pages, no hydration | Primary               | Per request, server                          | Server, during render             | On arrival — native HTML                              |
| SSR + hydration            | Primary               | Per request, server                          | Server, before first byte\*       | After JS load + hydration                             |
| SSG                        | Primary               | At build time                                | Build time                        | On arrival, or after hydration if JS exists           |
| ISR                        | Primary + caching     | Build, then background regeneration          | Build / regeneration time         | As SSG, with a bounded stale window                   |
| Streaming / PPR            | Refinement of SSR/SSG | Shell at build or request, holes per request | Server, as sections resolve       | Per region: shell early, hydration after arrival      |
| Islands                    | Refinement            | Static or server HTML                        | Build or server                   | Per widget, when its island hydrates                  |
| Server components          | Boundary              | Build or request, via server components      | On the server, next to the source | Client components hydrate; server output may be inert |

\*Unstreamed SSR. Streaming removes the wait for slow sections (see above).

## Choose per route, not per app[​](#choose-per-route-not-per-app "Direct link to Choose per route, not per app")

Default to a mix, decided per route or per region in this order:

1. **Public, shareable, identical-for-everyone content** (docs, marketing, articles, large catalogs): SSG or ISR — ISR's background regeneration removes the redeploy step for frequently changing catalogs — zero JavaScript by default, islands only where a widget truly interacts.
2. **Content or forms that must work without JavaScript**, or whose audience's JavaScript cannot be trusted: server-rendered pages with progressive enhancement.
3. **Per-user or rapidly changing data that must be in the first HTML**: SSR, streamed when sections have unequal latency, partially prerendered when only regions are dynamic. Keep personalized responses out of shared caches.
4. **App-like, authenticated, interaction-dense surfaces**: CSR (or SSR-bootstrapped hydration where first paint or share previews matter), with explicit skeleton and data-loading design.
5. **A mostly static page with one dynamic region**: static shell with that region as a streamed hole, island, or server-rendered component — not a page-wide strategy change.

Then verify with measurements on representative devices and networks — time to first byte, Largest Contentful Paint (LCP) — approximating when main content becomes visible — and Interaction to Next Paint (INP) — approximating when interactions become responsive — answer different timeline questions — rather than choosing by label. A strategy that wins on desktop fiber can lose on a mid-range phone, and vice versa.

## Failure modes and security boundaries[​](#failure-modes-and-security-boundaries "Direct link to Failure modes and security boundaries")

* **Hydration mismatch.** If the client's first render diverges from server HTML — current time, randomness, locale, or auth state read differently — hydration can flicker, discard server work, or error. Render deterministically from the same data on both sides, and treat ambient browser state as a post-hydration input.
* **Shared-cache leakage.** For example, Alice's personalized SSR account HTML stored under a public (shared-by-everyone) cache key is served to the next visitor, signed in or not. SSR and streamed responses that embed per-user data must never be stored by a shared cache under a public key. Apply the route-level cache contract from [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md#write-and-test-a-route-level-cache-contract) and test logged-in versus logged-out responses at the CDN.
* **The client boundary is a disclosure boundary.** Serialized props, embedded initial data, and client bundles are public to anyone who loads the page. Keep secrets and privileged data access on the server; audit what hydration payloads contain.
* **Stale by design.** SSG freezes content until rebuild; ISR serves stale within its window. Publish, correction, and takedown paths need an explicit on-demand revalidation or purge, exercised in production-like conditions.
* **Buffered streams.** A proxy that buffers a streamed response silently converts streaming back into wait-for-everything behavior, and idle timeouts can sever slow sections. Test through the real chain of intermediaries.
* **JavaScript as a single point of failure.** CSR pages are blank when bundles fail to load or run; island and server-rendered designs degrade to readable content. Decide per route which failure the user should see.
* **Metadata and crawlers.** Social-preview and link-unfurling fetchers typically do not execute JavaScript, and search rendering is delayed and selective. Pages that must preview or index correctly need their content and metadata in the initial HTML; verify with the actual consumers, not a browser assumption.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Inventory routes and regions by the three decisions (HTML timing, data timing, JavaScript scope); record the cache contract each route requires.
* Measure first load and in-app navigation separately, on representative devices and networks; track visible and interactive endpoints independently.
* Test with JavaScript disabled, on cache hits and misses, logged in and logged out, and during stale revalidation.
* Confirm personalized or authenticated responses carry private or no-store caching and are never served from a public cache entry.
* Audit shared caches, hydration payloads, and client bundles for secrets or privileged data that crossed the client boundary.
* Stream-test through every intermediary: flush behavior, placeholder sizes (avoid layout shift as sections arrive), and timeouts on slow sections.
* Exercise hydration failure and mismatch cases: slow devices, blocked bundles, and server/client data divergence.
* Run the publish, correction, and takedown path end to end — rebuild, on-demand revalidation, or purge — and confirm propagation time is acceptable.
* Budget JavaScript per hydration scope: zero by default, islands per widget, full hydration only where nearly everything interacts.

## Next[​](#next "Direct link to Next")

* Continue to [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) for the caching contracts every strategy above depends on — and to [Adaptive bitrate streaming](/docs/system-design/adaptive-bitrate-streaming.md) for media delivery, which is distinct from page rendering.
* Revisit [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for updates that arrive after the first render.
* Revisit [Browser ↔ backend authentication](/docs/authentication/browser-backend.md) when a chosen strategy moves data fetching or credential custody into the browser.

## References[​](#references "Direct link to References")

* [web.dev: Rendering on the web](https://web.dev/articles/rendering-on-the-web)
* [React documentation: Server Components](https://react.dev/reference/rsc/server-components)
* [Next.js documentation: Server and Client Components](https://nextjs.org/docs/app/getting-started/server-and-client-components)
* [Next.js documentation: Incremental Static Regeneration](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
* [Astro documentation: Islands architecture](https://docs.astro.build/en/concepts/islands/)
* [web.dev: Web Vitals](https://web.dev/articles/vitals)
