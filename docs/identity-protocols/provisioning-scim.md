# Provisioning identities with SCIM

System for Cross-domain Identity Management (SCIM) 2.0 answers the question SSO cannot: should this account exist in this application, with these attributes and group memberships, right now? SCIM is an HTTP provisioning protocol between a directory-side client and an application-side server. It creates the account before the first login, updates it while the person changes roles, and disables it when the person leaves — none of which a SAML assertion or an ID token, however valid, can do.

*Audience: engineers implementing SCIM endpoints in applications, or connecting an identity provider (IdP) to one. Assumes: SSO via [OpenID Connect](/docs/identity-protocols/openid-connect.md) or [SAML 2.0](/docs/identity-protocols/saml-2.md) handles sign-in; SCIM handles the lifecycle around it.*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/provisioning-scim).

## The lifecycle SSO leaves undone[​](#the-lifecycle-sso-leaves-undone "Direct link to The lifecycle SSO leaves undone")

Provisioning converges account state continuously — before the first login and after the last one.

The three lifecycle verbs map to business events that happen whether or not anyone logs in:

* **Joiner** — a person is hired, assigned to the application, and must have an account (often with group memberships) *before* their first sign-in, or first sign-in fails or forks into a duplicate.
* **Mover** — department, manager, title, or group changes must propagate without waiting for the person to sign in again; stale attributes silently become stale authorization inputs everywhere.
* **Leaver** — disablement must happen on the leaver event, not the next login attempt that may never come. Disabling a directory account blocks new SSO authentication; it does not, by itself, remove application accounts, groups, or live sessions.

Just-in-time (JIT) provisioning — creating or updating the local account from the SSO assertion at first sign-in — covers joiner and some mover cases with tests. Its structural blind spot is the leaver: JIT never removes anyone, because removal is defined by *absence* of events, and SSO delivers no events. SCIM exists to close exactly that gap.

| Concern                                | SSO only (OIDC/SAML) | JIT provisioning      | SCIM                   |
| -------------------------------------- | -------------------- | --------------------- | ---------------------- |
| Account exists before first login      | No                   | No (created at login) | Yes                    |
| Attributes/groups update without login | No                   | No                    | Yes                    |
| Leaver disabled without logging in     | No                   | No                    | Yes                    |
| Login authentication                   | Yes                  | Yes                   | No — separate protocol |

## Roles, and a terminology trap[​](#roles-and-a-terminology-trap "Direct link to Roles, and a terminology trap")

SCIM’s role names collide with SAML’s. In SCIM:

* the **SCIM client** is the provisioning engine — usually the IdP or an identity-governance service pushing changes;
* the **SCIM service provider** is the *application* exposing the SCIM server endpoints.

The application is the “service provider” in SCIM and the “service provider” in SAML too, but for opposite reasons: SAML’s SP consumes assertions at login; SCIM’s service provider receives lifecycle writes between logins. Keep the direction straight in every design document: **SCIM flows server-to-server from the directory’s client to the application, continuously; SSO assertions flow at sign-in time.**

The identity source chain is typically human resources (HR) system → IdP/directory → each application. SCIM standardizes the last hop. It does not reconcile HR against the directory, and it assumes the client has already decided who is in scope.

## Schema: Users, Groups, and extensions (RFC 7643)[​](#schema-users-groups-and-extensions-rfc-7643 "Direct link to Schema: Users, Groups, and extensions (RFC 7643)")

SCIM defines a common JSON schema so any compliant client can drive any compliant server:

* **User** — core attributes such as `userName` (required, unique per service provider; the usual correlation key), `name`, `emails`, `active` (administrative state: `false` means suspended/disabled, with the exact effect defined by the application), `groups` (read-back membership; treat it as outcome state — write membership through `PATCH` on the Group resource, not by writing `User.groups`, unless the advertised schema marks it writable), and `externalId` (the client’s own identifier for correlation).
* **Group** — `displayName`, `members` (references to Users), `externalId`. Group membership is where most provisioning value — and most synchronization bugs — live.
* **Extensions** — namespaced schema URIs add attributes (the enterprise User extension adds `organization`, `manager`, `employeeNumber`). Custom extensions are normal; undocumented per-deployment attribute meanings are the interop hazard, so publish the mapping.

Three schema rules prevent the classic failures:

* **Correlate on `userName` + `externalId`, deliberately.** `userName` must be unique at the service provider; `externalId` is the client’s key and is invaluable for reconciliation, but the server-assigned `id` is the resource identity. Apply a deterministic precedence — exact `externalId` match first (the client’s stable key), then case-normalized `userName` (normalize the way your directory does; case variants are a classic duplicate source) — and enforce uniqueness of both server-side. Query by the chosen key before create; if keys point to different accounts, fail with a loud 409 conflict for manual reconciliation rather than merging or duplicating silently.
* **`active: false` is the leaver verb; `DELETE` is the exception.** Soft-disable preserves audit history and permits rehire reactivation; hard delete is reserved for erasure requirements. Whichever you choose, define its effect on sessions and tokens (below) — SCIM does not.
* **Passwords do not provision.** SCIM’s schema historically includes a `password` attribute for initial password setting; modern enterprise practice is to authenticate at the IdP (SSO) and never synchronize password material into applications. An application that accepts SCIM passwords has recreated credential sprawl.

