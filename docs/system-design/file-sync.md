# Sync files by content, not by re-uploading them

A user edits one paragraph in a 2-gigabyte (GB) video project, document archive, or disk image, and a naive sync system re-uploads all 2 GB. The file changed by a few kilobytes, so almost every byte the device sends is a byte the server already has. This guide replaces whole-file upload with **delta sync**: split the file into chunks, name each chunk by what it contains, ask the server which chunks it already holds, and upload only the missing ones. The same three ideas — chunk, content-addressed name, manifest — also give deduplication, resumable uploads, and a way to detect conflicting edits.

*Audience: engineers designing storage or backup sync for large files that change incrementally. Assumes: checkpointed, resumable transfer state from [Watch progress without losing your place](/docs/system-design/watch-progress.md), and live-update transport from [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/file-sync).

Exercise scope

This guide is a design exercise. It develops a general file-sync design from first principles; it makes no claim about the undisclosed internals of any real product.

## The problem: a small edit makes the whole file "new"[​](#the-problem-a-small-edit-makes-the-whole-file-new "Direct link to The problem: a small edit makes the whole file \"new\"")

The naive design stores and transfers each file as one opaque object: edit, then upload the entire new object, replacing the old one. That is correct, and at small sizes it is the right design. Its cost only becomes visible when files are large and edits are small, which is the normal case for media projects, disk images, and long-lived documents:

| Question                    | Whole-file re-upload       | Chunked delta sync (below)         |
| --------------------------- | -------------------------- | ---------------------------------- |
| Bytes sent for a tiny edit  | The whole file             | Only the chunks that changed       |
| What a retry re-sends       | Everything, from the start | Only chunks the server still lacks |
| Storage for ten versions    | Ten full copies            | Shared chunks, stored once         |
| Can the server skip content | No — it receives new bytes | Yes — it already holds most chunks |
| Failure after 90% uploaded  | Restart the upload         | Resume from the missing-chunk set  |

Two further costs hide behind the transfer size. First, interruption: a dropped connection near the end of a whole-file upload loses everything, so the client starts over and may never finish on a poor link. Second, naming: a whole file has no internal structure the server can compare against, so "changed or not" is answered file by file, never byte-range by byte-range. Both costs disappear once the unit of sync is smaller than the file and is named by its content.

## Design rules[​](#design-rules "Direct link to Design rules")

### Split the file into chunks and name each chunk by its content[​](#split-the-file-into-chunks-and-name-each-chunk-by-its-content "Direct link to Split the file into chunks and name each chunk by its content")

