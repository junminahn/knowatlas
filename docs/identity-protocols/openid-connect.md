# OpenID Connect: identity on top of OAuth 2.0

OpenID Connect (OIDC) is an identity layer on OAuth 2.0: it answers “who authenticated, and how” in a signed, standard format, using OAuth’s grants, endpoints, and discovery. The authorization server becomes an OpenID Provider (OP); the client becomes a Relying Party (RP). Everything OAuth guarantees about delegation still holds — OIDC adds an authentication statement (the ID token) and, optionally, a way to fetch current claims about the user (UserInfo).

*Audience: developers building sign-in with an OP, or reviewing an RP integration. Assumes: OAuth grants, PKCE (Proof Key for Code Exchange), and client types from [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md); browser custody patterns from [authentication flow patterns](/docs/authentication/flow-patterns.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/openid-connect).

## The one rule: ID tokens and access tokens are not interchangeable[​](#the-one-rule-id-tokens-and-access-tokens-are-not-interchangeable "Direct link to The one rule: ID tokens and access tokens are not interchangeable")

| Token            | Issued for                                | Presented to     | Proves                                                         |
| ---------------- | ----------------------------------------- | ---------------- | -------------------------------------------------------------- |
| **ID token**     | The RP (audience is the `client_id`)      | The RP only      | “This user authenticated to this OP at this time, for this RP” |
| **Access token** | The resource server (audience is the API) | Resource servers | “This client may call this API within the granted scope”       |

Sending an ID token to an API as if it were an access token inverts the audience check: the API is not its intended audience and must reject it, however valid the signature. Sending an access token to an RP as proof of login is equally wrong: most access tokens do not even name the user. When a component needs both the user’s identity and API access, it obtains both artifacts and validates each for its own purpose.

## Flow shape: authorization code, with OIDC messages[​](#flow-shape-authorization-code-with-oidc-messages "Direct link to Flow shape: authorization code, with OIDC messages")

Modern OIDC sign-in is the OAuth authorization code flow plus three messages:

