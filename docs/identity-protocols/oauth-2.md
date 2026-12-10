# The OAuth 2.0 authorization framework

OAuth 2.0 (Open Authorization 2.0) is a delegation framework: it lets software obtain limited access to an application programming interface (API) on behalf of a resource owner, or on its own behalf, without receiving the owner’s credentials. It standardizes the roles, endpoints, and token messages for that delegation. It does not, by itself, authenticate a user to the client application — that identity layer is [OpenID Connect](/docs/identity-protocols/openid-connect.md).

*Audience: developers integrating APIs that use OAuth 2.0, or deciding which grant and client type a design needs. Assumes: bearer tokens and HTTPS from [browser ↔ backend authentication](/docs/authentication/browser-backend.md); token cryptography is covered in [cryptography in web systems](/docs/cryptography/overview.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/oauth-2).

## Roles and endpoints[​](#roles-and-endpoints "Direct link to Roles and endpoints")

OAuth 2.0 names four roles. Keeping them distinct matters because each protocol message is addressed to exactly one of them:

| Role                          | Responsibility                                                                                                                               |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Resource owner**            | The user (or workload) whose data or authority is being delegated. Approves access, usually by consenting at the authorization server.       |
| **Client**                    | Software requesting access — a web app, native app, backend service, or device. Receives tokens and calls APIs.                              |
| **Authorization server (AS)** | Authenticates the resource owner as needed, runs consent and policy, and issues tokens. Hosts the authorization endpoint and token endpoint. |
| **Resource server (RS)**      | The API holding protected resources. Validates access tokens and enforces authorization per request.                                         |

Security depends on the boundaries between these roles, which is why browser custody differs so much by architecture: a confidential backend client can hold a secret and receive tokens server-to-server, while a public browser client holds only short-lived tokens. Sender constraint means binding a token to a key the legitimate client holds, so a stolen token cannot be replayed without that key. That custody decision is developed in [authentication flow patterns](/docs/authentication/flow-patterns.md) and assumed here.

Two endpoint families recur everywhere:

* **Authorization endpoint** — reached through the user agent (browser redirect or system-browser hand-off). Authenticates the owner, collects consent, and returns an authorization code or error. Anything sent here transits the browser and must be treated as observable.
* **Token endpoint** — reached directly by the client, never through the browser. Exchanges codes and refresh tokens for access tokens, authenticates confidential clients, and is where secrets legitimately live.

## The authorization code grant with PKCE[​](#the-authorization-code-grant-with-pkce "Direct link to The authorization code grant with PKCE")

The authorization code grant is the default flow for user-delegated access, including browser applications. Its shape:

The code travels through the browser redirect; in a backend-mediated design the code exchange and provider tokens stay off the browser channel.

1. The client creates a PKCE (Proof Key for Code Exchange) verifier and sends only its hash (`code_challenge`, using method `S256`) in the authorization request, together with `client_id`, exact pre-registered `redirect_uri` values, `scope`, and `state`.
2. The AS authenticates the resource owner and obtains consent.
3. The AS redirects to the registered redirect URI with a short-lived, single-use authorization code and the echoed `state`.
4. The client calls the token endpoint directly, presenting the code and the PKCE verifier. A confidential client also authenticates itself.
5. The AS validates the verifier against the challenge, then issues an access token — and, where granted, a refresh token and (in OpenID Connect) an ID token.