## Protocol: CRUD, discovery, and queries (RFC 7644)[​](#protocol-crud-discovery-and-queries-rfc-7644 "Direct link to Protocol: CRUD, discovery, and queries (RFC 7644)")

SCIM is a REST-style HTTP protocol over JSON (`application/scim+json`) with two resource collections:

| Operation | Request                                                                    | Typical trigger                                                    |
| --------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Create    | `POST /Users` / `POST /Groups`                                             | Assignment, joiner event                                           |
| Look up   | `GET /Users?filter=userName eq "ada@example.com"`                          | Match-before-create, reconciliation                                |
| Replace   | `PUT /Users/{id}`                                                          | Full attribute replacement (client asserts complete desired state) |
| Patch     | `PATCH /Users/{id}` with `PatchOp` operations (`add`, `replace`, `remove`) | Partial updates, group membership changes, `active` flips          |
| Delete    | `DELETE /Users/{id}`                                                       | Hard removal where supported                                       |
| Discover  | `GET /ServiceProviderConfig`, `/Schemas`, `/ResourceTypes`                 | Capability negotiation at connection setup                         |

Design obligations the protocol puts on the server:

* **Advertise, then honor, capabilities.** `ServiceProviderConfig` declares PATCH support, bulk support, filtering support, sorting, authentication schemes, and pagination bounds; `/Schemas` lists the resource schemas and extensions the server supports, and `/ResourceTypes` lists its resource types with their endpoints and schema references. Clients that assume PATCH, or servers that advertise it incompletely, produce the majority of integration failures. Read the config; do not assume. If filtering is not advertised, fall back to bounded listing with client-side matching — never assume an unimplemented filter silently worked.
* **Filtering is part of the contract.** The filter grammar (`eq`, `co`, `pr`, `and`/`or`, attribute paths) is how clients find resources before creating them and how reconciliation sweeps run. Implement the subset you advertise, correctly — a filter that silently returns empty is a duplicate-account generator.
* **Pagination must be stable.** Index-based paging (`startIndex`/`count`) shifts under concurrent writes; cursor-based pagination (RFC 9865, October 2025) adds opaque `cursor`/`nextCursor` traversal for backends that page by keyset. At directory scale, prefer cursors and treat re-authorization per page as mandatory (permissions change mid-sweep). Either way, never silently truncate a reconciliation sweep.
* **Errors are machine-readable.** SCIM error responses (`409` duplicates, `400` with `scimType` such as `invalidFilter`, `404`) drive client retry logic. Returning HTML error pages or 200-with-apology bodies breaks every compliant client.

Group membership deserves explicit design: `PATCH` operations on `/Groups/{id}` (`add`/`remove` members) are how entitlements converge. Decide whether group sync is authoritative (server state is replaced to match the client) or additive, who may write membership, and how membership removal propagates to roles — additive-only sync accumulates access forever.

## Authenticating the SCIM channel[​](#authenticating-the-scim-channel "Direct link to Authenticating the SCIM channel")

A SCIM client credential is a directory-write credential: compromise means arbitrary account creation, group manipulation, and deprovisioning sabotage across every connected application. Rules:

* TLS is mandatory in practice and in the specification’s security considerations; there is no plaintext mode worth designing for.
* Authenticate with a scoped credential per connection: an OAuth 2.0 client-credentials access token (short-lived, audience = this SCIM server) where the IdP supports it, or a per-connection bearer token treated as a password (stored in a vault, rotatable, revocable independently per application).
* Scope the credential to provisioning operations on this application only — never reuse the SSO client registration, and never grant user-delegated tokens for a machine channel.
* Log SCIM writes as security events (who/what changed which account or group) at both ends; provisioning traffic is the audit trail for joiner/mover/leaver decisions.

## Deprovisioning that actually removes access[​](#deprovisioning-that-actually-removes-access "Direct link to Deprovisioning that actually removes access")

Setting `active: false` (or deleting) is the provisioning half of a leaver. The access half has separate clocks, and conflating them is how “disabled” users retain working sessions:

