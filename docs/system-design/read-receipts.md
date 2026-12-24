# Read receipts with cursors, not per-message rows

A read receipt answers a deceptively simple question: how far has each participant progressed through a conversation? The direct implementation records one receipt row for every message and every recipient, then queries those rows to decide whether a message looks read. A cursor model answers the same question with order plus one integer: the server numbers the messages in a conversation once, and each participant stores a single read cursor that marks the highest sequence number the participant has read. Every message at or below that cursor counts as read, and every message above it counts as unread, unless a small set of per-message exceptions applies. The rest of the design follows from protecting that simple comparison from gaps, stale devices, edits, and privacy leaks.

*Audience: engineers designing chat, shared-inbox, or collaborative features that show read state. Assumes: server-assigned cursors and reconnect replay from [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md), and retained-log offsets from [Message queues and event streaming](/docs/messaging/messaging-systems.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/read-receipts).

Design exercise

This guide uses a chat product as its motivating case to teach a reusable design. It does not claim that any real chat product uses this design, and it does not describe any company's undisclosed internal implementation.

## The problem: receipts multiply with messages and participants[​](#the-problem-receipts-multiply-with-messages-and-participants "Direct link to The problem: receipts multiply with messages and participants")

Start with the naive table: one row per message per recipient, recording that a recipient received or read that message. A **participant** is a member of the conversation — a person, who may use several devices. A long conversation with 20,000 messages and 40 participants needs 800,000 rows before devices enter the picture, and a receipt per device multiplies the count again for a phone, a laptop, and a tablet. Every read becomes a database write, and the table grows with replication, backup, and deletion work, even though most rows merely restate that someone already caught up. The rows duplicate information that reading order already implies: in normal use, a participant reads a stretch of a conversation in sequence and then stops.

The query side hurts next. “Who has seen message 12,400?” must scan the rows for that message, and “how many unread messages does each conversation on the home screen show?” must recombine rows across every conversation for every participant. Indexes help find a slice, but the hot conversation still generates a write for every message in every reading session. A growing conversation therefore pays storage and write costs for receipts at exactly the rate that makes the product busy.

Client timestamps do not fix the underlying problem, because a timestamp records when a sending device believed it sent a message, not where the message belongs in the conversation. Device clocks disagree through clock skew — disagreement between clocks on different devices — a clock can jump when its device corrects itself, and an offline device can queue a message that reaches the server long after newer messages arrive. Two messages can tie, swap order, or appear to come from the future. The server needs its own order for each conversation, independent of every client clock.

## The model: sequence numbers first, then a cursor per participant[​](#the-model-sequence-numbers-first-then-a-cursor-per-participant "Direct link to The model: sequence numbers first, then a cursor per participant")

Give each conversation an append-only sequence. When the server accepts a message into a conversation, the server — and only the server — assigns the next **sequence number**: a strictly increasing integer within that conversation. Sequence numbers are scoped to one conversation, not global, so two conversations number their messages independently. The sequence reflects the order in which the server commits messages to the conversation log, never an order that clients propose with timestamps. Make the numbers gapless at commit where the design allows; if a rolled-back attempt leaves a gap, treat the cursor as covering every existing message up to its value, and do not compute unread counts by simple subtraction across gaps.