PKCE binds the token exchange to the party that started the request: an intercepted code is useless without the verifier, which never travels through the browser. This is why PKCE is meaningful even for confidential web clients — it also defeats authorization-code injection, where an attacker’s code is swapped into a victim client’s callback. The browser-backend meanings of `state`, `nonce`, and PKCE values are canonical in [browser ↔ backend authentication](/docs/authentication/browser-backend.md#start-with-oidc-not-a-password-form); this guide is the protocol-level home for the grant itself.

## Grants: choose by who is present[​](#grants-choose-by-who-is-present "Direct link to Grants: choose by who is present")

A grant type describes how the client proves it may receive a token. Choosing one is a security decision, not a convenience flag:

| Grant                                   | When a user is present                | Client authentication                                          | Status for new designs                                                                                                          |
| --------------------------------------- | ------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **Authorization code (+ PKCE)**         | Yes, at the AS                        | Confidential clients authenticate; public clients rely on PKCE | Default for user-delegated access                                                                                               |
| **Client credentials**                  | No — the client acts for itself       | Required; the token names the client/workload                  | Correct for service-to-service calls with no user                                                                               |
| **Refresh token**                       | No interaction; renews a prior grant  | Bound to the original grant and client                         | Use rotation/replay detection for public clients (see below)                                                                    |
| **Device authorization**                | Yes, on a second device               | Varies; the device polls the token endpoint                    | For input-constrained devices — see [delegated flows](/docs/identity-protocols/delegated-flows.md)                              |
| **Token exchange**                      | The subject token carries the context | The requesting client authenticates                            | For cross-service delegation — see [delegated flows](/docs/identity-protocols/delegated-flows.md)                               |
| **Implicit**                            | Yes                                   | None possible                                                  | **Deprecated.** Issued access tokens in the browser-visible authorization response; do not use                                  |
| **Resource owner password credentials** | Password is given to the client       | Weakens the AS boundary                                        | **Deprecated.** The client receives the user’s password; do not use                                                             |
| **Signed-assertion grants**             | Assertion carries the context         | The client presents a signed assertion                         | For federation bridges — see [delegated flows](/docs/identity-protocols/delegated-flows.md#assertion-grants-as-exchange-inputs) |

The two deprecated grants deserve explicit burial because legacy integrations still surface them:

* The **implicit grant** returned access tokens directly in the authorization response (visible in browser history, logs, and referrers, and impossible to sender-constrain). The OAuth 2.0 Security Best Current Practice (RFC 9700) deprecates it; authorization code with PKCE replaces it for every client type, public clients included.
* The **resource owner password credentials grant** required the client to collect the user’s password and submit it to the token endpoint. That collapses the trust boundary the authorization server exists to provide — the password should only ever be presented to the AS (or IdP) itself. First-party status does not repair this.

Extension grants are registered by URI (`grant_type` values such as `urn:ietf:params:oauth:grant-type:device_code`); an AS that does not advertise a grant does not support it. Discovery of support is covered in [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#discovery-advertise-before-you-require).

## Scopes: coarse vocabulary, not a permission model[​](#scopes-coarse-vocabulary-not-a-permission-model "Direct link to Scopes: coarse vocabulary, not a permission model")

`scope` is a space-delimited list of strings the client requests and the AS grants. Scopes have three properties that are routinely misread:

* **They are AS- and ecosystem-defined.** `documents:read` means whatever the AS and RS agreed it means; there is no universal registry of scope semantics. The same string at two authorization servers can mean different things.
* **They are requested, then granted.** The token carries the granted subset. Clients must read the token response rather than assuming the request was honored verbatim.
* **They are coarse.** A scope says “this API class,” not “this object.” `documents:read` never answers whether *this* user may read *this* document in *this* tenant. Object-level authorization remains the RS’s job with authoritative data, as [authentication flow patterns](/docs/authentication/flow-patterns.md#authorization-belongs-after-authentication) argues.

When scope strings cannot express the request — specific accounts, amounts, or transaction parameters — Rich Authorization Requests carry structured `authorization_details` instead. See [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#rich-authorization-requests-when-scopes-are-too-coarse).

## Clients: confidential is a capability, not a label[​](#clients-confidential-is-a-capability-not-a-label "Direct link to Clients: confidential is a capability, not a label")

A **confidential client** can keep a secret: it runs where the operator controls the code and the credential store (a backend service). A **public client** cannot: its code and storage are effectively public (browser JavaScript, a shipped native app). This single distinction drives most OAuth security outcomes:

* Confidential clients authenticate to the token endpoint (shared secret, private-key JWT (JSON Web Token) assertion, or mutual TLS (Transport Layer Security)) and can receive non-rotating refresh tokens, because the AS can tell *which* client is calling.
* Public clients identify with a `client_id` only. That identifier is not a credential. Their protection comes from PKCE, exact redirect URI matching, short token lifetimes, and — for refresh tokens — sender constraint or one-time-use rotation with replay detection, per RFC 9700.

Treating a public client as confidential (embedding a “secret” in shipped code or browser bundles) provides no authentication and creates a false sense of assurance; [direct single-page application (SPA) authorization](/docs/authentication/flow-patterns.md) works through the consequences. Conversely, forcing a backend service through a public-client posture discards protections it could have had.

## Tokens: access, refresh, and codes are different credentials[​](#tokens-access-refresh-and-codes-are-different-credentials "Direct link to Tokens: access, refresh, and codes are different credentials")

| Artifact               | Presented by    | Presented to    | Purpose                                                                                                                                            |
| ---------------------- | --------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Authorization code** | Client          | Token endpoint  | One-time, short-lived handle proving the AS already ran consent; exchanged with PKCE verifier                                                      |
| **Access token**       | Client          | Resource server | Authorizes API calls. Usually short-lived. Opaque or JWT-formed; either way the RS validates issuer, audience, expiry, and scope                   |
| **Refresh token**      | Client          | Token endpoint  | Long-lived authority to obtain new access tokens under the original grant. The most sensitive client credential — protect accordingly              |
| **ID token**           | AS (via client) | Client only     | OpenID Connect authentication statement for the client. Never an API credential — see [OpenID Connect](/docs/identity-protocols/openid-connect.md) |

Three token rules prevent the common failures:

* **Audience is mandatory thinking.** An access token minted for API A must be rejected by API B even if both trust the same AS. Request tokens for a specific resource (Resource Indicators, RFC 8707) and validate `aud` at the RS; see [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#bind-tokens-to-their-resource).
* **Refresh tokens are credentials, not configuration.** For public clients they must rotate on each use (with replay detection) or be sender-constrained; a leaked reusable refresh token is a durable account takeover. Browser-issued refresh tokens additionally have lifetime constraints in current best practice.
* **Codes are single-use and short-lived.** Reuse of a code must invalidate tokens issued from it — that behavior is the tripwire that detects interception.

Token signing and validation policy (pinning issuer, audience, algorithm, and keys rather than trusting token-controlled policy) is canonical in [application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy).

## OAuth 2.1: consolidation in progress, not a new protocol[​](#oauth-21-consolidation-in-progress-not-a-new-protocol "Direct link to OAuth 2.1: consolidation in progress, not a new protocol")

Be precise about status, because “OAuth 2.1” is used loosely in tooling and marketing. As of December 2026, **OAuth 2.1 is an active Internet Engineering Task Force (IETF) Internet-Draft** (`draft-ietf-oauth-v2-1`, revision 17, October 2026), intended to become a Standards Track RFC obsoleting RFC 6749 and RFC 6750. It is not yet an RFC, and RFC 6749 remains the published framework to cite for production OAuth 2.0 deployments.

The draft defines **no new behavior**. It consolidates OAuth 2.0 with the extensions and restrictions that current best practice already requires:

* PKCE with `S256` is mandatory for the authorization code grant (the `plain` method, which sends the verifier itself in the request and so protects nothing, is removed); the narrow exception permits a confidential client to omit PKCE only where the AS has reasonable assurance the client correctly implements the OpenID Connect `nonce` check (the OP echoes the request’s nonce value inside the ID token, binding it to this request) — and even then PKCE remains recommended.
* Implicit grant and resource owner password credentials grant are omitted.
* Redirect URIs are compared by exact string matching.
* Bearer tokens must not be sent in URI query strings.
* Refresh tokens for public clients must be sender-constrained or one-time-use (rotating).
* The `iss` authorization-response parameter (RFC 9207) is required from ASs, addressing mix-up attacks between authorization servers.

The practical reading is: **implement OAuth 2.0 as if OAuth 2.1 were already the floor** — authorization code + PKCE `S256`, exact redirect URIs, header-only token presentation, rotating public-client refresh tokens — and interoperate with both eras. An authorization server may apply OAuth 2.1 rules per client during migration, because the draft defines no version signal in the protocol. When the draft becomes an RFC, the citation changes; the design guidance here does not.

## Errors are part of the protocol surface[​](#errors-are-part-of-the-protocol-surface "Direct link to Errors are part of the protocol surface")

Authorization endpoints return errors through the redirect (`error`, `error_description`, `state`); token endpoints return JSON errors (`invalid_grant`, `invalid_client`, `insufficient_scope`, …). Two design obligations follow:

* **Never redirect errors to unvalidated URIs.** Error redirects go only to pre-registered redirect URIs, or the AS must not redirect at all — otherwise the error path becomes an open redirector.
* **Distinguish terminal from transient.** `invalid_grant` on a refresh attempt usually means the grant is gone (revoked, expired, reused) and the user must re-authenticate; a network timeout proves nothing. Clients that treat every failure as “log the user out” destroy sessions spuriously, and clients that retry terminal errors forever mask attacks. The same terminal/transient discipline appears in [browser ↔ backend authentication](/docs/authentication/browser-backend.md#security-invariants-for-either-design).

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Authorization code flow with PKCE `S256` for every user-delegated integration; no implicit, no password grant, no exceptions by nostalgia.
* Exact-match redirect URIs, one per client purpose, never patterns or user-supplied values.
* Client type chosen by capability: secrets only where a secret can actually be kept; public-client protections (rotation, sender constraint) where it cannot.
* Access tokens requested for a specific audience/resource and short-lived; refresh tokens treated as top-tier credentials, with rotation and replay detection for public clients.
* Granted scopes/audience read from the response, never assumed from the request.
* Consent shown to the user names the client and the requested access in terms a person can evaluate; a scope string alone rarely does.
* Errors handled as designed protocol signals, with no open-redirector error paths.

## Next[​](#next "Direct link to Next")

* Continue to [hardening OAuth deployments](/docs/identity-protocols/oauth-hardening.md) for discovery, pushed authorization requests, sender-constrained tokens, and the Financial-grade API (FAPI) 2.0 profile.
* For sign-in semantics layered on these grants, continue to [OpenID Connect](/docs/identity-protocols/openid-connect.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OAuth 2.0 Authorization Framework — RFC 6749](https://datatracker.ietf.org/doc/html/rfc6749)
* [OAuth 2.0 Bearer Token Usage — RFC 6750](https://datatracker.ietf.org/doc/html/rfc6750)
* [PKCE — RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636)
* [OAuth 2.0 Security Best Current Practice — RFC 9700](https://datatracker.ietf.org/doc/html/rfc9700)
* [OAuth 2.0 for Browser-Based Applications — RFC 10017](https://datatracker.ietf.org/doc/html/rfc10017)
* [OAuth 2.1 Authorization Framework — draft-ietf-oauth-v2-1](https://datatracker.ietf.org/doc/draft-ietf-oauth-v2-1/)
* [OAuth threat model — RFC 6819](https://datatracker.ietf.org/doc/html/rfc6819)
