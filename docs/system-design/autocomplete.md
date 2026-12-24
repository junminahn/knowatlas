# Prefix suggestions in milliseconds

Autocomplete turns the first characters a person types into a short list of completions they can pick or ignore. One completion answers one question: given this typed **prefix** — the opening characters of a query, such as `pre` in `pre…` — which stored queries starting with those characters are most worth showing? The answer is expected after almost every keystroke, fast enough that the next character has not yet arrived, conventionally within milliseconds rather than after a slow search. Meeting that budget means moving the sorting work offline: execute the search once per index build, not once per keystroke, then serve the prepared answer from a static structure. This guide is the canonical home for prefix indexing in this series; other guides link here instead of re-explaining how a prefix lookup works.

*Audience: engineers building a search suggestion box that must answer on every keystroke. Assumes: basic client/server vocabulary, short-lived response caching from [content delivery networks (CDNs), web application firewalls (WAFs), and edge delivery](/docs/networking/cdn-and-waf.md) — identical prefix responses can be cached briefly — and batch processing of logs from [Message queues and event streaming](/docs/messaging/messaging-systems.md) — query logs can be aggregated asynchronously off the read path.*

Test yourself: [take a quiz on this guide](/quiz?guide=system-design/autocomplete).

Design exercise

This guide is a design exercise. It uses a search suggestion box as its motivating case to teach prefix indexing in general; it makes no claim about the undisclosed internals of any real product.

## The problem: scanning and sorting on every keystroke[​](#the-problem-scanning-and-sorting-on-every-keystroke "Direct link to The problem: scanning and sorting on every keystroke")

Start with the obvious design. Store every distinct query people have submitted. On each keystroke, the server receives the typed prefix, scans all stored queries, keeps the ones that start with that prefix, sorts the matches by popularity, and returns the first ten. For a small vocabulary — a few hundred product names, an internal command list — this is correct, current, and easy to reason about.

The design fails as the stored vocabulary grows, for three compounding reasons:

* **The scan grows with the corpus.** Filtering examines every stored query (or every match an index returns) on every keystroke, even though successive keystrokes repeat almost the same work: `p`, `pr`, `pre`, and `pref` each rescan and resort overlapping match sets.
* **Short prefixes match a huge fraction of the corpus.** Sorting the matches for `a` or `th` means ranking a substantial share of all stored queries before discarding all but ten of them.
* **The latency budget does not grow with the corpus.** A suggestion that arrives after the person has typed the next two characters is worse than none, so the expensive part — choosing the top ten — cannot be left to query time.

Client-side **debouncing** — waiting briefly until typing pauses before sending a request — reduces how often this scan runs, but it does not fix the scan itself: the request that eventually arrives still filters and sorts per arrival. Even a database index that finds prefix matches quickly still leaves the ranking of a short prefix's enormous match set to query time.

| Question                    | Scan, filter, and sort per keystroke  | Trie with precomputed top 10 (below)  |
| --------------------------- | ------------------------------------- | ------------------------------------- |
| Where does the work happen? | At query time, repeated per keystroke | At build time, once per index version |
| Work for the prefix `pre`   | Scan the corpus, collect, sort        | Walk three characters, read a list    |
| How does cost grow?         | With corpus size and match count      | With prefix length only               |
| How fresh are suggestions?  | As fresh as the last stored query     | As fresh as the last index rebuild    |

## The model: walk a trie, then read its precomputed list[​](#the-model-walk-a-trie-then-read-its-precomputed-list "Direct link to The model: walk a trie, then read its precomputed list")

A **trie** (prefix tree) stores strings character by character along paths from a root node. Each edge is labeled with one character, so the path `p` → `r` → `e` spells the prefix `pre`, and every stored query beginning with `pre` lives in the subtree below that node. Queries that share a prefix share those nodes: the characters `pre` are stored once, not repeated inside every stored query that starts with them. A query with no matching path has no suggestions, and the empty prefix is answered by a global top-10 list stored at the root, useful before anyone has typed anything.

Answering a suggestion request is then only a walk: follow the edges for the characters typed, in order, and read the answer attached to the node you reach. Because that answer is precomputed during the index build (next section), the cost is O(prefix length) — work proportional only to the number of characters typed, independent of how many queries are stored and independent of how large the matched subtree is.