1. **Account state** — the application account is disabled/deleted and group memberships removed (SCIM’s job, above).
2. **Live sessions and tokens** — existing application sessions, refresh tokens, and stateless access tokens remain valid until expired, revoked, or introspected. Termination requires session revocation at the application and, for federated sessions, logout propagation — the layers are enumerated in [authentication flow patterns](/docs/authentication/flow-patterns.md#logout-is-more-than-clearing-browser-state).
3. **Downstream copies** — attributes and memberships copied into other systems (caches, replicas, warehouses) converge on their own schedules. SCIM guarantees the application’s account state, not the universe.

Define the leaver SLA in those terms (“account disabled within the sync interval; sessions revoked on the deprovisioning event; tokens expire within their bounded lifetime”) and test it end-to-end. An integration test that only asserts `active: false` was stored proves the easiest third.

## Events and asynchronous exchange (RFC 9967)[​](#events-and-asynchronous-exchange-rfc-9967 "Direct link to Events and asynchronous exchange (RFC 9967)")

Base SCIM is request/response polling and pushing. RFC 9967 (May 2026) adds SCIM **events**: lifecycle changes emitted as Security Event Tokens (SETs, RFC 8417) — signed JWTs (JSON Web Tokens) whose `events` claim carries URNs such as resource-added, provisioning-create (notice or full payload), and provisioning-patch. Subjects are identified with the `sub_id` claim (RFC 9493), deliberately not the JWT `sub` claim, to avoid confusion with authorization tokens. The same RFC optionally allows asynchronous SCIM requests (acknowledge now, complete later).

Adopt events when receivers need change notification without polling sweeps; expect a transition period where webhooks (non-standard, per-vendor) coexist. Related newer work extends the model rather than replacing it: cursor pagination (RFC 9865, above) and a Device resource type for managed-device provisioning (RFC 9944). Check the SCIM Working Group’s document list for current status before building on extensions; the 2015 core (RFC 7642/7643/7644) remains the interop baseline.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Duplicate accounts** — create-before-query races, case-variant `userName` values, or filters returning empty incorrectly. Counter: query-before-create, server-side uniqueness, deterministic matching rule, conflict handling tested.
* **PATCH assumptions** — clients issuing `PatchOp` requests to servers that advertise no PATCH (or implement `replace` on `members` incorrectly). Counter: capability discovery at setup, contract tests per operation.
* **Additive-only group sync** — memberships only ever grow; leavers and role-changes keep access. Counter: authoritative removal semantics, periodic reconciliation sweeps comparing full desired state.
* **Attribute-mapping loss** — custom extensions, multi-valued `emails`, or manager references dropped or mistranslated, breaking downstream rules silently. Counter: published mapping table, round-trip tests on every mapped attribute.
* **Deprovisioning theater** — `active: false` stored, sessions and refresh tokens untouched. Counter: the three-clock design above, tested with live sessions.
* **Over-scoped connections** — one SCIM credential for every application, or provisioning rights on groups the IdP should not write. Counter: per-application credentials, assignment-scoped client configuration, write auditing.

Illustrative shape of the core operations (values are examples, not a prescribed deployment):

```
POST /Users                         create (joiner)

GET  /Users?filter=userName eq "…"  look up before create / reconcile

PATCH /Users/{id}  [{ "op": "replace", "path": "active", "value": false }]

                                    disable (leaver)

PATCH /Groups/{id} [{ "op": "remove", "path": "members[value eq \"{id}\"]" }]

                                    remove membership
```

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Source-of-truth chain documented (HR → directory → application), with in-scope assignment rules.
* Matching rule (`userName`/`externalId`), uniqueness, and conflict behavior implemented and tested server-side.
* Capabilities discovered from `/ServiceProviderConfig`; only advertised operations used; filters and pagination implemented as advertised.
* Group sync authoritative in both directions (add *and remove*), with reconciliation sweeps on a schedule.
* Per-application SCIM credentials over TLS, vaulted and rotatable; writes audit-logged at both ends.
* Deprovisioning defined across account state, live sessions/tokens, and downstream copies — each with an owner and a tested bound.
* No password material provisioned; authentication remains at the IdP via SSO.
* Contract tests against a real client for create, filter, PATCH, disable, group changes, and error shapes.

## Next[​](#next "Direct link to Next")

* Continue to [delegated and decoupled flows](/docs/identity-protocols/delegated-flows.md) for the authorization patterns that consume provisioned identities on devices and across services.
* Revisit [SAML 2.0](/docs/identity-protocols/saml-2.md#single-logout-slo) and [OpenID Connect](/docs/identity-protocols/openid-connect.md#sessions-and-logout-four-specifications-one-hard-truth) for the sign-in-side session behavior deprovisioning must complement.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [SCIM Core Schema — RFC 7643](https://datatracker.ietf.org/doc/html/rfc7643) · [SCIM Protocol — RFC 7644](https://datatracker.ietf.org/doc/html/rfc7644) · [SCIM Definitions — RFC 7642](https://datatracker.ietf.org/doc/html/rfc7642)
* [Cursor-Based Pagination — RFC 9865](https://datatracker.ietf.org/doc/html/rfc9865)
* [SCIM Events (SET profile) — RFC 9967](https://datatracker.ietf.org/doc/html/rfc9967)
* [Security Event Tokens — RFC 8417](https://datatracker.ietf.org/doc/html/rfc8417)