A **chunk** is a contiguous run of bytes from the file. Give each chunk a **content address**: its identifier is the cryptographic hash of its bytes — a fixed-length fingerprint that the same bytes always produce and different bytes, with overwhelming probability, do not. For what a cryptographic hash guarantees and how to verify one, see [Cryptographic hashes](/docs/cryptography/overview.md#cryptographic-hashes), the canonical home for that definition.

Content addressing replaces position with identity. The server stores chunks in a map from chunk identifier to bytes, so a chunk's name says what it is rather than where some file put it. That single move buys the rest of the design:

* **Comparison becomes set comparison.** "Which chunks does the server have?" is a question about sets of identifiers, answerable without sending any file bytes.
* **Storage is idempotent.** Storing a chunk the server already holds is a no-op, because the identifier already maps to exactly those bytes.
* **Integrity is self-checking.** Anyone holding a chunk can hash it and compare the result with its identifier; a mismatch means corruption, detected without a separate checksum registry.
* **Positions stay in the manifest.** Chunk order is not part of a chunk's identity; a version of the file records the sequence, as described below.

### Find chunk boundaries from the content, not the offset[​](#find-chunk-boundaries-from-the-content-not-the-offset "Direct link to Find chunk boundaries from the content, not the offset")

How you choose chunk boundaries decides whether a small edit stays small. This is the core mechanism of delta sync, so work through it carefully.

With **fixed-size chunking**, boundaries fall at a fixed stride — say every 4 mebibytes (MiB) — measured from the start of the file: bytes 0 to 4 MiB−1 are chunk 1, the next 4 MiB are chunk 2, and so on. Now insert a single byte near the start of the file. Every byte after the insertion moves one position later, so every subsequent fixed-size chunk now starts one byte earlier than before and contains a different slice of the file. Every one of those chunks hashes differently — even though only one byte was inserted. The client concludes that nearly the whole file is new, and the delta advantage collapses exactly when the edit is smallest.

**Content-defined chunking (CDC)** chooses boundaries from the bytes themselves. As the client scans the file, it maintains a **rolling hash** over a sliding window of recent bytes — a hash cheap to update as the window slides forward by one byte. Whenever the rolling hash hits a chosen pattern (for example, its lowest bits are all zero), the client cuts a chunk boundary there. Two guardrails bound the result: a minimum chunk size, so cuts cannot cluster into useless slivers, and a maximum chunk size, so a long run without a pattern match cannot produce one giant chunk.

Why this survives insertions and deletions:

* A boundary depends only on the bytes just before it — on local content within the rolling window, not on the byte's offset in the file.
* Inserting a byte disturbs the window only near the insertion point. Boundaries before the edit are untouched, and after the edit the scan re-synchronizes: the next position where the rolling hash matches the cut pattern is, with high probability, a position that was also a boundary in the original file, because the bytes there are the same bytes.
* Every boundary after that re-synchronization point lands where it landed before, so all downstream chunks hash identically to the originals. The edit costs the chunks overlapping it — typically a handful — not the rest of the file.
* Deletion behaves symmetrically: boundaries vanish only near the removed bytes, then re-sync.

Deletion of a whole region, moving a block, or appending to the end are likewise local events under CDC, because none of them changes the local byte patterns that trigger cuts elsewhere in the file. Fixed-size chunking turns each of these into a whole-file change; CDC keeps each of them local. That asymmetry is the entire reason content-defined boundaries exist.

Boundaries chosen by content resync after an insertion — fixed-size chunks would shift every later boundary.

### Ask the server which chunks are missing, then upload only those[​](#ask-the-server-which-chunks-are-missing-then-upload-only-those "Direct link to Ask the server which chunks are missing, then upload only those")

The sync protocol is a handshake over chunk identifiers, not over bytes:

1. The client chunks the new version of the file and computes every chunk identifier.
2. The client sends the identifiers — its candidate manifest — to the server.
3. The server replies with the subset it does not already store: the **missing set**.
4. The client uploads only those chunks. The server hashes each received chunk, stores it under its identifier, and rejects any chunk whose hash does not match its claimed identifier.
5. When every chunk in the manifest is present, the client (or the server, on the client's behalf) commits the new version by publishing the manifest. Before that commit, the previously published version remains the current one.

Step 4's verification matters: the identifier is a claim the uploader makes about the bytes, and the server checks the claim before storing, so a buggy or malicious client cannot poison the store with bytes that collide with someone else's chunk identifier. Step 5's ordering matters just as much: chunks are stored first and referenced second, so a published version never points at a chunk that has not arrived yet. Notice that step 2 sends only identifiers: for a small edit, the manifest is kilobytes even when the file is gigabytes, and the server's missing set is usually smaller still.

The protocol runs symmetrically for download: the client sends the identifiers it already holds, the server replies with what the client lacks, and only those chunks transfer.

### Deduplicate identical chunks across files, versions, and users[​](#deduplicate-identical-chunks-across-files-versions-and-users "Direct link to Deduplicate identical chunks across files, versions, and users")

Because chunks are named by content, identical bytes are stored exactly once, no matter how many files, versions, or users contain them. Ten versions of a disk image that share 95% of their chunks cost one copy of the shared 95% plus the small unique remainder of each version. Reference counting — counting how many manifests mention each chunk — tells the server when a chunk has become unreachable and may be reclaimed by garbage collection.

Deduplication has an encryption caveat worth stating once. If each user encrypts chunks under a distinct random key, the same plaintext encrypts to different ciphertext, so hashes diverge and cross-user deduplication disappears. Deriving the encryption key from the content itself (**convergent encryption**) restores identical ciphertext for identical plaintext, but it leaks equality: anyone who can guess a file's contents can confirm that a user stores that file. Choose per-user keys and deduplicate within each user's library, or accept the equality leak for cross-user deduplication — the tradeoff is inherent, not an implementation detail.

### Version a file as an ordered manifest, and detect concurrency with version vectors[​](#version-a-file-as-an-ordered-manifest-and-detect-concurrency-with-version-vectors "Direct link to Version a file as an ordered manifest, and detect concurrency with version vectors")

A file version is not a blob; it is a **manifest**: the ordered list of chunk identifiers that reconstructs the file, plus metadata such as total size and the version's parent. Repeating an identifier in the list is legitimate — a file containing the same block twice lists that chunk twice — and reconstructing means concatenating the referenced chunks in manifest order. Metadata that describes the file (size, timestamps) belongs in the manifest, not inside chunks, so editing metadata never rewrites content.

Manifests also need to say how versions relate. A simple **server sequence** — a counter the server increments on each committed version — gives a total order of commits, but it records arrival, not causality: if two devices edit the same base version offline, the sequence silently orders the second commit after the first and presents it as a descendant, hiding the conflict.

A **version vector** is a per-device counter map attached to a version — for example, `{laptop: 5, phone: 3}` means the laptop has contributed five versions and the phone three to this file's history. Compare two version vectors component by component:

* Vector A **dominates** B when every counter in A is at least B's and at least one is greater: A descends from B, so applying A over B loses nothing.
* The vectors are **concurrent** when each has some counter greater than the other's: neither descends from the other, both edited a common ancestor, and the edits conflict.

Version vectors detect concurrent edits even while both devices are offline, because the evidence travels with the manifest rather than depending on server arrival order. Coordinate them with the sequence: use the sequence to order commits for display and replication, and version vectors to decide whether a new commit is a fast-forward or a fork.

When versions are concurrent, there is no automatic reconciliation for arbitrary bytes. Text files can sometimes be merged line by line, but binary files — images, archives, disk images — have no notion of a safe merge, and guessing corrupts them. The honest resolution is a **conflict copy**: keep both versions, publish one as current, and let the user choose or merge by hand. Silently overwriting one concurrent version is data loss dressed as automation.

### Sync metadata as operations, separate from content[​](#sync-metadata-as-operations-separate-from-content "Direct link to Sync metadata as operations, separate from content")

A rename, a move, or a delete changes no bytes, and content sync should not pay for it — nor should it be able to break it. Model the file's name and location as metadata operations applied to a stable file identifier: renaming a 2 GB file sends one small operation and zero chunks, because the manifest the name points to is unchanged.

Keep the two channels distinct:

* **Content sync** moves chunks and publishes manifests; it answers "what are the bytes?"
* **Metadata sync** applies rename, move, and delete operations to file identifiers; it answers "what is this version called, and does it still exist?"

Deletion deserves one explicit mechanism: a **tombstone**, a metadata record marking the file deleted, retained until every replica has acknowledged it. Without a tombstone, a replica that missed the delete resurrects the file on its next sync by re-publishing its stale manifest. The tombstone is metadata, so it propagates through the metadata channel even to devices that hold none of the file's chunks.

### Resumption falls out of the missing set[​](#resumption-falls-out-of-the-missing-set "Direct link to Resumption falls out of the missing set")

Interruption is the common case on real networks, and this design needs no special resume machinery. If the connection drops mid-upload, the chunks already stored stay stored — each was verified by hash before storage. To resume, the client re-runs the handshake from step 1: the server recomputes the missing set, which now excludes everything that arrived, and the client sends only what remains. At most the chunks in flight at the moment of the drop are re-sent.

This pairs with the checkpointing discipline in [Watch progress without losing your place](/docs/system-design/watch-progress.md): the client's record of which identifiers it has sent is exactly the checkpoint that makes a later resume cheap to compute. The manifest handshake and the checkpoint are the same idea at two layers — state what you have, transfer only the difference.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Hash collision.** Two different chunks producing the same identifier would corrupt deduplication and integrity checks. With a modern cryptographic hash this is computationally infeasible — negligible, not impossible in principle — and the design should still name it: choose hash output length from the birthday bound for your chunk count, and treat a stored chunk whose bytes fail verification as a collision alarm, not a routine retry.
* **Chunk loss or corruption.** A stored chunk can be lost or silently altered. Because the identifier is the hash of the content, verification is recomputation: hash the chunk on download and compare. A mismatch means re-fetch from another replica or uploader; never serve bytes that do not hash to their identifier.
* **Concurrent edits.** Two devices edit the same base version offline. Version vectors expose the fork; the resolution is a conflict copy and a human decision, because binary content cannot be merged safely.
* **Deletion racing an edit.** One device deletes the file while another edits it. If the edit publishes after the tombstone, the file resurrects against the deleter's intent; if the tombstone wins unconditionally, the edit is lost. Decide the rule explicitly — typically, an edit concurrent with a delete produces a conflict copy under a restorable name — and record the outcome rather than letting arrival order decide silently.
* **Metadata and content disagreeing.** A manifest lists a chunk the store does not have — after a partial publish, a lost chunk, or a bad garbage collection. That version is corrupt or incomplete until the chunk is repaired, and it must not be served as a complete file. Detect it by checking manifest identifiers against the store, repair by re-uploading or re-fetching the missing chunks, and only then expose the version.
* **Premature garbage collection.** Deleting a file decrements reference counts, but a chunk still referenced by another file's manifest — or by a version a lagging replica has not yet seen — must survive. Collect only chunks with a zero count referenced by no live or retained manifest, after a grace period that lets in-flight publishes land.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Start with whole-file upload** when files are small, edits are rare, or links are reliable. It is the simplest correct design, and most file-sync problems at small scale never outgrow it.
2. **Add content-addressed chunks and the missing-set handshake** when re-uploading unchanged bytes hurts — large files, frequent small edits, or unreliable links. Chunk size is then a tuning parameter: larger chunks mean smaller manifests and fewer requests; smaller chunks mean finer dedup and less re-sent data after an edit.
3. **Use content-defined boundaries** as soon as insertions, deletions, or moved blocks occur anywhere but the end of the file. Fixed-size boundaries are acceptable only for append-mostly files, where the shift problem rarely fires.
4. **Add version vectors and conflict copies** when more than one device can edit the same file while offline. A server sequence alone cannot distinguish a descendant from a concurrent edit; the vector can.
5. **Separate metadata operations and tombstones** when renames and deletions are common, or when several replicas sync. Zero-byte renames and non-resurrecting deletes are the payoff.
6. **Reverse deliberately.** If per-user encryption must eliminate cross-user deduplication, accept that cost explicitly and recover what dedup remains within each user's library; if files shrink to where manifest overhead dominates, collapse back toward whole-file transfer rather than carrying chunk machinery by habit.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record, per file type: typical size, edit pattern (append, insert, rewrite), and whether concurrent offline editing is possible — these three facts choose the chunking and versioning rules.
* Choose chunk size (and CDC minimum/maximum bounds) from measured edit patterns, and monitor the resulting chunk-size distribution.
* Verify every uploaded chunk by hash before storing it under its claimed identifier; reject mismatches loudly.
* Publish manifests only when every referenced chunk is present and verified; never expose a version pointing at missing chunks.
* Store a chunk once per identifier; reference-count chunks across manifests and garbage-collect only unreachable, unreferenced chunks after a grace period.
* Hash chunks on download and compare with their identifiers before serving or writing them to disk.
* Attach a version vector to every version; treat concurrent vectors as a fork requiring a conflict copy, never as a fast-forward.
* For binary files, offer conflict copies, not automatic merge; reserve merging for formats with a defined merge semantics.
* Sync rename, move, and delete as metadata operations on stable file identifiers; retain tombstones until all replicas acknowledge deletion.
* Decide and document the deletion-versus-edit race rule before it happens in production.
* Reconcile manifests against the chunk store on a schedule: a manifest listing a missing chunk is corrupt until repaired.
* Test the unhappy paths: an interrupted upload resumed by missing-set recomputation, a corrupted chunk detected by hash, two offline edits of one base version, and a delete racing an edit.
* State the deduplication/encryption tradeoff for your deployment — per-user keys versus convergent encryption — and which files may be deduplicated across users.

## Next[​](#next "Direct link to Next")

* Continue to [Live location tracking](/docs/system-design/live-location.md) for the next system-design exercise: reporting the positions of moving devices without overwhelming the store.
* Revisit [Watch progress without losing your place](/docs/system-design/watch-progress.md) for the checkpoint discipline that resumable chunk upload depends on.

## References[​](#references "Direct link to References")

* [Watch progress without losing your place](/docs/system-design/watch-progress.md) — checkpoint state for resumable transfers.
* [Keeping browser and backend state in sync](/docs/networking/realtime-sync.md) — reconnect, resumption, and ordering for live updates.
* [Cryptographic hashes](/docs/cryptography/overview.md#cryptographic-hashes) — the canonical home for hash definitions and verification.
* rsync and librsync — the rolling-checksum delta-transfer approach: compare a new file against a held copy by content, and transfer only the changed regions.
