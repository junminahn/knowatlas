import { Arrow, Badge, Bar, DiagramText, Figure, Node, PathArrow, Zone, type Tone } from './primitives';

/**
 * Read receipts as one cursor per participant: each participant's bar runs
 * from the first message to their high-water mark, so "has read message N"
 * is a single comparison (cursor >= N) instead of a row per message.
 */
export function ReadCursorsDiagram() {
  const cellW = 84;
  const gap = 8;
  const x0 = 218;
  const cellX = (i: number) => x0 + i * (cellW + gap);
  const widthTo = (count: number) => count * cellW + (count - 1) * gap;
  const rows = [
    { name: 'Alice — cursor 5', read: 5, y: 112 },
    { name: 'Bob — cursor 3', read: 3, y: 192 },
    { name: 'Carol — cursor 6', read: 6, y: 272 },
  ];
  return (
    <Figure
      title="Read receipts as one cursor per participant"
      description="Six messages in sequence, numbered 1 to 6. Alice has read up to message 5, Bob up to message 3, and Carol has read all six. Each participant's read range is a single bar ending at their cursor, so deciding whether someone has read a message is one comparison of their cursor against the message sequence number."
      caption="One integer per participant replaces a row per message per reader: read up to the cursor, unread after it."
      viewBox="0 0 880 360"
    >
      <DiagramText x={x0} y={84} anchor="start" size={14}>
        Message sequence in the conversation →
      </DiagramText>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <DiagramText key={i} x={cellX(i) + cellW / 2} y={104} size={15}>
          {i + 1}
        </DiagramText>
      ))}
      {rows.map((row) => (
        <g key={row.name}>
          <DiagramText x={16} y={row.y + 28} anchor="start" size={15}>
            {row.name}
          </DiagramText>
          <Bar x={x0} y={row.y} w={widthTo(row.read)} h={44} tone="accent" />
          {row.read < 6 ? <Bar x={cellX(row.read)} y={row.y} w={widthTo(6 - row.read)} h={44} tone="muted" /> : null}
        </g>
      ))}
      <DiagramText x={440} y={348} size={13}>
        Shaded to the cursor = read · cursor is the highest contiguous sequence reported
      </DiagramText>
    </Figure>
  );
}

/**
 * A distributed counter: writes are spread across shard rows so no single
 * row absorbs every like, and the displayed total is the (usually cached)
 * sum of the shards.
 */
export function DistributedCountersDiagram() {
  const shards = [
    { y: 24, label: 'Shard 0' },
    { y: 116, label: 'Shard 1' },
    { y: 208, label: 'Shard 2' },
    { y: 300, label: 'Shard 3' },
  ];
  return (
    <Figure
      title="A counter summed from shards"
      description="Like and unlike events arrive on the left. Each event updates exactly one of four shard counters for the post, chosen by hashing the user. On the right, the displayed count is the sum of the shard values, normally served from a cached total that is refreshed as shards change."
      caption="Spread the writes so no one row is the hotspot; pay for reads with a cached sum."
      viewBox="0 0 880 400"
    >
      <Node x={16} y={160} w={172} h={88} title="Like / unlike" lines={['one per (post, user)', 'idempotent by key']} />
      {shards.map((shard) => (
        <g key={shard.label}>
          <Node
            x={300}
            y={shard.y}
            w={190}
            h={72}
            tone={shard.label === 'Shard 1' ? 'accent' : 'default'}
            title={shard.label}
            lines={['its share of writes']}
          />
          <Arrow x1={188} y1={204} x2={300} y2={shard.y + 36} />
          <Arrow x1={490} y1={shard.y + 36} x2={560} y2={204} />
        </g>
      ))}
      <Node
        x={560}
        y={160}
        w={208}
        h={88}
        tone="accent"
        title="Sum of shards"
        lines={['cached total for reads', 'eventual, not instant']}
      />
      <DiagramText x={440} y={392} size={13}>
        One hot post spreads its writes over every shard row instead of serializing on one
      </DiagramText>
    </Figure>
  );
}

/**
 * Reservation overlap on a date axis (schematic, not to scale): a confirmed
 * booking and a requested interval share Jun 12–14, which is exactly the
 * overlap the booking decision must reject. Dates use half-open intervals,
 * so a stay starting on the day another ends does not overlap.
 */