## Design rules[​](#design-rules "Direct link to Design rules")

### Precompute the top 10 completions at every node during the build[​](#precompute-the-top-10-completions-at-every-node-during-the-build "Direct link to Precompute the top 10 completions at every node during the build")

During the build, compute for each trie node the **top-K** list for its subtree — the best `K` completions below that node, where `K` is the number of suggestions returned (here, 10) — ranked by the popularity score defined below. Store that list at the node. Query time becomes a walk plus a list read: nothing is filtered, collected, or sorted when a keystroke arrives.

Precomputation trades memory against query-time work, and you choose where on that trade to sit:

* **Precompute everywhere.** Every node carries its top 10, so every query is O(prefix length). Memory grows with node count times `K`; keep it affordable by storing each distinct completion string once in a shared pool and letting node lists hold identifiers or offsets into that pool, not copies of full strings.
* **Traverse and rank at query time.** Store no per-node lists. A query walks to its node, then traverses the whole subtree below it and ranks what it finds. Memory stays small, but a short prefix re-creates exactly the naive cost this design exists to avoid.
* **Hybrid depth.** Precompute top-10 lists only down to a chosen depth (for example the first few characters, where subtrees are largest) or only at nodes measured to be hot. Below that depth the subtree is small enough to traverse and rank at query time. Pick the depth from measured node counts and measured latency, not by guesswork: deep, rare nodes are where precomputed lists waste the most memory for the fewest queries served.

Pay the search cost at index-build time: walk the typed prefix, then read the stored Top-K list.

### Rank completions by a popularity score with decay[​](#rank-completions-by-a-popularity-score-with-decay "Direct link to Rank completions by a popularity score with decay")

Rank completions by a **popularity score**: an aggregated, weighted count of how often a completion was submitted in the query log, rather than a raw count of clicks on suggestions already shown. Counting submissions avoids a feedback loop in which whatever the list already shows gets clicked, counted again, and shown forever regardless of actual demand. Apply a minimum-count threshold during the build so one-off submissions never reach the index at all.

Give recent evidence more weight with **decay** (recency weighting): each occurrence contributes less as it ages, commonly by halving its weight every chosen period — its half-life — so a term that was popular last quarter does not outrank what people type today, and a genuine new trend can displace it. With decay, the score is a fading sum over time rather than an all-time total. Break ties deterministically, for example alphabetically by normalized form, so equal scores produce a stable list between rebuilds instead of reshuffling on every build.

### Build the index offline from the query log, and serve it as a static structure[​](#build-the-index-offline-from-the-query-log-and-serve-it-as-a-static-structure "Direct link to Build the index offline from the query log, and serve it as a static structure")

Separate the write path from the read path. Writing stays cheap and asynchronous: recording a submitted query is one append to a log, handled in batches as described in [Message queues and event streaming](/docs/messaging/messaging-systems.md). Reading becomes fast and static: servers load one built index version and answer keystrokes from it, so the index can be replicated to many servers, preloaded into memory, and cached like any static response.

The offline pipeline is a fixed sequence, run on a schedule:

1. **Aggregate.** Read the query log since the last build (or a decaying window over it) and count normalized queries, applying the decay weights and minimum-count threshold above.
2. **Filter.** Drop terms the moderation rules below exclude, before they can enter any list.
3. **Build.** Insert the surviving completions into a new trie and compute each node's top 10. Rebuilding from scratch avoids patching a live structure.
4. **Publish.** Swap serving servers to the new index version atomically, keep the previous version for rollback, and warm caches for hot prefixes before the swap carries traffic.

This separation buys a freshness-versus-cost trade you control explicitly. Rebuilding every few minutes keeps suggestions current but pays a full build each time; rebuilding hourly or daily is cheap and leaves suggestions stale in between. Choose the cadence from how fast your vocabulary and its popularity actually change, and monitor the age of the served index so staleness is a stated number, not a surprise.

