# Hardening OAuth 2.0 deployments

The OAuth 2.0 core ([the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md)) intentionally leaves security-critical choices open: how clients find endpoints, how requests are protected in transit through the browser, how clients authenticate, and whether tokens can be replayed by anyone who obtains them. Production hardening consists of closing those choices deliberately. This guide collects the extensions and profile that do so — each one removes a named attack from the OAuth 2.0 Security Best Current Practice (RFC 9700).

*Audience: engineers operating or integrating authorization servers (ASs), clients, and resource servers (RSs). Assumes: grant types, client types, and the PKCE (Proof Key for Code Exchange) flow from [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/oauth-hardening).

## Discovery: advertise before you require[​](#discovery-advertise-before-you-require "Direct link to Discovery: advertise before you require")

Hard-coding endpoints, grant support, and key locations guarantees integration drift. Three metadata documents now cover the three roles:

* **Authorization Server Metadata (RFC 8414)** — the AS publishes its issuer identifier, authorization/token endpoints, supported grants, response types, scopes, signing algorithms, and JSON Web Key Set (JWKS) location (`jwks_uri`) at `/.well-known/oauth-authorization-server`.
* **OpenID Connect Discovery** — the same document shape for OpenID Providers (OPs), at `/.well-known/openid-configuration`, adding identity-specific fields: the UserInfo endpoint, supported claims, subject types, ID-token signing algorithms, and session/logout endpoints. An OP is an authorization server that also issues ID tokens, so the two documents are usually one configuration served at both well-known paths. In either document, `issuer` must exactly match the issuer identifier used to fetch it.
* **Protected Resource Metadata (RFC 9728, April 2025)** — an RS publishes its resource identifier, the authorization servers whose tokens it accepts (`authorization_servers`), supported scopes, and token presentation methods at `/.well-known/oauth-protected-resource`. A `401` response can point to it with the `resource_metadata` challenge parameter, so a client that knows only an API URL can discover where to obtain a token for it. This closes the loop that RFC 8414 left open: previously the resource’s trusted issuers were out-of-band knowledge.

Discovery is a lookup mechanism, not a trust decision. The issuer identifier must be obtained from an authoritative source (your own configuration, a federation document) over TLS (Transport Layer Security), and only then fetched. A client that accepts an issuer URL from an untrusted message — a redirect, an email, a `resource_metadata` pointer from an impostor API — has let an attacker choose its trust anchor. Validate that the discovered `issuer` string equals the expected identifier exactly, fetch JWKS over TLS, and cache with bounded lifetimes, refetching on unknown key identifiers (`kid`).

Client registration follows the same pattern. Static registration is normal for first-party confidential clients. Dynamic Client Registration (RFC 7591) lets a client register itself programmatically — essential for open ecosystems where clients cannot be pre-registered, and dangerous where registration is unauthenticated, because anyone can mint a client. Work in the OAuth Working Group on Client ID Metadata Documents (a client publishing its metadata at an HTTPS URL and identifying by that URL) aims to give dynamically encountered clients an verifiable identity without a registration round-trip; treat it as an emerging mechanism and check its status before designing around it.

## Protect the front channel: exact redirects and the `iss` parameter[​](#protect-the-front-channel-exact-redirects-and-the-iss-parameter "Direct link to protect-the-front-channel-exact-redirects-and-the-iss-parameter")

Two front-channel (browser-carried) attacks persist in otherwise-correct deployments:

* **Redirect abuse.** Redirect URIs must be matched by exact string comparison against pre-registered values — no prefix, pattern, or wildcard matching, and no user-supplied redirect targets. Subdomain or path-pattern matching has repeatedly turned into open redirectors that leak codes to attacker pages.
* **Authorization server mix-up.** A client trusting multiple ASs can be tricked into sending a code (and PKCE verifier) to the wrong AS, or accepting tokens from an attacker’s AS that poses as the legitimate one. RFC 9207 adds an `iss` parameter to the authorization response naming the AS that issued the code; the client checks it against the expected issuer before proceeding. The OAuth 2.1 draft requires ASs to send it. Clients configured for a single AS still benefit, because the check turns silent misconfiguration into an explicit failure.

