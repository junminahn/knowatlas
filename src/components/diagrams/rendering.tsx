import { Bar, DiagramText, Figure, Node, type Tone } from './primitives';
import styles from './diagrams.module.css';

function Seg({ x, y, w, label, tone }: { x: number; y: number; w: number; label?: string; tone: Tone }) {
  return (
    <>
      <Bar x={x} y={y} w={w} h={52} tone={tone} />
      {label ? (
        <DiagramText x={x + w / 2} y={y + 32}>
          {label}
        </DiagramText>
      ) : null}
    </>
  );
}

function LaneLabel({ y, title, titleSize }: { y: number; title: string; titleSize?: number }) {
  return <Node x={24} y={y} w={168} h={52} title={title} titleSize={titleSize} />;
}

function LaneNote({ y, children }: { y: number; children: string }) {
  return (
    <DiagramText x={440} y={y + 68} size={13}>
      {children}
    </DiagramText>
  );
}

/**
 * First-load timelines for the page-rendering strategies, in the spirit of
 * the familiar poster but corrected: a server-template page with no
 * JavaScript hydration is included, static generation marks JavaScript as
 * optional, and streaming covers both streamed server rendering and
 * partial prerendering. Segment lengths are illustrative, not to scale.
 */
export function RenderingTimelinesDiagram() {
  return (
    <Figure
      title="First-load timelines for page-rendering strategies"
      description="Seven timelines share one axis from built-ahead work on the left of the request line to later work on the right. Client-side rendering: the browser waits blank, loads and runs JavaScript, then fetches data, then renders. Server-side rendering with hydration: the server fetches data and renders HTML before the first byte, the browser displays it, then loads JavaScript and hydrates. Streaming: the server sends a shell first, slow sections stream into placeholders, then JavaScript loads and hydrates. Static generation: pages are built before the request and served from cache, with JavaScript only if interactive parts exist. Incremental regeneration behaves the same until a stale hit triggers background regeneration for the next visitor. Islands: static HTML is visible immediately and only widget JavaScript hydrates. Server-template multi-page rendering: the server renders per request and the page is visible and natively interactive with no JavaScript at all."
      caption="Illustrative first-load timelines, not to scale: what changes is when HTML and data are produced, and how much JavaScript must load before the visible page becomes interactive."
      viewBox="0 0 880 656"
    >
      <DiagramText x={292} y={24} anchor="end">
        built ahead
      </DiagramText>
      <DiagramText x={312} y={24} anchor="start" className={styles.arrowLabel}>
        page requested
      </DiagramText>
      <DiagramText x={856} y={24} anchor="end">
        later →
      </DiagramText>
      <Bar x={298} y={38} w={3} h={586} tone="muted" />

      <LaneLabel y={48} title="CSR" />
      <Seg x={300} y={48} w={100} tone="muted" label="Wait" />
      <Seg x={404} y={48} w={166} tone="default" label="Load + run JS" />
      <Seg x={574} y={48} w={88} tone="warn" label="Fetch" />
      <Seg x={666} y={48} w={104} tone="accent" label="Render" />
      <LaneNote y={48}>Blank until JavaScript renders; data often fetched after the bundle</LaneNote>

      <LaneLabel y={134} title="SSR + hydration" titleSize={15} />
      <Seg x={300} y={134} w={160} tone="warn" label="Fetch + render" />
      <Seg x={464} y={134} w={176} tone="default" label="Load JS" />
      <Seg x={644} y={134} w={116} tone="accent" label="Hydrate" />
      <LaneNote y={134}>Visible when the first HTML arrives; interactive only after load + hydration</LaneNote>

      <LaneLabel y={220} title="Streaming" />
      <Seg x={300} y={220} w={80} tone="warn" label="Shell" />
      <Seg x={384} y={220} w={104} tone="muted" />
      <Seg x={492} y={220} w={98} tone="warn" label="Stream rest" />
      <Seg x={594} y={220} w={116} tone="default" label="Load JS" />
      <Seg x={714} y={220} w={86} tone="accent" label="Hydrate" />
      <LaneNote y={220}>Shell visible early; slow sections stream in; partial prerendering caches the shell</LaneNote>

      <LaneLabel y={306} title="SSG" />
      <Seg x={206} y={306} w={88} tone="warn" label="Build" />
      <Seg x={300} y={306} w={46} tone="muted" label="CDN" />
      <Seg x={350} y={306} w={118} tone="default" label="Load JS*" />
      <Seg x={472} y={306} w={92} tone="accent" label="Hydrate" />
      <LaneNote y={306}>Built before the request; *JavaScript only where interactive parts exist</LaneNote>

      <LaneLabel y={392} title="ISR" />
      <Seg x={206} y={392} w={88} tone="warn" label="Build" />
      <Seg x={300} y={392} w={46} tone="muted" label="CDN" />
      <Seg x={350} y={392} w={100} tone="warn" label="Fetch if stale" />
      <Seg x={454} y={392} w={122} tone="default" label="Load JS" />
      <Seg x={580} y={392} w={82} tone="accent" label="Hydrate" />
      <Seg x={666} y={392} w={96} tone="muted" />
      <LaneNote y={392}>Like SSG until stale; then background regeneration for the next visitor</LaneNote>

      <LaneLabel y={478} title="Islands" />
      <Seg x={206} y={478} w={88} tone="warn" label="Build" />
      <Seg x={300} y={478} w={46} tone="muted" label="CDN" />
      <Seg x={350} y={478} w={122} tone="default" label="Widget JS only" />
      <Seg x={476} y={478} w={104} tone="accent" label="Hydrate" />
      <LaneNote y={478}>Static HTML visible immediately; only the interactive widgets hydrate</LaneNote>

      <LaneLabel y={564} title="MPA · no JS" titleSize={15} />
      <Seg x={300} y={564} w={160} tone="warn" label="Render per request" />
      <Seg x={464} y={564} w={126} tone="accent" label="Interactive" />
      <LaneNote y={564}>Server HTML is visible and natively interactive — no hydration at all</LaneNote>
    </Figure>
  );
}