1. The RP sends an authorization request with `scope=openid` (plus `profile`, `email`, or other scope values for claims beyond the minimum), `state`, `nonce`, PKCE parameters, and any assurance requests (`acr_values`, `max_age`, `claims`).
2. The OP authenticates the user, applies the requested authentication context, and redirects back with a code (and careful handling of `iss` and `state` per [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#protect-the-front-channel-exact-redirects-and-the-iss-parameter)).
3. The RP exchanges the code directly at the token endpoint and receives an access token, a refresh token where granted, and the ID token.

Older response types — implicit (`id_token`, `id_token token`) and hybrid (`code id_token`, `code token`, combinations) — returned tokens through the browser-visible authorization response. They predate PKCE best practice, leak through front-channel exposure, and cannot sender-constrain tokens the same way. RFC 9700 deprecates issuing access tokens from the authorization response, and the OAuth 2.1 draft omits the implicit grant. New integrations use the code flow; hybrid is a legacy-compatibility topic, not a design starting point.

Try it in your browser

The [browser login tool](/docs/tools/browser-login.md) runs this exact public-client flow — discovery, PKCE redirect sign-in, direct token exchange, and the validation below — against an authorization server you configure, entirely from the browser tab.

## Validate the ID token; do not just decode it[​](#validate-the-id-token-do-not-just-decode-it "Direct link to Validate the ID token; do not just decode it")

An ID token is a signed JSON Web Token (JWT) whose payload is Base64url-encoded JSON. Decoding it proves nothing — anyone can forge the payload. Validation, per OpenID Connect Core §3.1.3.7, is the RP’s job (usually a library’s, configured correctly):

1. **Issuer.** `iss` must exactly equal the OP’s issuer identifier from discovery — string equality, no normalization surprises.
2. **Audience.** `aud` must contain the RP’s `client_id`, and must not contain audiences the RP does not trust (the RP knows its own client identifiers and trusted presenters from registration/configuration). If `azp` (authorized party) is present, it must name the RP or another client the RP trusts as presenter.
3. **Signature and algorithm.** Verify with the OP’s keys from its JWKS (JSON Web Key Set) endpoint, using an algorithm the RP registered (RS256 by default). Never accept `none`, and never let the token choose an unexpected algorithm or a symmetric key derived from public material. Refetch JWKS on unknown `kid` (key identifier) values, with caching bounds — key rotation is normal, key-fetch-on-demand without limits is a denial-of-service surface.
4. **Times.** `exp` must be in the future; `iat` must not be implausibly old or future-dated beyond clock-skew tolerance. Exact bounds are deployment policy — pick one (seconds-to-minutes of skew; an age bound tied to your session policy) and reject outside it rather than disabling the check. These bounds also limit how long a `nonce` value must be remembered.
5. **Nonce.** If the request sent `nonce`, the ID token must contain the same value. This binds the token to this RP’s request and defeats replay of tokens captured from other flows (the meaning of `nonce` in the browser transaction is canonical in [browser ↔ backend authentication](/docs/authentication/browser-backend.md#start-with-oidc-not-a-password-form)).
6. **Assurance, when requested.** If `acr_values` or `max_age` were sent, `acr` (Authentication Context Class Reference) must be one of the requested values and `auth_time` (when authentication actually occurred) must satisfy the maximum age. `amr` (Authentication Methods References) records which methods were used; values are informative unless your policy pins them.
7. **Binding hashes, when tokens traveled together.** Where an access token or code was returned alongside the ID token, `at_hash` (binding that access token) and `c_hash` (binding that code, in hybrid flows) appear as claims in the ID token; validate them when present.

The permanent account key is the pair (`iss`, `sub`) — issuer plus subject identifier. `sub` is unique at that issuer and is never reassigned. Email addresses change, are reassigned, and arrive unverified; `email_verified` exists precisely because presence of an `email` claim says nothing about control of the mailbox. Even a verified email identifies a mailbox, not the OP account — use it, with explicit user confirmation, for linking decisions, never as the primary key. Keying local accounts on email is account takeover by inbox recycling.

## Subject identifiers: public and pairwise[​](#subject-identifiers-public-and-pairwise "Direct link to Subject identifiers: public and pairwise")

An OP advertises `subject_types_supported`. A **public** `sub` is the same opaque value at every RP. A **pairwise** `sub` is computed per RP (per “sector” — a group of related `client_id` values the OP operator declares as one relying-party family sharing a derivation — using a salt the OP holds), so two RPs cannot correlate the same user by comparing `sub` values — a privacy property with a cost: pairwise identifiers complicate account linking across your own clients, because each client sees a different `sub` for the same person. Choose pairwise where cross-RP correlation is a genuine privacy risk (the common consumer case); choose public where your own RP suite must join accounts on `sub` without an identity-mapping service. Either way, `sub` alone is not a global key — the pair (`iss`, `sub`) is.

## UserInfo: current claims, fetched as a resource[​](#userinfo-current-claims-fetched-as-a-resource "Direct link to UserInfo: current claims, fetched as a resource")

The UserInfo endpoint returns claims about the authenticated user when called with an access token. Standard claims include `name`, `given_name`, `family_name`, `email`, `email_verified`, `picture`, `locale`, `updated_at`, and groups or roles where the OP releases them (scope values `profile` — name, picture, locale, and similar display claims — and `email` — `email` and `email_verified` — gate the standard sets; custom claims are OP-defined).

Rules that prevent the usual errors:

* **UserInfo `sub` must match the ID token’s `sub`** for the same sign-in; a mismatch means the responses do not describe the same authentication — reject, do not merge.
* **ID token claims are a snapshot** frozen at issuance. UserInfo reflects the OP’s current attributes. Authorization decisions that need fresh group or role data should not silently reuse hours-old token claims; fetch, introspect, or keep access-token lifetimes short (the revocation tradeoffs are in [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#introspection-and-revocation-buying-immediacy-with-a-round-trip)).
* **Absence is not an error.** OPs may withhold requested claims for privacy or policy. Missing `profile` data degrades display, never identity: identity comes from the validated ID token’s (`iss`, `sub`).
* **UserInfo is an API call.** It needs the access token’s audience and sender-constraint rules honored like any resource server.

## Authentication context: prompt, max_age, and assurance values[​](#authentication-context-prompt-max_age-and-assurance-values "Direct link to Authentication context: prompt, max_age, and assurance values")

OIDC requests can express *how* authentication must happen, not just *that* it happens:

* `prompt=login` forces re-authentication even with an existing OP session; `prompt=consent` forces a consent screen; `prompt=select_account` forces account choice; `prompt=none` errors if interaction would be required (used for silent token renewal, with the browser-custody caveats of [direct SPA authorization](/docs/authentication/flow-patterns.md)).
* `max_age` bounds how long ago the user may have authenticated; the OP must then include `auth_time` and re-authenticate if the session is older.
* `acr_values` lists acceptable Authentication Context Class References in preference order. Values are OP- or ecosystem-defined URIs (for example, a phishing-resistant or multi-factor class). The RP must *check the returned `acr`* — requesting a value the OP ignores is not enforcement.
* The `claims` request parameter can mark `acr` or `auth_time` as essential claims with acceptable `values`, which — unlike a bare `acr_values` hint — makes non-satisfaction an error rather than a preference.

When an API decides mid-session that the original authentication is too weak or too old for an operation, that is **step-up**: the resource server challenges with `insufficient_user_authentication` plus required `acr_values`/`max_age` (RFC 9470), and the client re-runs authorization requesting that context. See [delegated and decoupled flows](/docs/identity-protocols/delegated-flows.md#step-up-when-the-first-authentication-is-not-enough).

## Discovery and keys: the OP’s public contract[​](#discovery-and-keys-the-ops-public-contract "Direct link to Discovery and keys: the OP’s public contract")

OIDC Discovery (`.well-known/openid-configuration`) extends Authorization Server Metadata with UserInfo and session endpoints, supported claims, subject types, signing algorithms, and logout endpoints. RPs should treat discovery as the OP’s contract and handle rotation gracefully: cache with a TTL, refetch on unknown `kid`, and never pin a single key. Dynamic registration (RFC 7591) can provision the RP automatically in open ecosystems — with the same unauthenticated-registration caution as in [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#discovery-advertise-before-you-require).

A special case is the **self-issued ID token**: the “OP” is the user’s own credential, identified by `https://self-issued.me`, with its public key carried in a `sub_jwk` claim instead of a JWKS document. It removes the intermediary for pseudonymous sign-in — and removes the OP’s account recovery, assurance, and revocation along with it. It belongs to the verifiable-credentials family in practice; see [verifiable credentials](/docs/identity-protocols/verifiable-credentials.md).

## Sessions and logout: four specifications, one hard truth[​](#sessions-and-logout-four-specifications-one-hard-truth "Direct link to Sessions and logout: four specifications, one hard truth")

Ending an OP session, an RP session, and a grant are separate operations (the layer model is canonical in [authentication flow patterns](/docs/authentication/flow-patterns.md#logout-is-more-than-clearing-browser-state)). OIDC defines how the OP side propagates:

| Mechanism                | Direction | Channel                                                                                                     | Reliability note                                                                                                             |
| ------------------------ | --------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| **RP-Initiated Logout**  | RP → OP   | Browser redirect to `end_session_endpoint` with `id_token_hint`                                             | Starts OP logout; post-logout redirects must be pre-registered exactly                                                       |
| **Session Management**   | OP → RP   | Hidden iframe polling `check_session_iframe`; the RP ends its local session when the check reports a change | Browser-mediated; breaks silently under third-party-cookie blocking                                                          |
| **Front-Channel Logout** | OP → RP   | OP logout page loads each RP’s logout URI in an iframe                                                      | Same browser fragility; best-effort                                                                                          |
| **Back-Channel Logout**  | OP → RP   | Server-to-server POST of a signed logout token                                                              | Most reliable, but the RP endpoint must be reachable from the OP (not behind NAT (network address translation) or firewalls) |

Taxonomy: Session Management and Front-Channel Logout are the front-channel (browser-mediated, OP→RP) mechanisms; RP-Initiated Logout is browser-redirect initiation (the user agent travels to the OP, so initiation itself is reliable, but any subsequent OP→RP propagation still depends on the mechanisms above). Design consequence: treat front-channel propagation as courtesy notification, and back-channel logout (plus short token lifetimes and, where needed, introspection) as the enforcement path. Receiving a back-channel logout token revokes RP sessions; it cannot retract stateless tokens already issued, which expire or are checked as described in [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#introspection-and-revocation-buying-immediacy-with-a-round-trip).

## Federating providers: OpenID Federation[​](#federating-providers-openid-federation "Direct link to Federating providers: OpenID Federation")

Bilateral registration does not scale to “any RP with any OP.” OpenID Federation 1.0 (OpenID Foundation Final Specification, February 2026) standardizes trust establishment itself: entities publish signed entity statements (self-assertions called entity configurations, and superior-issued subordinate statements), chains of statements validate back to a trust anchor, and federation metadata policy constrains what a leaf may claim (for example, which redirect URIs or claim sets are acceptable). An RP that trusts the anchor can accept an OP it has never dealt with directly, applying policy rather than manual registration.

This is the OIDC counterpart to SAML metadata aggregates — same problem, signed-JWT instead of signed-XML machinery. Adoption is ecosystem-led; where a deployment has no federation operator, bilateral discovery ([hardening OAuth](/docs/identity-protocols/oauth-hardening.md#discovery-advertise-before-you-require)) remains the mechanism. Do not hand-roll trust-chain resolution: chain validation, loop handling, and policy application are exactly where implementations go wrong.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Decoding instead of validating** — Base64url payloads are trivially forgeable; signature, issuer, audience, times, and nonce are the authentication. Encoding is not a security operation ([cryptography in web systems](/docs/cryptography/overview.md#encoding-is-not-a-security-operation)).
* **Email-keyed accounts** — unverified or reassigned email addresses become other people’s identities.
* **ID token as API credential** — wrong audience by construction; APIs reject ID tokens, browsers/RPs must not present access tokens as login proof.
* **Silent assurance downgrade** — requesting `acr_values`/`max_age` without checking `acr`/`auth_time` in the response, or accepting tokens where the OP ignored the request.
* **Front-channel logout reliance** — assuming browser-mediated logout propagation ends sessions it never reaches.
* **Stale-claims authorization** — making access decisions from identity-token claims long after issuance when group or role membership has changed.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Code flow with PKCE `S256`; no implicit/hybrid response types in new integrations.
* Full ID-token validation on every sign-in (issuer, audience/`azp`, signature/alg from JWKS, times, nonce, assurance when requested, binding hashes when present); permanent key is (`iss`, `sub`).
* UserInfo used for current attributes; `sub` cross-checked; absence tolerated; never the identity source.
* Subject type (public vs pairwise) chosen deliberately per ecosystem privacy and linking needs.
* Assurance enforced by checking returned `acr`/`auth_time`, with step-up when APIs require more.
* Logout designed per layer, with back-channel propagation and token lifetimes doing the enforcement work.
* Discovery/JWKS caching tolerates rotation; issuer identity always from an authoritative source.

## Next[​](#next "Direct link to Next")

* Continue to [SAML 2.0](/docs/identity-protocols/saml-2.md) for the incumbent enterprise federation protocol and how its concepts map — and fail to map — to this one.
* For decoupled authentication where no browser redirect exists, see [delegated and decoupled flows](/docs/identity-protocols/delegated-flows.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OpenID Connect Core 1.0 incorporating errata set 2](https://openid.net/specs/openid-connect-core-1_0.html)
* [OpenID Connect Discovery 1.0](https://openid.net/specs/openid-connect-discovery-1_0.html)
* [Session Management 1.0](https://openid.net/specs/openid-connect-session-1_0.html) · [Front-Channel Logout 1.0](https://openid.net/specs/openid-connect-frontchannel-1_0.html) · [Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html) · [RP-Initiated Logout 1.0](https://openid.net/specs/openid-connect-rpinitiated-1_0.html)
* [CIBA Core 1.0](https://openid.net/specs/openid-client-initiated-backchannel-authentication-core-1_0-final.html)
* [OpenID Federation 1.0 (Final, February 2026)](https://openid.net/specs/openid-federation-1_0-final.html)
* [Step-Up Authentication Challenge Protocol — RFC 9470](https://datatracker.ietf.org/doc/html/rfc9470)