export function ReservationsOverlapDiagram() {
  const dayX = (day: number) => 210 + (day - 10) * 62;
  return (
    <Figure
      title="Overlapping reservation intervals"
      description="On a date axis from June 10 to June 18, a confirmed booking runs June 10 to June 14. A second requested interval runs June 12 to June 16 and overlaps it on June 12 to 14, shown shaded. Any overlap with a confirmed booking or a live hold must be rejected; intervals that only touch at an endpoint, such as starting June 14, do not overlap under half-open intervals."
      caption="The booking question is interval overlap against confirmed bookings and live holds — touching endpoints do not count."
      viewBox="0 0 880 340"
    >
      {[10, 12, 14, 16, 18].map((day) => (
        <DiagramText key={day} x={dayX(day)} y={48} size={14}>
          Jun {day}
        </DiagramText>
      ))}
      <Bar x={dayX(14)} y={60} w={3} h={196} tone="muted" />

      <DiagramText x={16} y={108} anchor="start" size={15}>
        Booking A
      </DiagramText>
      <Bar x={dayX(10)} y={80} w={dayX(14) - dayX(10)} h={44} tone="accent" />
      <DiagramText x={(dayX(10) + dayX(14)) / 2} y={108} size={14}>
        confirmed Jun 10 → 14
      </DiagramText>

      <DiagramText x={16} y={178} anchor="start" size={15}>
        Request B
      </DiagramText>
      <Bar x={dayX(12)} y={150} w={dayX(16) - dayX(12)} h={44} tone="warn" />
      <Bar x={dayX(12)} y={150} w={dayX(14) - dayX(12)} h={44} tone="danger" />
      <DiagramText x={(dayX(12) + dayX(14)) / 2} y={178} size={13}>
        overlap
      </DiagramText>
      <DiagramText x={(dayX(14) + dayX(16)) / 2} y={178} size={13}>
        Jun 12 → 16 requested
      </DiagramText>

      <DiagramText x={16} y={248} anchor="start" size={15}>
        Later guest
      </DiagramText>
      <Bar x={dayX(14)} y={220} w={dayX(18) - dayX(14)} h={44} tone="accent" />
      <DiagramText x={(dayX(14) + dayX(18)) / 2} y={248} size={14}>
        starts Jun 14: no overlap
      </DiagramText>

      <DiagramText x={440} y={312} size={13}>
        A temporary hold reserves its interval the same way until it expires or is confirmed
      </DiagramText>
      <DiagramText x={440} y={332} size={13}>
        Half-open intervals [start, end): touching at an endpoint is not an overlap
      </DiagramText>
    </Figure>
  );
}

/**
 * A prefix trie with precomputed Top-K lists: the query walks the typed
 * prefix (accented path) and reads the stored top-10 list at the final node
 * instead of searching a subtree per keystroke.
 */
export function AutocompleteTrieDiagram() {
  return (
    <Figure
      title="Prefix trie with a precomputed Top-K list"
      description="A trie root branches to letters a, b, and c. The typed prefix app is highlighted as a path root to a to p to p. The final node stores the precomputed top 10 completions for that prefix, ranked by popularity, so answering a query is walking the typed characters and reading the stored list."
      caption="Pay the search cost at index-build time: walk the typed prefix, then read the stored Top-K list."
      viewBox="0 0 880 400"
    >
      <Node x={376} y={16} w={128} h={52} title="trie root" />
      <Node x={240} y={112} w={104} h={52} tone="accent" title="a" />
      <Node x={620} y={112} w={104} h={52} tone="muted" title="b …" />
      <Node x={368} y={208} w={104} h={52} tone="accent" title="p" />
      <Node x={120} y={208} w={104} h={52} tone="muted" title="an …" />
      <Node x={496} y={288} w={128} h={52} tone="accent" title="p" lines={[]} />
      <Node
        x={16}
        y={288}
        w={300}
        h={84}
        tone="accent"
        title="Stored here: top 10 for “app”"
        lines={['app (most popular)', 'apple · application · app…']}
      />
      <Arrow x1={410} y1={68} x2={310} y2={112} />
      <Arrow x1={470} y1={68} x2={640} y2={112} />
      <Arrow x1={300} y1={164} x2={400} y2={208} />
      <Arrow x1={260} y1={164} x2={190} y2={208} />
      <Arrow x1={450} y1={260} x2={530} y2={288} />
      <DiagramText x={440} y={392} size={13}>
        Query “app”: walk a → p → p, then read this node's precomputed list
      </DiagramText>
    </Figure>
  );
}

/**
 * Content-defined chunking: version 2 inserts bytes near the front, but
 * chunk boundaries resync at the next content-defined break, so only the
 * inserted chunk is new and the remaining chunks keep their identities.
 */