`state`, `nonce`, and PKCE remain necessary alongside these: `state` binds the response to the browser transaction, `nonce` binds an ID token to the request, and PKCE binds the exchange to the requester. Their canonical meanings live in [browser ↔ backend authentication](/docs/authentication/browser-backend.md#start-with-oidc-not-a-password-form).

## Pushed authorization requests: move parameters off the browser[​](#pushed-authorization-requests-move-parameters-off-the-browser "Direct link to Pushed authorization requests: move parameters off the browser")

Pushed Authorization Requests (PAR, RFC 9126) let the client send the full authorization request directly to the AS’s pushed-authorization-request endpoint — authenticated, over TLS, off the browser — and receive a short-lived `request_uri` reference. The browser then carries only `client_id` and `request_uri`.

That small change removes several exposures at once: request parameters (including rich authorization details and claims requests) no longer leak into browser history, logs, and referrers; the AS can authenticate the client *before* the user sees any consent screen, so a spoofed client cannot borrow another client’s identity in the browser; and request integrity is established without signing every parameter, because the AS stores the pushed parameters server-side bound to the `request_uri` reference and authenticated the client at push time. PAR is the front-channel hygiene baseline in high-security profiles (see [Financial-grade API (FAPI) 2.0](#fapi-20-the-high-security-profile)).

Where PAR is unavailable, JWT (JSON Web Token)-Secured Authorization Requests (JAR, RFC 9101) sign the request parameters as a JSON Web Signature (JWS) request object; a client can also *require* signed requests by setting `require_signed_request_object`. JAR protects integrity and origin of parameters that still transit the browser. PAR and JAR compose: PAR endpoints accept a signed request object as their payload.

## Rich authorization requests: when scopes are too coarse[​](#rich-authorization-requests-when-scopes-are-too-coarse "Direct link to Rich authorization requests: when scopes are too coarse")

Scopes cannot express “read account ending 4412, initiate a payment of €200 to this creditor, for this one transaction.” Rich Authorization Requests (RAR, RFC 9396) add an `authorization_details` parameter: structured JSON objects with a `type`, plus type-defined fields such as `actions`, `locations`, `identifiers`, or `datatypes` (the payment-initiation shape is the canonical example).

Design rules that keep RAR honest:

* **The AS remains the authority.** `authorization_details` is a *request*; the AS grants, reduces, or rejects it against policy and consent, and the issued token is bound to the granted details. A client cannot expand its authority by sending richer JSON.
* **Consent must render the details.** Showing a user opaque JSON is not informed consent. If the AS cannot present the requested transaction in human terms, it should reduce or reject the request.
* **Types are ecosystem-defined.** The RFC defines the container, not a universal vocabulary of authorization types. Interoperability requires a shared type registry per ecosystem, exactly as scopes require shared meaning.
* **RAR combines with PAR.** Structured details are precisely the parameters that should not travel through the browser in a redirect URL.

RAR is also usable outside the authorization endpoint — device authorization and backchannel authentication requests accept `authorization_details` — which matters for the decoupled flows in [delegated and decoupled flows](/docs/identity-protocols/delegated-flows.md).

## Bind tokens to their resource[​](#bind-tokens-to-their-resource "Direct link to Bind tokens to their resource")

A token accepted by every API that shares an AS is a token that will eventually be replayed at the wrong API. Resource Indicators (RFC 8707) let the client say, in authorization and token requests, which protected resource the token is *for* (the `resource` parameter: an absolute URI naming the RS). The AS then mints tokens whose audience (`aud`) is that resource, and RSs reject tokens that do not name them.

Failure mode this closes: **token passthrough**, where a front-end or intermediary forwards the token it received to a different downstream API, converting “authorized for A” into “accepted at B.” The defense is boring and complete: request the resource explicitly, and validate `aud` (and `iss`) at every RS. Token-validation policy in depth is canonical in [application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy).

## Authenticate clients with keys, not shared secrets alone[​](#authenticate-clients-with-keys-not-shared-secrets-alone "Direct link to Authenticate clients with keys, not shared secrets alone")

Confidential clients must authenticate at the token endpoint (and at the PAR endpoint, where PAR inherits token-endpoint authentication rules). The methods, from weakest to strongest assurance:

| Method                                       | Mechanism                                                                                                            | Notes                                                                                                                                                                                                           |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client_secret_basic` / `client_secret_post` | Shared secret in the HTTP `Authorization` header or request body                                                     | Universal and simple; the secret is a symmetric credential both sides hold, so AS compromise exposes client secrets, and post-body transmission leaks into more logs. Prefer `basic` when a secret must be used |
| `private_key_jwt`                            | Client signs a JWT (JSON Web Token) assertion with its private key; AS verifies against the client’s registered JWKS | No shared secret to leak from the AS; adds key management and clock-skew handling. Audience must be the AS issuer identifier                                                                                    |
| Mutual TLS (mTLS) authentication (RFC 8705)  | TLS (Transport Layer Security) client certificate on the connection                                                  | Strongest channel binding; requires PKI (public key infrastructure) operations for client certificates                                                                                                          |

Two rules apply to all of them. First, **advertise supported methods, but honor exactly one configured method per client** (an AS may support several methods across different clients): discovery metadata lists the supported set, and accepting a downgrade for a given client (for example, falling back to an unauthenticated request when assertion validation fails) silently strips the protection. Second, **a public client has no method** — `token_endpoint_auth_method=none` is an explicit statement that the client cannot authenticate, and the AS must compensate with PKCE enforcement and refresh-token rotation rather than pretending a `client_id` authenticates anything.

## Sender-constrain access tokens[​](#sender-constrain-access-tokens "Direct link to Sender-constrain access tokens")

A bearer access token is valid for whoever presents it. Sender constraint binds the token to a key the legitimate client holds, so a stolen token is useless without the key:

* **mTLS sender constraint (RFC 8705)** — the AS binds the token to the client certificate presented during the TLS handshake (the `cnf.x5t#S256` confirmation value); the RS validates that the same certificate is presented on the API connection. Client authentication with a certificate and token binding to it are separate steps: the AS binds issued tokens only when configured to do so.
* **Demonstrating Proof of Possession (DPoP, RFC 9449)** — the client signs a fresh, request-specific proof with its private key on every call and presents it in the `DPoP` header alongside an `Authorization: DPoP <token>` value; the token carries the key thumbprint (`cnf.jkt`) the RS checks the proof against. DPoP works from browser-held keys where a client certificate is impractical — the operational lifecycle (key continuity, server-provided nonces, replay caches) is developed in [authentication flow patterns](/docs/authentication/flow-patterns.md#bearer-or-dpop-for-the-local-access-token).

Hardening rules that matter more than the choice between them:

* **Never accept a sender-constrained token through the plain Bearer scheme.** A deployment that accepts both `Bearer` and `DPoP` presentations of the same token has no sender constraint; the attacker simply omits the proof.
* **The RS must verify the binding itself** (certificate thumbprint or `cnf` thumbprint), not trust an intermediary’s claim that it did — unless the intermediary is inside the same trust boundary and that is an explicit design decision.
* **Sender constraint limits replay, not theft-at-the-client.** Malware running as the client can still ask the key to sign. It raises the cost from “copy a string” to “operate the victim’s key,” which is the correct goal.

## Introspection and revocation: buying immediacy with a round-trip[​](#introspection-and-revocation-buying-immediacy-with-a-round-trip "Direct link to Introspection and revocation: buying immediacy with a round-trip")

Stateless JWT validation is fast and indestructible: a token is valid until expiry regardless of what happens afterward. Two AS endpoints trade a network call for currency:

* **Token introspection (RFC 7662)** — an authenticated RS (or client the AS authorizes for introspection) asks the AS whether a token is currently active, receiving standard claims including scope, audience, expiry, and sender-constraint confirmation. Introspection is the RS-side answer to “revoked five seconds ago” and to opaque tokens, which have no self-describing content at all.
* **Revocation (RFC 7009)** — a client or AS invalidates a refresh token (and, where supported, associated access tokens) at logout or compromise.

Choose per API by consequence: short-lived JWTs with local validation for ordinary APIs; introspection (with its own authentication, caching discipline measured in seconds, and fail-closed behavior on AS outage) where immediate revocation or opaque-token semantics are required; sender constraint where token theft is the dominant risk. “Logout revokes everything instantly” is only true under introspection (sender constraint limits replay of a stolen token, but a valid token held by its legitimate client still works until expiry; neither reaches tokens outside their scope) — see the logout layers in [authentication flow patterns](/docs/authentication/flow-patterns.md#logout-is-more-than-clearing-browser-state).

## FAPI 2.0: the high-security profile[​](#fapi-20-the-high-security-profile "Direct link to FAPI 2.0: the high-security profile")

The Financial-grade API (FAPI) 2.0 Security Profile (OpenID Foundation Final Specification, February 2025) is the hardening baseline this guide assembles, proven against a formal attacker model. It is “financial” by origin and general-purpose by design — suitable for any high-value API. Its non-negotiable core:

* **Confidential clients only**, authenticated by mTLS or `private_key_jwt`; public clients are out of scope because they cannot be secured to the same degree.
* **Sender-constrained access tokens only** — mTLS or DPoP; bearer tokens are not issued.
* **Authorization code flow only** at the authorization endpoint (`response_type=code`), with **PAR required** (unauthenticated or non-PAR authorization requests are rejected), PKCE with `S256`, exact redirect handling, and the `iss` response parameter checked.
* **Short authorization-code lifetimes** (at most 60 seconds), single-use enforcement with token invalidation on reuse, and no resource-owner password grant.
* **Algorithm discipline** for JWTs: `PS256`, `ES256`, or `EdDSA` with Ed25519; `none` is never accepted; RSA keys at least 2048 bits.
* **TLS 1.2 or later everywhere**, with server-certificate validation per RFC 9525 (Service Identity Verification).

FAPI 2.0’s value as a reference is that it removes discretion: where this guide presents choices (PAR *or* JAR, mTLS *or* DPoP, introspect *or* expire), the profile picks a combination that has been analyzed as a whole. Adopt it wholesale for high-value APIs, or adopt its individual requirements knowingly — partial adoption buys those protections individually without making the deployment FAPI 2.0 conformant; the dangerous outcome is an unexamined mix whose combination no one has reasoned about.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Endpoints, grants, and keys discovered from metadata fetched from an authoritative issuer identifier — never from untrusted pointers; `issuer` string equality enforced.
* Front channel minimized: PAR (or signed requests) for anything sensitive; exact redirect URIs; `iss` checked; `state`/`nonce`/PKCE enforced per transaction.
* Tokens requested for a named resource and validated for audience at every RS; no token passthrough between services.
* Clients authenticated with keys (`private_key_jwt` or mTLS) wherever the client can hold a key; no downgrade path to weaker methods.
* Access tokens sender-constrained where theft consequence justifies it — and then never accepted as plain Bearer.
* Revocation semantics chosen explicitly: lifetimes, introspection, or both, with failure behavior defined for the day the AS is unreachable.
* High-value APIs measured against the FAPI 2.0 profile requirement by requirement.

## Next[​](#next "Direct link to Next")

* Continue to [OpenID Connect](/docs/identity-protocols/openid-connect.md) for the identity layer that consumes these grants.
* For flows where the interaction leaves the browser entirely, see [delegated and decoupled flows](/docs/identity-protocols/delegated-flows.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OAuth 2.0 Security Best Current Practice — RFC 9700](https://datatracker.ietf.org/doc/html/rfc9700)
* [Authorization Server Metadata — RFC 8414](https://datatracker.ietf.org/doc/html/rfc8414) · [Protected Resource Metadata — RFC 9728](https://datatracker.ietf.org/doc/html/rfc9728)
* [PAR — RFC 9126](https://datatracker.ietf.org/doc/html/rfc9126) · [JAR — RFC 9101](https://datatracker.ietf.org/doc/html/rfc9101) · [RAR — RFC 9396](https://datatracker.ietf.org/doc/html/rfc9396)
* [Resource Indicators — RFC 8707](https://datatracker.ietf.org/doc/html/rfc8707) · [Issuer Identification — RFC 9207](https://datatracker.ietf.org/doc/html/rfc9207)
* [mTLS client authentication and certificate-bound tokens — RFC 8705](https://datatracker.ietf.org/doc/html/rfc8705) · [DPoP — RFC 9449](https://datatracker.ietf.org/doc/html/rfc9449)
* [Introspection — RFC 7662](https://datatracker.ietf.org/doc/html/rfc7662) · [Revocation — RFC 7009](https://datatracker.ietf.org/doc/html/rfc7009)
* [FAPI 2.0 Security Profile (Final, February 2025)](https://openid.net/specs/fapi-security-profile-2_0-final.html)
