import { Arrow, Bar, DiagramText, Figure, Node, PathArrow } from './primitives';

/**
 * The three delivery models every messaging system implements some version
 * of: a work queue shared by competing consumers, publish/subscribe
 * fan-out where every subscription gets its own copy, and a retained
 * partitioned log where consumer groups track offsets independently.
 */
export function DeliveryModelsDiagram() {
  return (
    <Figure
      title="Three message delivery models: queue, publish-subscribe, and retained log"
      description="Work queue: a producer publishes to a queue and competing consumers share the messages, so each message is consumed by exactly one consumer; acknowledging removes it and negatively acknowledging redelivers it. Publish-subscribe: a publisher sends to a topic or exchange and every subscription receives its own copy, with subscribers progressing independently. Retained log: a producer appends to a partitioned log that keeps records after they are read, and independent consumer groups each track their own offset and can replay retained records."
      caption="Queues share work once, publish-subscribe copies to every subscription, and logs retain records for independent consumer groups to replay."
      viewBox="0 0 880 580"
    >
      <Node x={16} y={28} w={132} h={56} title="Queue" />
      <Node x={176} y={28} w={150} h={56} title="Producer" />
      <Node
        x={386}
        y={12}
        w={216}
        h={88}
        tone="accent"
        title="Work queue"
        lines={['competing consumers', 'ack removes · nack retries']}
      />
      <Arrow x1={326} y1={56} x2={386} y2={56} />
      <Node x={680} y={28} w={184} h={40} title="Consumer A" />
      <Node x={680} y={76} w={184} h={40} title="Consumer B" />
      <Node x={680} y={124} w={184} h={40} title="Consumer C" />
      <PathArrow d="M602 56 H640 V48 H680" />
      <PathArrow d="M602 56 H640 V96 H680" />
      <PathArrow d="M602 56 H640 V144 H680" />
      <DiagramText x={440} y={190} size={13}>
        Each message is consumed once — consumers compete for shared work
      </DiagramText>

      <Node x={16} y={212} w={132} h={56} title="Pub/Sub" titleSize={16} />
      <Node x={176} y={212} w={150} h={56} title="Publisher" />
      <Node
        x={386}
        y={196}
        w={216}
        h={88}
        tone="accent"
        title="Topic / exchange"
        lines={['fan-out on publish', 'a copy per subscription']}
      />
      <Arrow x1={326} y1={240} x2={386} y2={240} />
      <Node x={680} y={212} w={184} h={40} title="Subscriber A" />
      <Node x={680} y={260} w={184} h={40} title="Subscriber B" />
      <Node x={680} y={308} w={184} h={40} title="Subscriber C" />
      <PathArrow d="M602 240 H640 V232 H680" />
      <PathArrow d="M602 240 H640 V280 H680" />
      <PathArrow d="M602 240 H640 V328 H680" />
      <DiagramText x={440} y={374} size={13}>
        Each subscription gets its own copy — subscribers progress independently
      </DiagramText>

      <Node x={16} y={396} w={132} h={56} title="Log" />
      <Node x={176} y={396} w={150} h={56} title="Producer" />
      <Node
        x={386}
        y={380}
        w={216}
        h={88}
        tone="accent"
        title="Partitioned log"
        lines={['retained after reading', 'consumers track offsets']}
      />
      <Arrow x1={326} y1={424} x2={386} y2={424} />
      <Node x={656} y={396} w={208} h={64} title="Consumer group 1" lines={['offset 1,240']} />
      <Node x={656} y={468} w={208} h={64} title="Consumer group 2" lines={['offset 0']} />
      <PathArrow d="M602 424 H624 V428 H656" />
      <PathArrow d="M602 424 H624 V500 H656" />
      <DiagramText x={440} y={562} size={13}>
        Reading does not remove messages — groups replay retained history at their own offsets
      </DiagramText>
    </Figure>
  );
}

/**
 * A retained partitioned log: records carry a per-partition offset,
 * independent consumer groups hold cursors at different offsets, and
 * resetting a cursor replays history without republishing.
 */
export function LogOffsetsDiagram() {
  const segments = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <Figure
      title="Consumer group offsets in a retained partitioned log"
      description="A producer appends records to two partitions of a retained topic; each record has a per-partition offset. Consumer group A has progressed to offset 103 in partition 0 and consumer group B to offset 206 in partition 1, shown by dashed cursor arrows. Because records are retained after reading, either group can reset its cursor to an earlier offset and replay history without the producer republishing anything."
      caption="Offsets are consumer-held cursors into retained history, not delivery receipts — resetting one replays the past."
      viewBox="0 0 880 420"
    >
      <Node x={214} y={16} w={170} h={52} title="Producer" />
      <Arrow x1={260} y1={68} x2={260} y2={92} />
      <Arrow x1={330} y1={68} x2={430} y2={92} />

      <Node x={16} y={96} w={150} h={48} title="Partition 0" titleSize={15} />
      {segments.map((i) => (
        <Bar key={i} x={214 + i * 82} y={96} w={80} h={48} tone={i % 2 === 0 ? 'accent' : 'default'} />
      ))}
      {segments.map((i) => (
        <DiagramText key={i} x={254 + i * 82} y={126} size={13}>
          {100 + i}
        </DiagramText>
      ))}

      <Node x={16} y={184} w={150} h={48} title="Partition 1" titleSize={15} />
      {segments.map((i) => (
        <Bar key={i} x={214 + i * 82} y={184} w={80} h={48} tone={i % 2 === 0 ? 'default' : 'accent'} />
      ))}
      {segments.map((i) => (
        <DiagramText key={i} x={254 + i * 82} y={214} size={13}>
          {200 + i}
        </DiagramText>
      ))}

      <Node x={250} y={300} w={230} h={64} title="Consumer group A" lines={['partition 0 · offset 103']} />
      <Node x={560} y={300} w={230} h={64} title="Consumer group B" lines={['partition 1 · offset 206']} />
      <PathArrow d="M365 300 V262 H460 V148" dashed muted />
      <PathArrow d="M675 300 V262 H706 V236" dashed muted />
      <DiagramText x={440} y={396} size={13}>
        Resetting a cursor replays retained records — producers do not republish
      </DiagramText>
    </Figure>
  );
}