export function FileSyncChunkingDiagram() {
  const v1: { w: number; label: string; tone: Tone }[] = [
    { w: 116, label: 'C1', tone: 'accent' },
    { w: 88, label: 'C2', tone: 'default' },
    { w: 136, label: 'C3', tone: 'accent' },
    { w: 96, label: 'C4', tone: 'default' },
    { w: 124, label: 'C5', tone: 'accent' },
  ];
  const v2: { w: number; label: string; tone: Tone }[] = [
    { w: 116, label: 'C1', tone: 'accent' },
    { w: 62, label: 'new', tone: 'warn' },
    { w: 88, label: 'C2', tone: 'default' },
    { w: 136, label: 'C3', tone: 'accent' },
    { w: 96, label: 'C4', tone: 'default' },
  ];
  const renderRow = (chunks: typeof v1, y: number) => {
    let x = 210;
    return chunks.map((chunk) => {
      const el = (
        <g key={`${y}-${chunk.label}-${x}`}>
          <Bar x={x} y={y} w={chunk.w - 6} h={52} tone={chunk.tone} />
          <DiagramText x={x + (chunk.w - 6) / 2} y={y + 32} size={14}>
            {chunk.label}
          </DiagramText>
        </g>
      );
      x += chunk.w;
      return el;
    });
  };
  return (
    <Figure
      title="Content-defined chunking resynchronizes after an edit"
      description="Version 1 of a file is split into chunks C1 to C5. Version 2 inserts new bytes after C1. Because chunk boundaries are chosen by content, the inserted bytes form one new chunk and the following chunks C2, C3, and C4 keep their original content and therefore their original hashes; only the new chunk needs to upload."
      caption="Boundaries chosen by content resync after an insertion — fixed-size chunks would shift every later boundary."
      viewBox="0 0 880 300"
    >
      <Node x={16} y={64} w={176} h={68} title="Version 1" lines={['chunks C1–C5']} />
      <Node x={16} y={176} w={176} h={68} title="Version 2" lines={['insert after C1']} />
      {renderRow(v1, 72)}
      {renderRow(v2, 184)}
      <PathArrow d="M388 132 V158 H330 V184" dashed muted />
      <DiagramText x={440} y={272} size={13}>
        Same content = same chunk hash = already stored; only the inserted chunk uploads
      </DiagramText>
    </Figure>
  );
}

/**
 * Adaptive bitrate ladder: the same timeline encoded at three renditions,
 * segmented identically. The player follows the accented path, switching
 * renditions only at segment boundaries as estimated bandwidth changes.
 */
export function AdaptiveBitrateDiagram() {
  const rows = [
    { label: '1080p', y: 84, tone: 'muted' as const },
    { label: '720p', y: 164, tone: 'muted' as const },
    { label: '480p', y: 244, tone: 'muted' as const },
  ];
  const chosen: Record<number, number> = { 0: 0, 1: 0, 2: 1, 3: 2, 4: 2, 5: 1 };
  const segX = (i: number) => 210 + i * 100;
  return (
    <Figure
      title="One timeline, three renditions, switches at segment boundaries"
      description="The same six segments exist at 1080p, 720p, and 480p. The highlighted path shows a player starting at 1080p, stepping down to 720p then 480p as bandwidth falls, and returning to 720p when it recovers. Every switch happens at a segment boundary, where aligned segment timestamps let playback continue without a gap. A buffer bar below holds several segments downloaded ahead."
      caption="Adaptation is a per-segment player decision over an aligned ladder, buffered ahead so switches never wait on the network."
      viewBox="0 0 880 400"
    >
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <DiagramText key={i} x={segX(i) + 46} y={68} size={14}>
          segment {i + 1}
        </DiagramText>
      ))}
      {rows.map((row, r) =>
        [0, 1, 2, 3, 4, 5].map((i) => (
          <g key={`${row.label}-${i}`}>
            <Bar x={segX(i)} y={row.y} w={92} h={52} tone={chosen[i] === r ? 'accent' : row.tone} />
            {i === 0 ? (
              <DiagramText x={16} y={row.y + 32} anchor="start" size={15}>
                {row.label}
              </DiagramText>
            ) : null}
          </g>
        )),
      )}
      <PathArrow d={`M${segX(1) + 46} 136 V164`} />
      <PathArrow d={`M${segX(2) + 46} 216 V244`} />
      <PathArrow d={`M${segX(4) + 46} 244 V216`} />
      <DiagramText x={16} y={348} anchor="start" size={15}>
        Buffer
      </DiagramText>
      <Bar x={210} y={324} w={592} h={36} tone="accent" />
      <DiagramText x={530} y={348} size={14}>
        downloaded ahead — switches never wait on the network
      </DiagramText>
      <DiagramText x={440} y={392} size={13}>
        Switch down fast when bandwidth falls; switch up cautiously to avoid oscillation
      </DiagramText>
    </Figure>
  );
}