This resembles the retained-log offset in [Message queues and event streaming](/docs/messaging/messaging-systems.md#retained-logs-offsets-replay-partitions): a broker offset records a consumer group's progress through a partition, while a read cursor records one participant's human progress through one conversation. The analogy carries the mechanics — an ordered log and a saved position — but the meaning differs, because a consumer group processes records for a system and a participant reads messages as a person.

Define the **read cursor** as a participant's high-water mark in one conversation: the highest sequence number the participant has read. A cursor value of 412 means the participant has read every existing message with a sequence number at or below 412. Store that one integer per participant per conversation. Keep **delivered** state separate, and define the two states by who acts: delivery means a device received and stored the message, while reading means a human performed a read action, such as opening the message in the conversation view. A background download can advance delivery without any human reading, and a push preview can show text without opening the conversation at all. Track delivered state per device where the product needs it, because one device can hold a message that another device has not fetched, and merge read state per participant, because reading on any device counts for the person.

Clients should not report every message. As a participant reads a stretch, the client updates a local high-water mark and **coalesces** acknowledgments — merging successive reports into the latest one — then sends a single report stating the highest contiguous sequence number read. *Contiguous* means without gaps: the participant has read every sequence number up to that value, in order. The client can wait briefly for more progress and flush the report when the participant pauses, switches conversations, or backgrounds the application. The server stores one integer per participant per conversation, applies the report as a maximum with its stored value, and treats a duplicate or stale report as harmless. One integer update per reading session replaces a row per message.

The “seen by” query then becomes one comparison per participant: a message with sequence number 400 has been seen by every participant whose read cursor is at least 400. In the clean case, the unread count is equally direct: the conversation's latest sequence number minus the participant's cursor. A group chat “seen by” query scans participants and compares integers, instead of scanning messages multiplied by participants. That scan is not free — a channel with 10,000 participants compares 10,000 integers for each message whose readers you display — so compute seen-by lists for the visible or latest messages on demand, and avoid computing them for an entire history on every page load.

One integer per participant replaces a row per message per reader: read up to the cursor, unread after it.

## Design rules[​](#design-rules "Direct link to Design rules")

1. **Let the server assign order.** One authority per conversation appends messages and assigns sequence numbers at acceptance. A client may show a just-sent message with a temporary local position, but the server's sequence number replaces that position when the server confirms the message, and the interface converges on the server order.

2. **Store position, not history.** Store one read integer per participant per conversation and update it conditionally: write the new value only when it exceeds the stored value. A cursor never moves backward through ordinary reports. State the starting cursor explicitly when a participant joins a conversation — at the latest sequence number if history should not count as unread for the newcomer, or at zero if the participant must work through visible history — and delete or exclude the cursor when a participant leaves.

3. **Separate delivery from reading, and label each state.** Deliver a message to devices, record delivery per device, and advance the participant's read cursor only on a human read action. If the interface shows two different tick marks, attach each mark to exactly one of those states in the product language, so “delivered to a phone in another room” never renders as “read by the person.”

4. **Batch reports and merge devices by maximum.** Merge a participant's read cursor across devices by taking the maximum: a phone at 412 and a laptop at 380 converge on 412, and the laptop adopts 412 instead of overwriting it with a stale value. On reconnect, let a device catch up with a snapshot of the conversation state at its cursor plus the later events, using the resume method in [Make reconnects resume, not restart](/docs/networking/realtime-sync.md#make-reconnects-resume-not-restart) and the fan-out placement in [Scale fan-out beyond one instance](/docs/networking/realtime-sync.md#scale-fan-out-beyond-one-instance); those guides own the transport details.

5. **Keep exceptions beside the cursor.** The clean cursor assumes a read prefix and an unread suffix: everything at or below the cursor is read, and everything above it is unread. Four common features break that clean split, and each one needs per-message exception state on top of the cursor — records for specific participant-and-message pairs where reality disagrees with the cursor prediction:

   * **Edits.** Editing message 300 after a participant's cursor passes 412 leaves new content unseen even though its sequence number sits below the cursor. Record per-message exception state, such as “edited after this participant read it,” and clear the exception when the participant reads the edited version.
   * **Deletions and tombstones.** A **tombstone** is a retained placeholder record that marks a deleted message at its sequence number while removing its content. The tombstone holds the sequence position so ordering and cursors stay stable, and unread counts exclude tombstoned content.
   * **Reactions.** A reaction belongs to one message, not to reading progress. A participant can react to a quoted older message without reading the messages in between, or read a whole stretch without reacting to any of it. Store reactions separately, and never advance a cursor because a reaction arrived.
   * **Out-of-order and skipped reads.** Search jumps, attachment opens, thread views, and jumps straight to the latest message all let a participant read a message without reading its predecessors. Store a per-message read exception for a message read above the cursor, or a skipped exception for a message left unread below a cursor that jumped past it. Pick one representation, and test both directions.

6. **Authorize and bound every report.** Accept a cursor report only from an authenticated participant of that conversation, derive the participant from the authenticated identity rather than from a client-supplied field, and clamp the reported value to the conversation's latest sequence number, following [Authenticate the connection, authorize every message](/docs/networking/realtime-sync.md#authenticate-the-connection-authorize-every-message).

## Failure modes and security boundaries[​](#failure-modes-and-security-boundaries "Direct link to Failure modes and security boundaries")

* **Out-of-order arrival defeats a naive maximum.** A device that holds sequence numbers 401, 402, and 404 but not yet 403 must report 402, not 404, because reporting 404 falsely claims that the participant read 403. Server assignment fixes send order in the conversation log; it does not guarantee delivery order to a device, so clients report only the highest contiguous value they hold.

* **Cursor regression resurrects unread messages.** A stale device, a race between two devices, or a server overwrite that accepts a smaller value moves the cursor backward: messages flip from read back to unread, and seen-by ticks disappear. Apply the maximum rule in every write path, and test two devices reporting concurrently with stale values.

* **Forged and replayed reports falsify read state.** Replaying an old report harms nothing under the maximum rule, because the server ignores any value below the stored cursor. A forged future report is different: it claims reads that never happened and manipulates the sender's ticks. Authorize each report for the authenticated participant and clamp it to the conversation's latest sequence number, following [Authenticate the connection, authorize every message](/docs/networking/realtime-sync.md#authenticate-the-connection-authorize-every-message), and never trust a participant field or a timestamp that the client supplies.

* **Read receipts disclose attention.** A seen-by list reveals when each participant read, and a stream of cursor reports reveals reading habits and presence patterns even without message content. Restrict seen-by queries by policy — participants only, or the message author only, for example — offer the product-level choice to hide read state from other participants where the product promises it, and expose delivered state aggregated per participant rather than per device, so other participants cannot inventory someone's devices. Keep any report logging aggregated as well, because logging every report recreates the per-message history the cursor removed, with timestamps attached.

* **Large groups turn seen-by into a repeated scan.** The cursor removes receipt rows, not the participant scan behind a displayed reader list. Compute reader lists for visible messages, cache an aggregate reader count for the latest message if the interface shows one, and paginate long reader lists instead of returning every participant for every message in a history view.

* **Exceptions drift from the cursor.** An edit, deletion, reaction, or skipped message that no exception records silently returns to the cursor prediction: unseen edited content shows as read, and skipped messages vanish from unread counts. Test each exception type against the cursor, and treat a missing exception path as a data-loss bug, not a display quirk.

* **Join and leave boundaries corrupt counts.** Starting a newcomer at zero in a long history manufactures thousands of unread messages and marks old messages unseen for someone who may not access them, while a departed participant's leftover cursor keeps appearing in reader lists. Define the starting cursor from the visibility policy at join time, and remove or exclude cursors at leave time.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Does each individual read need independently auditable evidence?** A legal, medical, or financial workflow that must prove a specific person received and read a specific message — or a small group where per-message rows cost little — can justify per-message receipt records, or an append-only record of cursor advances with server times. A bare cursor proves where a participant stood when the server stored it; it does not reconstruct when each message was read.

2. **Does normal use mean catching up in order through a long conversation?** Choose the cursor. Reading sessions advance through contiguous stretches, and one integer per participant captures that behavior exactly.

3. **Does the interface mainly need ticks on the latest outgoing message?** Choose the cursor. The latest message's reader list is the one comparison the interface actually displays, and the server computes it on demand.

4. **Do participants routinely read out of order?** Choose a hybrid: a cursor plus per-message exceptions. If exceptions become the common case — as in an email-style inbox where each item carries its own read flag — model read state per message and accept the row cost as the price of the semantics.

5. **How large is the group, and who may see receipts?** Small groups can show named reader lists from a cheap scan. Large broadcast channels should show an aggregate count or nothing at all. Decide visibility separately from storage: a server can keep a participant's cursor to compute that participant's own unread badge while exposing no read state to anyone else.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record per conversation: where sequence numbers come from, how gaps and tombstones affect counts, and the starting cursor for a new participant.
* Store one read cursor per participant per conversation; update it with a conditional maximum, and prove with concurrent-device tests that it never regresses.
* Keep delivered state per device separate from read state per participant, and name what each interface tick claims.
* Batch and coalesce client reports, flush them on pause, conversation switch, and application backgrounding, and make duplicate reports harmless.
* Authorize every report from the authenticated participant, clamp values to the latest sequence number, and ignore client-supplied timestamps for order.
* Merge device cursors by maximum, and verify reconnect catch-up through the snapshot-and-replay method in [Make reconnects resume, not restart](/docs/networking/realtime-sync.md#make-reconnects-resume-not-restart).
* Implement and test exceptions for edits, deletions with tombstones, reactions, and out-of-order or skipped reads, in both directions.
* Define who may query seen-by lists, how long read state is retained, and how join and leave events create and remove cursors.
* Load-test reader-list scans in the largest groups, and limit computation to visible or latest messages.
* Monitor rejected, clamped, and regressed report attempts in aggregate, without logging a per-report history.

## Next[​](#next "Direct link to Next")

* Continue with [watch progress](/docs/system-design/watch-progress.md) to apply the same store-position-not-history idea to resume points in media.
* Revisit [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) for reconnect, authorization, and fan-out placement.
* Revisit [Message queues and event streaming](/docs/messaging/messaging-systems.md) for the retained-log offsets behind the cursor analogy.

## References[​](#references "Direct link to References")

* [Displayed Markers — Extensible Messaging and Presence Protocol (XMPP) Extension Protocol 0333](https://xmpp.org/extensions/xep-0333.html)
* [Message Delivery Receipts — Extensible Messaging and Presence Protocol (XMPP) Extension Protocol 0184](https://xmpp.org/extensions/xep-0184.html)
* [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md)
* [Message queues and event streaming](/docs/messaging/messaging-systems.md)
