# Browser ↔ backend authentication

A browser application does not need to become an identity provider. It needs a safe way to ask **who the user is**, keep that answer for a bounded amount of time, and prove it to an API on later requests.

*Audience: developers designing browser-to-backend sign-in. Assumes: basic HTTP cookies and bearer tokens; OIDC/OAuth messages are defined as they appear below, the protocol mechanics live in [identity and federation protocols](/docs/identity-protocols/overview.md), and [authentication flow patterns](/docs/authentication/flow-patterns.md) goes deeper on custody.*

Test yourself: [take a quiz on this guide](/quiz?guide=authentication/browser-backend).

That usually involves three actors with different jobs:

| Actor                       | Responsibility                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| **Browser**                 | Starts sign-in, shows signed-in state, and holds only the credentials its chosen architecture requires.      |
| **Backend**                 | Owns client secrets, validates protocol messages and credentials, applies authorization, and revokes access. |
| **Identity provider (IdP)** | Authenticates the user and issues standards-based OpenID Connect (OIDC)/OAuth responses.                     |

The important design decision is not simply “JWT or sessions?” It is **where each credential lives and which requests rely on it**.

## Start with OIDC, not a password form[​](#start-with-oidc-not-a-password-form "Direct link to Start with OIDC, not a password form")

With OpenID Connect (OIDC), the application delegates sign-in to an identity provider. For a browser application with a backend, a common flow is:

1. The browser asks the backend to start sign-in.
2. The backend creates an authorization request with `state`, `nonce`, and PKCE, then redirects the browser to the IdP.
3. The IdP authenticates the user and returns an authorization code to a pre-registered backend callback.
4. The backend validates the response and exchanges the code with the IdP.
5. The backend creates the application session and establishes whatever credential the browser will use next.

Three values in step 2 do specific jobs, and the backend must validate all of them on return:

* **`state`** — a random value the backend binds to the browser's sign-in transaction and checks on the callback. It prevents an attacker from injecting a sign-in response started in a different browser session (login CSRF).
* **`nonce`** — a random value sent in the authorization request and echoed inside the ID token. Checking it binds that ID token to this request, so an ID token captured from another flow cannot be replayed here.
* **PKCE** (Proof Key for Code Exchange) — the browser/backend creates a temporary `code_verifier`, sends only its hash as `code_challenge`, and presents the verifier when exchanging the code. An intercepted authorization code is useless without the verifier, which never travels through the browser redirect.

The provider's authorization code is **not** the application's session. The provider's access token, an application access token, and an opaque session identifier also have different purposes and lifetimes.

Keep provider credentials behind the backend

A backend can store upstream refresh tokens and logout-capable ID tokens without exposing them to browser JavaScript. This is often called a backend-for-frontend (BFF) or token-vault design.

## Two common application designs[​](#two-common-application-designs "Direct link to Two common application designs")

### 1. Backend session with an HttpOnly cookie[​](#1-backend-session-with-an-httponly-cookie "Direct link to 1. Backend session with an HttpOnly cookie")

The backend stores the session and gives the browser an opaque session identifier in a cookie. On each API request, the backend resolves that cookie to a server-side session.

```
Browser                         Backend

   |                               |

   |------ request + cookie ------>|

   |                               |-- look up server-side session

   |<----- protected response ------|
```

A suitable session cookie is `HttpOnly`, `Secure`, host-only where possible, and configured with an intentional `SameSite` policy. `HttpOnly` keeps the session identifier out of JavaScript; it does **not** prevent cross-site request forgery (CSRF).

**Choose this when** the browser and backend can be deployed as one site or a carefully configured same-site system, and you want direct server-side revocation of browser access.

**Design for:**

* CSRF defenses such as strict origin checks, CSRF tokens, and safe CORS settings. CORS alone is not CSRF protection.
* Session identifier rotation after sign-in and privilege changes.
* Absolute and idle expiry, server-side revocation, and cookie cleanup.
* Cross-site cookie restrictions if the frontend and API are genuinely cross-site.

### 2. Short-lived application access token[​](#2-short-lived-application-access-token "Direct link to 2. Short-lived application access token")

The backend or authorization server issues a token that the browser sends to the API, normally in the `Authorization` header. The API validates the token instead of resolving a browser session cookie on every request.

```
Browser                         Backend / API

   |                               |

   |-- Authorization: Bearer ... -->|

   |                               |-- validate token + permissions

   |<----- protected response ------|
```

A **Bearer** token can be replayed by whoever obtains it. Keep it short-lived and in memory where practical; persistent browser storage increases the impact and lifetime of an XSS compromise. A **DPoP-bound** token adds proof of possession of a browser-held private key, reducing simple token-replay risk but adding key, nonce, and replay-management complexity.

**Choose this when** APIs serve multiple clients, need stateless credential verification, or already use OAuth-style resource servers.

**Design for:**

* Exact issuer, audience, signature, algorithm, and expiry validation at the API.
* A safe refresh strategy that does not silently retry every failed request forever.
* XSS prevention regardless of where tokens are stored.
* Token revocation limits: a stateless access token may remain valid until it expires even after logout.
* Sender constraint such as DPoP when its operational cost is justified.