/**
 * Live location: subjects report sparse measured fixes; viewers subscribe
 * per geographic cell and interpolate between fixes, presenting interpolated
 * positions as estimates with an age.
 */
export function LiveLocationDiagram() {
  const cells: { x: number; y: number; tone: 'muted' | 'accent' | 'default' }[] = [];
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 4; i++) {
      cells.push({
        x: 32 + i * 108,
        y: 66 + j * 76,
        tone: i === 1 && j === 1 ? 'accent' : j % 2 === 0 ? 'muted' : 'default',
      });
    }
  }
  return (
    <Figure
      title="Geographic cells, measured fixes, and viewer interpolation"
      description="A schematic map is divided into geographic cells. A driver inside the highlighted cell sends measured position fixes only occasionally. Viewers subscribed to that cell interpolate motion between fixes to keep the marker smooth, and know the position is an estimate whose age grows until the next fix arrives."
      caption="Sparse measured fixes, smooth interpolated display — and the interpolation is always labeled an estimate."
      viewBox="0 0 880 380"
    >
      <Zone x={16} y={16} w={470} h={308} label="Geographic cells (schematic)" />
      {cells.map((cell, idx) => (
        <Bar key={idx} x={cell.x} y={cell.y} w={98} h={64} tone={cell.tone} />
      ))}
      <Badge cx={189} cy={168} children="D" />
      <DiagramText x={189} y={198} size={13}>
        measured fix
      </DiagramText>
      <Badge cx={297} cy={98} children="?" />
      <DiagramText x={297} y={124} size={13}>
        interpolated here
      </DiagramText>
      <Node
        x={512}
        y={48}
        w={300}
        h={92}
        title="Driver updates (sparse)"
        lines={['on move, turn, or timer', 'latest per subject wins']}
      />
      <Arrow x1={662} y1={140} x2={662} y2={172} />
      <Node
        x={512}
        y={172}
        w={300}
        h={92}
        tone="accent"
        title="Viewer interpolation"
        lines={['between fixes, then snap', 'stale subjects expire by TTL']}
      />
      <DiagramText x={440} y={360} size={13}>
        Viewers subscribe to cells, not to a global firehose of every subject's updates
      </DiagramText>
    </Figure>
  );
}

/**
 * Cancellation propagation: a stop tapped in the browser must travel hop by
 * hop — gateway, scheduler, inference worker — releasing the KV cache at
 * the last hop, while the partial output is kept as stopped.
 */
export function CancellableGenerationDiagram() {
  const hops = [
    { x: 16, title: 'Browser', lines: ['stop tapped', 'abort sent'] },
    { x: 216, title: 'Gateway', lines: ['propagates abort', 'does not swallow it'] },
    { x: 416, title: 'Scheduler', lines: ['drops request', 'at next step'] },
    { x: 616, title: 'Inference worker', lines: ['stops tokens', 'frees KV cache'] },
  ];
  return (
    <Figure
      title="Cancellation must propagate hop by hop"
      description="A stop tap in the browser aborts the connection. The gateway must propagate that abort downstream instead of letting generation continue. The scheduler removes the request at the next generation step, and the inference worker stops producing tokens and releases the per-request KV cache memory. The partial output already shown is saved and marked stopped."
      caption="Hiding the UI is not cancelling the work: every hop must pass the stop signal onward."
      viewBox="0 0 880 360"
    >
      {hops.map((hop, i) => (
        <g key={hop.title}>
          <Node
            x={hop.x}
            y={96}
            w={188}
            h={96}
            tone={i === hops.length - 1 ? 'accent' : 'default'}
            title={hop.title}
            lines={hop.lines}
          />
          {i < hops.length - 1 ? <Arrow x1={hop.x + 188} y1={144} x2={hop.x + 200} y2={144} /> : null}
        </g>
      ))}
      <PathArrow d="M510 192 V236 H450 V262" />
      <Node
        x={340}
        y={262}
        w={220}
        h={64}
        tone="muted"
        title="Partial output kept"
        lines={['marked “stopped”, not “finished”']}
      />
      <DiagramText x={440} y={352} size={13}>
        Cooperative cancellation: the worker checks the stop flag between generation steps
      </DiagramText>
    </Figure>
  );
}
