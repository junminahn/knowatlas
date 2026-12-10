# Negotiated access: GNAP, UMA, and authorization APIs

OAuth 2.0 (Open Authorization) fixes the shape of a grant in advance: enumerated grant types, a pre-registered client, scope strings, and consent collected synchronously in the browser. Three later designs relax a different part of that shape. GNAP (Grant Negotiation and Authorization Protocol) negotiates the grant itself between a key-bound client instance and the authorization server (AS); UMA (User-Managed Access) 2.0 lets a resource owner manage party-to-party sharing asynchronously through an AS; and the AuthZEN Authorization API standardizes the per-request decision call between an enforcement point and a decision engine. They solve neighboring problems and are routinely confused with one another.

*Audience: architects evaluating delegation designs beyond standard OAuth grants. Assumes: [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md), [hardening OAuth](/docs/identity-protocols/oauth-hardening.md), and the decoupled patterns in [delegated flows](/docs/identity-protocols/delegated-flows.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/negotiated-authorization).

## GNAP: negotiate the grant, bind everything to a key[​](#gnap-negotiate-the-grant-bind-everything-to-a-key "Direct link to GNAP: negotiate the grant, bind everything to a key")

GNAP (RFC (Request for Comments) 9635, October 2024; resource-server connections in RFC 9767, April 2025) is a clean-room delegation protocol by the same standards community that produced OAuth 2.0 — and it is explicit that it is **not an extension of OAuth 2.0, not wire-compatible with it, and not “OAuth 3.0”** except as an informal nickname the RFC does not use. The GNAP Working Group concluded after publishing; the protocol expects to coexist with OAuth 2.0 rather than replace it in place.

The roles shift subtly. The **resource owner** is whoever holds rights to the resources and approves delegation — which may not be the **end user** operating the client instance. The **client instance** is a running piece of software identified by a public key it proves possession of (key-bound requests throughout), rather than by a pre-registered `client_id` string the AS must already know. When resource owner and end user differ, AS policy decides whose approval satisfies the grant (for example, the end user operates the client while the resource owner approves in their AS account); the grant request’s interaction section states who must be reached.

A GNAP exchange has one entry point and a continuation, instead of OAuth’s endpoint-and-grant sprawl:

1. The client instance POSTs a grant request describing, in structured form, what it wants: access rights as objects (type, resource identifier, actions, locations — plain strings remain as shorthand), any subject information or identity assertions it is requesting alongside API access, how the user can be reached for interaction, and its key proof.
2. The AS evaluates policy and responds with a continuation handle (`continue` URI, a Uniform Resource Identifier (URI), plus short-lived continuation access credentials that authorize only continuing this grant request — distinct from the final resource access tokens) and the interaction methods it will accept — for example, a browser redirect or a user-code entry, chosen in negotiation rather than fixed by grant type.
3. Interaction completes through the negotiated method (the user approves at the AS; no browser is required for some methods), and the client continues the grant by presenting the continuation credentials at the continuation endpoint, still key-signed, supplying any interaction results or assertions the AS requested.
4. The AS issues key-bound access tokens for the resource server (RS), and subject information where requested — identity is in the core protocol, not an extension’s afterthought.

RFC 9767 completes the RS side: AS metadata discovery, RS registration with the AS, and key-bound token introspection by RSs. GNAP’s own contrast with OAuth 2.0 (RFC 9635, Appendix A) names the assumptions being dropped: user interaction need not happen in a browser or on the same device; client instances need not be pre-registered; access is requested as structured rights, not only scope strings; every request starts the same way and the steps are negotiated; cryptographic binding is the default rather than an optional sender-constraint add-on; and subject information travels with the grant.

Operational verdict, stated plainly so the design advice is honest: GNAP is a published Proposed Standard with a deliberate incompatibility to OAuth 2.0, and mainstream authorization-server support is not established. Adopt it where both ends are yours to implement and negotiation genuinely buys something (unknown client instances, asynchronous approval, transaction-narrow access, subject information in the same exchange). For interoperating with the existing application programming interface (API) ecosystem, build on hardened OAuth 2.0 ([hardening OAuth](/docs/identity-protocols/oauth-hardening.md)) and borrow GNAP’s ideas — structured access requests echo in OAuth Rich Authorization Requests, key binding via Demonstrating Proof-of-Possession (DPoP) or mutual TLS (mTLS) — rather than its wire format.

## UMA 2.0: the owner manages sharing with other parties[​](#uma-20-the-owner-manages-sharing-with-other-parties "Direct link to UMA 2.0: the owner manages sharing with other parties")

UMA 2.0 (Kantara Initiative Recommendation) keeps OAuth 2.0 plumbing and changes *who grants whom*. Classic OAuth authorizes an application’s access to the owner’s resources. UMA adds a **requesting party**: a person or organization (Bob) who wants access to a resource owner’s (Alice’s) resources, possibly using software neither of them operates. Alice configures access policy at an AS — independently of any access attempt, in advance — and the AS enforces her rules when Bob’s client asks.

The mechanics use three OAuth extensions:

* **Protection API.** Each resource server registers its resources with the AS (resource-set registration) using a protection API access token (PAT, obtained by the RS as a client with the `uma_protection` scope). Registration is what lets Alice see and govern her resources at the AS.
* **Permission tickets.** When Bob’s client attempts access without (sufficient) authorization, the RS asks the AS for a permission ticket correlating Bob’s exact attempted request (resource and scopes), and answers `401` with a `WWW-Authenticate: UMA` challenge carrying the AS URI and ticket. The ticket is single-use correlation state, not authority.
* **Requesting party tokens and claims gathering.** Bob’s client presents the ticket at the token endpoint under the UMA grant. The AS evaluates Alice’s policies, collecting claims as needed: claims pushed directly by the client, claims gathered interactively from Bob, or previously persisted claims (persisted claims token, PCT). If policy is satisfied, the AS issues a requesting party token (RPT) scoped to the granted permissions; the RS introspects it to learn what was actually granted.