Rebuilds are periodic rather than incremental because incremental updates are hard in a trie: adding one term can change the top-10 list at every ancestor node, and removing a term may require promoting an eleventh candidate that only a subtree scan can identify. Patching those lists under concurrent reads invites exactly the inconsistency the static version exists to prevent. Handle the rare urgent removal (a term that must disappear now, not at the next build) with a small exclusion list checked at serve time until the next rebuild — an overlay on the static index, not a mutation of it.

### Normalize before indexing, and tokenize deliberately[​](#normalize-before-indexing-and-tokenize-deliberately "Direct link to Normalize before indexing, and tokenize deliberately")

Index a **normalized** form of each query, and normalize the typed prefix the same way before walking the trie. Normalization folds away differences that should not create distinct entries or missed matches: case (`Pre` and `pre` are one entry), accents and **diacritics** (marks such as the acute accent in `é`, folded to `e` where the product's languages allow it), repeated whitespace, and punctuation differences. Store the display form — the capitalization and spelling shown to the person — separately from the normalized key used for lookup, so folding for matching never degrades what is shown.

**Tokenization** is splitting text into **tokens** (individual terms) on word boundaries such as spaces and punctuation. Decide, and document, how tokenization interacts with the trie: whether a space is an ordinary trie character in a whole-phrase index (matching only from the start of the phrase), or whether token starts are also indexed so a prefix typed at the start of any word can complete the phrase. Either choice is defensible; mixing them accidentally — indexing one way and querying the other — silently returns no suggestions for multi-word prefixes.

### Personalize by re-ranking generic candidates, never by per-user indexes[​](#personalize-by-re-ranking-generic-candidates-never-by-per-user-indexes "Direct link to Personalize by re-ranking generic candidates, never by per-user indexes")

Generic popularity is a good shared answer, but it can be adjusted per person without building anything per person. Fetch more candidates than you will show — the generic top 50 or 100 instead of 10 — then re-rank that candidate set with a personal signal, such as a boost for completions the same person previously submitted or selected, and truncate to the ten shown. A **re-ranking layer** sits on top of the generic index: it mutates scores for one response, never the shared index.

Per-user indexes fail on arithmetic: storage and rebuild cost multiply by the number of users, and each user's history is too sparse to populate a trie of its own. Re-ranking keeps one shared, rebuildable index and confines per-person work to one small candidate list per request. Derive the personal signal only from data the product is entitled to use for that person, and re-rank after any shared caching step (below), never before it.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Stale suggestions.** A removed product, a renamed term, or a dead trend remains in the served index until the next rebuild, and a needed new term is invisible until then. Bound the staleness by your rebuild cadence, publish the served index's age to dashboards, and keep the serve-time exclusion list for removals that cannot wait (see the build pipeline above).
* **Offensive or manipulated completions.** Query logs are user-generated: people submit offensive terms, and automated traffic can submit a term repeatedly to inflate its count into the top 10. Exclude moderated and blocklisted terms at build time, so exclusion is a build input rather than a per-keystroke check, and let the minimum-count threshold and decay weights blunt coordinated inflation. Treat a term's sudden appearance in a top-10 list as an alertable anomaly, not a curiosity.
* **Short-prefix blow-up and long-prefix sparsity.** Very short prefixes match enormous subtrees: precomputing full candidate lists for them is wasteful (store only the top 10, and consider the hybrid depth), while their generic top 10 says little about any one person. At the other end, long and rare prefixes have almost no stored data, so their lists are empty or rest on a handful of submissions. The minimum-count threshold decides that trade deliberately: below it, return fewer suggestions or none rather than dressing up noise as a ranking. Define the empty-prefix and no-match answers explicitly — global top 10 at the root, empty list for an unknown long prefix.
* **Typo tolerance is an explicit non-goal.** A basic trie matches exact prefixes only: a mistyped character walks off the tree and returns nothing. Tolerating typos needs structures built around **edit distance** — the minimum number of single-character insertions, deletions, and substitutions that turns one string into another — such as generating likely edits of the typed prefix and searching for matches within a small edit distance. That is a different design with different costs; this guide's trie deliberately does not attempt it, and no serving path should pretend a misspelling is a prefix.
* **Hot prefixes concentrate load.** A one-character or two-character prefix can account for a large share of all keystrokes, hammering whichever server answers it. Cache responses by normalized prefix, locale, and index version in memory, and in front with a short time to live (TTL) where the caching contract in [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) allows it. Pre-warm the known hot prefixes when a new index version is published. Cache only the generic response in shared caches; a personalized final list is per-person data and must never be served from a cache key another person can hit.

## Choose in this order[​](#choose-in-this-order "Direct link to Choose in this order")

1. **Precompute the top 10 at every node** when node-count memory is affordable and the per-keystroke latency budget is tight. This is the design above, and the right default for a large vocabulary typed character by character.
2. **Choose the hybrid depth when memory dominates.** Precompute lists only for shallow or measured-hot nodes, and traverse-and-rank the smaller subtrees below them at query time. Let measurements of node counts and latency set the depth.
3. **Traverse and rank at query time** when the vocabulary is small, match sets are small, or suggestions must reflect a submission immediately. At that scale the simpler index wins, and the naive per-keystroke cost is genuinely small.
4. **Add personalization as re-ranking** only on top of a generic path that already meets its latency budget. Fetch a larger candidate set, adjust it per person, and truncate; do not revisit the index structure for personalization.
5. **Reverse when the requirement changes, not from habit.** If typo tolerance or meaning-based (rather than prefix-based) suggestions become mandatory, the basic trie is the wrong tool — adopt an edit-distance or similarity structure deliberately instead of stretching the trie. If traffic falls and rebuild operations cost more than the latency they buy, collapse toward the query-time design and verify suggestions against the built index before switching.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Normalize identically at build and at query time; store display forms separately from normalized keys, and test case and diacritic variants of the same term.
* State how tokenization interacts with the trie, and test multi-word prefixes under that rule.
* Define the answers for the empty prefix, a very short prefix, and a no-match prefix; test all three.
* Version every index build; swap atomically, retain the previous version for rollback, and dashboard the served index's age alongside build duration and build failures.
* Document the aggregation window, decay half-life, and minimum-count threshold, and review them when suggestion quality or abuse patterns change.
* Apply moderation and blocklist exclusion at build time; test that an excluded term appears in no node's top 10, and rehearse the serve-time exclusion list for urgent removals.
* Measure index memory per node; store each completion string once in a shared pool that node lists reference by identifier, and set the hybrid depth from those measurements rather than from a guess.
* Measure end-to-end suggestion latency per keystroke, including long prefixes and cold caches, not only the average prefix.
* Cache generic responses by normalized prefix, locale, and index version; set a short TTL, pre-warm hot prefixes on publish, and never share a personalized list through a shared cache.
* Re-rank personalization only over a fetched generic candidate set (top 50–100, truncated to 10), using only data the product may use for that person.
* Test the unhappy paths deliberately: an unknown prefix returns empty by design, a typo returns empty (typo tolerance is a non-goal), a removed term survives only until the exclusion list or next rebuild catches it, and a blocked term never surfaces at any prefix.
* Alert on zero-suggestion rate by prefix length, cache hit rate for hot prefixes, and sudden new entrants into any shallow node's top 10.

## Next[​](#next "Direct link to Next")

* Continue to [Adaptive bitrate streaming](/docs/system-design/adaptive-bitrate-streaming.md) for the next system-design exercise: switching video quality as network conditions change without stalling playback.
* Revisit [Message queues and event streaming](/docs/messaging/messaging-systems.md) for the batch log processing behind the offline build, and [Distributed counters without a hot partition](/docs/system-design/distributed-counters.md) for deriving a fast read projection from retained events.

## References[​](#references "Direct link to References")

* [Message queues and event streaming](/docs/messaging/messaging-systems.md) — batch processing of the query log that feeds the offline build.
* [CDNs, WAFs, and edge delivery](/docs/networking/cdn-and-waf.md) — short-TTL caching of generic prefix responses in front of the index servers.
* [Distributed counters without a hot partition](/docs/system-design/distributed-counters.md) — events as the source of truth and a derived projection built for fast reads.
* Martin Kleppmann, *Designing Data-Intensive Applications* (O'Reilly, 2017) — batch pipelines and deriving secondary indexes from event logs.
* Donald E. Knuth, *The Art of Computer Programming, Volume 3: Sorting and Searching* (Addison-Wesley, 1998) — digital searching and trie (prefix tree) structures.