## A hybrid: vault provider tokens, issue local credentials[​](#a-hybrid-vault-provider-tokens-issue-local-credentials "Direct link to A hybrid: vault provider tokens, issue local credentials")

A backend can combine these models:

1. Keep the IdP refresh token and other upstream credentials in a server-side vault.
2. Give the browser an opaque handle for refreshing or ending that vault session.
3. Issue a separate, short-lived application access token for API calls.

This separates three lifetimes:

| Credential               | Typical owner                                          | Purpose                                      |
| ------------------------ | ------------------------------------------------------ | -------------------------------------------- |
| Upstream provider tokens | Backend vault                                          | Communicate with the IdP and provider APIs.  |
| Vault session handle     | HttpOnly cookie **or** browser-visible session storage | Refresh or revoke the backend vault session. |
| Application access token | Browser memory                                         | Authorize requests to the application's API. |

Provider tokens stay in the backend vault; the browser holds only the vault handle and a separate short-lived local access token.

The handle can travel in an HttpOnly cookie or in a JSON body. That transport choice is independent of whether the application access token is Bearer or DPoP-bound.

That independence also applies to sender constraint: DPoP-binding the local API token does **not** automatically protect the vault handle or the exchange, refresh, and logout endpoints. If lifecycle routes accept a current body handle by itself, that handle is also a bearer credential—stealing it can permit refresh or revocation, and potentially fresh local-token issuance. Rotation limits reuse of older handles, not theft of the current one. Define separately whether lifecycle operations require a transaction cookie, the original browser's DPoP proof, or another binding.

The [authentication flow patterns](/docs/authentication/flow-patterns.md) compare this hybrid model with a conventional backend session and a direct browser-to-authorization-server flow.

## Choose deliberately[​](#choose-deliberately "Direct link to Choose deliberately")

Use these questions rather than a universal winner:

* **Does the API only serve my own browser?** A backend session/BFF is often the smallest trust boundary.
* **Do other first-party or third-party clients call the API?** A standards-based access-token API may fit better.
* **Must the browser never see provider tokens?** Keep them in a backend vault regardless of the local session transport.
* **Is theft-and-replay of a local access token a primary concern?** Evaluate DPoP, while still defending against XSS and malicious code running in the browser.
* **Do multiple backend instances serve requests?** Use shared session and replay stores; process-local memory is not enough.
* **What must logout revoke?** Define behavior for the local session, upstream IdP session, provider tokens, and already-issued access tokens separately.

For the traffic-side implications of multiple replicas, see [load balancing and traffic distribution](/docs/networking/load-balancing.md). Session affinity can influence which replica receives a request, but it does not replicate session or replay state.

## Define logout as separate operations[​](#define-logout-as-separate-operations "Direct link to Define logout as separate operations")

“Log out” is not one action, and ending the local session does none of the others automatically:

1. **Browser state** — clear in-memory tokens, cached identity, and any JavaScript-visible handles.
2. **Backend session or vault** — delete or revoke the server-side session, rotate or clear its cookie, and end the vault session so no further upstream refresh happens.
3. **Provider grant** — where the provider supports it, revoke the upstream refresh/access grant at the IdP. This is distinct from ending the IdP browser session, which is an optional redirect (RP-initiated logout) that only affects the browser's IdP session.
4. **Already-issued local access tokens** — a stateless token remains acceptable until it expires unless resource servers check a denylist, a session version, or token introspection. Receiving a provider backchannel-logout notification can revoke backend sessions, but it cannot retroactively withdraw a stateless token a client already holds.

The [logout model in authentication flow patterns](/docs/authentication/flow-patterns.md#logout-is-more-than-clearing-browser-state) tabulates these layers and the failure cases to test (in-flight requests, multiple tabs, unavailable providers).

## Security invariants for either design[​](#security-invariants-for-either-design "Direct link to Security invariants for either design")

* Use HTTPS outside loopback development, with HSTS at the deployment edge.
* Validate `state`, `nonce`, PKCE, exact redirect URIs, and issuer/client identity in the OIDC flow.
* Never put client secrets in frontend code. In backend-mediated designs, keep upstream refresh tokens on the backend and out of browser storage; a direct SPA that receives a refresh token needs an explicit rotation, replay-detection, and storage policy.
* Keep credentials and diagnostic details out of query strings, logs, analytics, and error reports.
* Treat CORS as browser read permission, not authentication or a substitute for CSRF protection.
* Authorize every operation on the backend. Authentication answers “who?”; it does not answer “may they do this?”
* Set explicit session and token lifetimes, rotate refreshable handles, and test concurrent refresh behavior.
* Classify transient failures separately from terminal session failures so a network error does not unnecessarily destroy local sign-in state.

## Next: compare the flows[​](#next-compare-the-flows "Direct link to Next: compare the flows")

Continue to [authentication flow patterns](/docs/authentication/flow-patterns.md) for sequence diagrams, credential ownership, browser storage choices, and authorization checkpoints across the common architectures. For the wire protocols underneath these patterns — OAuth grants, ID-token validation, SAML, and beyond — start with [identity delegation and federation in web systems](/docs/identity-protocols/overview.md).