UMA’s distinctive property is asynchrony: Alice’s management of sharing (who may see what, under which conditions) is decoupled from Bob’s access attempts in time and in parties. That is the design center classic OAuth consent screens cannot reach, because OAuth consent happens at grant time, for the owner’s own client, in one sitting. The cost is symmetric: RSs must operate protection-API registration lifecycles, guard PAT custody, and correlate tickets correctly, and the ecosystem remains a niche — health-data sharing and personal-data stores are its home ground. Reach for UMA when party-to-party, owner-managed sharing is the product; reach for plain OAuth consent when it is not.

## AuthZEN: standardize the decision call, not the grant[​](#authzen-standardize-the-decision-call-not-the-grant "Direct link to AuthZEN: standardize the decision call, not the grant")

Neither GNAP nor UMA answers the application’s per-request question — “may *this* subject do *this* action on *this* resource, now?” — which belongs to a policy decision point (PDP). The Authorization API 1.0 (OpenID Foundation Final Specification, January 2026) standardizes the wire between the **policy enforcement point (PEP)** (your app, gateway, or mesh component) and the PDP:

* **Access evaluation** — the PEP POSTs subject, action, resource, and context (each with type, identifier, and properties) and receives a boolean decision.
* **Batch evaluations** — many subject/action/resource triples in one call, for rendering user interfaces or filtering lists without one round-trip per question.
* **Search APIs** — the inverse questions: which resources may this subject use, who may use this resource, which actions are available. Search callers must themselves be authorized; enumeration of policy is information disclosure.
* **Discovery** — PDP metadata at `/.well-known/authzen-configuration` advertises endpoints and capabilities.

AuthZEN deliberately does not standardize the policy language, the engine, or how token claims become subject properties — that mapping is the integrator’s security-critical work. OAuth/OIDC tokens feed the call (claims become subject properties); AuthZEN returns the decision; the PEP enforces it. Agent-oriented bindings (mapping tool-call protocols into AuthZEN requests) are working-group drafts, not final specifications — design on the final evaluation/search core.

## Choosing among the four shapes[​](#choosing-among-the-four-shapes "Direct link to Choosing among the four shapes")

| Need                                                                                                                                                 | Shape that fits                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Known clients, fixed flows, user consent at grant time                                                                                               | OAuth 2.0 grants ([framework](/docs/identity-protocols/oauth-2.md)), hardened per [hardening OAuth](/docs/identity-protocols/oauth-hardening.md) |
| Client instances not pre-registered, negotiation/async approval, structured transaction access, subject info with the grant                          | GNAP — only where both ends implement it                                                                                                         |
| Resource owner pre-configures sharing rules for other parties’ clients                                                                               | UMA 2.0                                                                                                                                          |
| Per-request fine-grained decisions by an external engine, portable across decision engines (interface only; policy language remains engine-specific) | AuthZEN at the PEP, fed by OAuth/OIDC token claims                                                                                               |

The shapes compose: an API gateway can be an OAuth resource server *and* an AuthZEN PEP; a UMA deployment’s RS still validates RPTs over OAuth plumbing. What does not compose is pretending one substitutes for another — a PDP decision is not a delegated token, a permission ticket is not consent, and a GNAP grant request is not an OAuth authorization request.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Expecting GNAP↔OAuth interop.** Incompatible wire formats and trust models; a “GNAP-ready” OAuth AS does not exist by configuration. Counter: capability discovery per protocol, no silent translation layer inventing grants.
* **UMA complexity for simple consent.** Protection-API registration, PAT custody, and ticket correlation deployed where a consent screen suffices. Counter: apply the party-to-party test — if the requester is always the owner’s own client, OAuth already fits.
* **Untrusted inputs to the PDP.** AuthZEN decisions computed from subject properties the PEP did not validate (raw token claims without signature/audience checks). Counter: token validation first ([hardening OAuth](/docs/identity-protocols/oauth-hardening.md#bind-tokens-to-their-resource)); the PDP trusts the PEP’s inputs because the PEP authenticated them.
* **Stale cached decisions.** Batch/search results and evaluation responses cached as if they were tokens. Counter: decisions are point-in-time; cache only with explicit time-to-live (TTL) and revocation semantics, like introspection.
* **Search-endpoint leakage.** Unauthenticated or over-privileged search calls enumerating who can access what. Counter: authenticate and authorize PDP search callers as strictly as the PEP channel.

## Next[​](#next "Direct link to Next")

* Continue to [verifiable credentials](/docs/identity-protocols/verifiable-credentials.md) for the holder-presented credential model that complements server-mediated delegation.
* Revisit [hardening OAuth](/docs/identity-protocols/oauth-hardening.md) if your conclusion is that fixed OAuth grants, properly profiled, meet the need.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [GNAP — RFC 9635](https://datatracker.ietf.org/doc/html/rfc9635) · [GNAP Resource Server Connections — RFC 9767](https://datatracker.ietf.org/doc/html/rfc9767)
* [UMA 2.0 Core — Kantara Initiative](https://docs.kantarainitiative.org/uma/rec-uma-core.html) · [UMA 2.0 Grant for OAuth 2.0](https://docs.kantarainitiative.org/uma/wg/rec-oauth-uma-grant-2.0.html)
* [Authorization API 1.0 (Final, January 2026)](https://openid.net/specs/authorization-api-1_0.html)
