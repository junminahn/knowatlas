# Authentication flow patterns

The same OIDC sign-in can lead to very different browser ↔ backend architectures. The difference is what happens **after** identity has been established: who owns the provider tokens, what the browser retains, and what the API accepts as proof on each request.

*Audience: developers choosing among browser/backend sign-in architectures. Assumes: the models introduced in [Browser ↔ backend authentication](/docs/authentication/browser-backend.md); sequences here add ownership and storage detail.*

Test yourself: [take a quiz on this guide](/quiz?guide=authentication/flow-patterns).

This guide compares three common patterns. Their HTTP paths are illustrative, not a prescribed API.

| Pattern                                                | What the browser uses on API requests                                               | Where provider tokens live                      |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- | ----------------------------------------------- |
| **Backend session**                                    | Opaque HttpOnly session cookie                                                      | Backend, or discarded after identity extraction |
| **Token-vault BFF**                                    | Short-lived application access token; a separate handle refreshes the vault session | Backend vault                                   |
| **Direct SPA (single-page application) authorization** | Provider-issued access token                                                        | Browser and authorization server                |

A **backend-for-frontend (BFF)** is a backend dedicated to a particular browser experience. It may be the API itself or a gateway in front of several APIs. [API gateways and API policy](/docs/networking/api-gateways.md) compares that client-specific role with general API routing and policy enforcement.

## Pattern 1: Backend session[​](#pattern-1-backend-session "Direct link to Pattern 1: Backend session")

This is the conventional server-managed web session. The backend performs the OIDC flow and creates its own session. The browser receives only an opaque session identifier in an HttpOnly cookie.

### Sign-in flow[​](#sign-in-flow "Direct link to Sign-in flow")

```
Browser                  Application backend             Identity provider

   |                            |                                |

   |--- GET /auth/login ------->|                                |

   |                            |-- create state, nonce, PKCE     |

   |<-------- redirect ---------|                                |

   |--------------------------- sign in ------------------------>|

   |                            |<-- code + state ---------------|

   |                            |--- code + PKCE verifier ------->|

   |                            |<-- ID/access/refresh tokens ----|

   |                            |-- validate identity             |

   |                            |-- create app session            |

   |<-- Set-Cookie: session=.... |                                |
```

The backend validates the OIDC response before creating the session. In the diagram, `state`, `nonce`, and PKCE have the meanings defined in [Browser ↔ backend authentication](/docs/authentication/browser-backend.md#start-with-oidc-not-a-password-form). Provider tokens can be encrypted and stored alongside the session when the backend needs to call provider APIs, refresh upstream access, or perform provider logout. If the application only needs the user's identity, it may discard provider tokens after extracting validated identity claims.

### API request flow[​](#api-request-flow "Direct link to API request flow")

```
GET /api/profile HTTP/1.1

Host: api.example.com

Cookie: app_session=opaque-session-id
```

The backend:

1. parses the session cookie;
2. looks up the server-side session;
3. checks expiry, revocation, and any required tenant/security context;
4. loads the current user and permissions; and
5. authorizes the requested operation.

### Why choose it[​](#why-choose-it "Direct link to Why choose it")

* Browser JavaScript cannot read an HttpOnly session identifier.
* Revoking one backend record disables subsequent session-authenticated requests.
* Provider tokens and client secrets remain behind the backend.
* The browser integration is small: normal navigation starts sign-in and credentialed requests include the cookie.

### Main constraints[​](#main-constraints "Direct link to Main constraints")

* Cookie authentication requires explicit CSRF (cross-site request forgery) defenses, including source-origin validation and/or CSRF tokens.
* Shared storage is needed when multiple backend instances serve the same users.
* Cross-site frontend/API deployments face SameSite, Secure, credentialed CORS, and browser third-party-cookie restrictions.
* A stateful session lookup is required unless the design uses a signed/encrypted cookie with its own revocation tradeoffs.

**Best fit:** a first-party browser and backend that can operate on the same site, especially when immediate server-side session revocation matters.

## Pattern 2: Token-vault BFF with local API credentials[​](#pattern-2-token-vault-bff-with-local-api-credentials "Direct link to Pattern 2: Token-vault BFF with local API credentials")

A token-vault BFF also performs OIDC on the backend and keeps provider tokens server-side. Instead of using the vault-session cookie as the API credential, it issues a **separate application access token** for API requests.

This separates two questions:

* **Can this browser recover or end its backend vault session?** An opaque session handle answers that.
* **Can this request call the API?** A short-lived local Bearer or DPoP token answers that.

### Sign-in and exchange flow[​](#sign-in-and-exchange-flow "Direct link to Sign-in and exchange flow")

```
Browser                  BFF / token vault               Identity provider

   |                            |                                |

   |--- start sign-in --------->|                                |

   |<-------- redirect ---------|                                |

   |--------------------------- sign in ------------------------>|

   |                            |<-- provider code + state -------|

   |                            |--- token request + PKCE ------->|

   |                            |<-- provider tokens -------------|

   |                            |-- create vault session          |

   |                            |-- create one-time local code    |

   |<-- /callback?code=local ... |                                |

   |                            |                                |

   |--- POST /auth/exchange --->|                                |

   |    { code }                |-- consume local code            |

   |                            |-- issue local app credentials   |

   |<-- session handle + --------|                                |

       local access token       |                                |
```

There are two different authorization codes in this sequence:

1. The **provider code** goes to the backend's OIDC callback and is exchanged with the IdP.
2. The **local exchange code** goes to the frontend callback and is exchanged with the BFF for application credentials.

The local code should be one-time, short-lived, and bound to the transaction that created it. Returning a long-lived vault handle directly through a URL would unnecessarily expose it to browser history, logs, and referrers.

`state`, `nonce`, PKCE, and one-time codes protect important protocol properties, but they do not automatically prove that the browser exchanging the local code is the same browser that started sign-in. Where login CSRF, session swapping, or callback-URL transfer matters, add an explicit browser transaction binding—such as a temporary HttpOnly transaction cookie—and, for stronger sender constraint, bind the flow to a DPoP key.

### API request flow[​](#api-request-flow-1 "Direct link to API request flow")

```
GET /api/profile HTTP/1.1

Host: api.example.com

Authorization: Bearer short-lived-local-token
```

The API validates the local token's signature, issuer, audience, lifetime, and other required claims. It does not need the upstream provider token or the vault-session handle for that request.

### Two ways to transport the vault-session handle[​](#two-ways-to-transport-the-vault-session-handle "Direct link to Two ways to transport the vault-session handle")

The vault handle is used for lifecycle operations such as refresh and logout. It is independent of the API access token.

| Concern                | Cookie transport                                             | JSON body transport                                                      |
| ---------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Exchange result        | Sets an HttpOnly session cookie; omits the handle from JSON. | Returns the opaque handle in JSON.                                       |
| Refresh/logout request | Browser includes the cookie.                                 | Browser sends the handle in the JSON body.                               |
| Reload recovery        | Browser calls refresh without reading a handle.              | Browser reads a previously saved handle, commonly from `sessionStorage`. |
| Primary browser risk   | CSRF and cookie deployment policy.                           | JavaScript-visible storage and XSS (cross-site scripting).               |
| Access-token storage   | Memory only where practical.                                 | Memory only where practical.                                             |

Bind each credential independently

DPoP-binding the local API token does not automatically sender-constrain the vault handle or protect exchange, refresh, and logout. If those lifecycle operations accept a current body handle alone, the handle is a bearer credential that can be replayed to refresh or revoke the vault session and potentially obtain fresh local tokens. Rotation only limits reuse of older handles. Specify whether exchange, refresh, and logout also require a temporary transaction cookie, a proof from the original browser key, or another binding; cookie transport still needs CSRF defenses.

A browser bootstrap typically works like this:

1. On a new frontend callback, exchange the one-time local code.
2. Keep the returned local access token in memory.
3. In body mode, persist the returned session handle in tab-scoped storage; in cookie mode, let the backend manage it.
4. On later page loads, call the refresh endpoint before rendering authenticated API state.
5. Replace the handle after every successful refresh if the backend rotates it.

Refresh rotation limits replay of an older handle, but it introduces concurrency and lost-response concerns. Coordinate refreshes within the browser and design the backend for concurrent requests across tabs and replicas.

### Bearer or DPoP for the local access token[​](#bearer-or-dpop-for-the-local-access-token "Direct link to Bearer or DPoP for the local access token")

| Credential     | API proof                                               | Benefit                                         | Cost/risk                                                                                                                         |
| -------------- | ------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| **Bearer**     | `Authorization: Bearer <token>`                         | Simple resource-server integration.             | Anyone who obtains the token can replay it until expiry or revocation.                                                            |
| **DPoP-bound** | `Authorization: DPoP <token>` plus a fresh `DPoP` proof | Binds use to a private key held by the browser. | Requires key management across the desired session lifetime, proof validation, nonce/replay policy, and careful browser recovery. |

DPoP proofs are request-specific. In addition to validating the token, the API checks the proof's HTTP method and URL, access-token hash, freshness, signature, and replay protections. It must also confirm that the proof's public key matches the key bound to the access token—typically through the token's `cnf.jkt` confirmation claim (the `jkt` member of the `cnf` confirmation claim holding the thumbprint of the DPoP key) or equivalent token introspection metadata (a status query to the authorization server, RFC 7662 style), though comparing the claim locally keeps validation stateless whereas introspection adds a server round-trip. A DPoP-bound token must not be accepted through the Bearer scheme when both schemes are supported. DPoP reduces token replay; it does not stop malicious script already running in the browser from using the key. Where an intermediary rewrites the request URL, the validation design must preserve or reconstruct the correct client-facing target; see [reverse proxies](/docs/networking/reverse-proxies.md).

### Why choose it[​](#why-choose-it-1 "Direct link to Why choose it")

* Provider refresh tokens and other upstream credentials never need to enter the browser.
* Local API tokens can have an application-specific audience, claims, and short lifetime.
* APIs can remain stateless even while the BFF uses stateful vault sessions.
* The vault-session transport and API sender-constraint policy can evolve independently.

### Main constraints[​](#main-constraints-1 "Direct link to Main constraints")

There are more credentials and lifetimes to reason about than in a pure session design. Define behavior for exchange, refresh rotation, local-token expiry, logout, backchannel logout, and already-issued local tokens. If the BFF and API are always the same small service, a plain backend session may be simpler.

**Best fit:** a SPA that needs provider tokens kept off the browser while its API architecture benefits from access-token authentication.

## Pattern 3: Direct SPA authorization[​](#pattern-3-direct-spa-authorization "Direct link to Pattern 3: Direct SPA authorization")

A browser-only public client — a single-page application (SPA) — can run the OIDC/OAuth authorization-code flow with PKCE directly against an authorization server. It then calls a resource API with the resulting access token.

```
Browser / SPA              Authorization server             Resource API

   |                            |                                |

   |--- authorization request --|                                |

   |    code_challenge, state    |                                |

   |<-- user authentication -----|                                |

   |--- code + verifier -------->|                                |

   |<-- ID/access tokens ---------|                                |

   |    (+ optional refresh)      |                                |

   |                            |                                |

   |---------------------------- Authorization: Bearer --------->|

   |                            |                     validate token

   |<--------------------------- protected response --------------|
```

There may be no application backend in the sign-in path. The API is still a backend trust boundary and must validate every token and permission itself. You can run this exact public-client pattern in a browser tab with the [browser login tool](/docs/tools/browser-login.md), against an authorization server configured for SPA clients.

A SPA cannot safely contain a reusable client secret: shipped JavaScript and browser developer tools are public to the user. A client ID and registered redirect URIs identify and constrain the client, while PKCE protects the authorization-code transaction; none of these authenticates a public client or proves its identity. A browser SPA cannot perform strong reusable-secret client authentication, so the authorization server must apply an explicit public-client policy.

### Why choose it[​](#why-choose-it-2 "Direct link to Why choose it")

* No application session backend is required solely to broker sign-in.
* A common authorization server can issue audience-appropriate tokens for independently deployed resource APIs.
* It fits architectures that already operate an authorization server for several client types.

### Main constraints[​](#main-constraints-2 "Direct link to Main constraints")

* Browser JavaScript can access tokens, so XSS can become credential theft or token use as the user.
* Persistent access or refresh tokens increase the duration and impact of compromise. Keep access tokens in memory where practical. A refresh token is optional; if one is issued, use authorization-server-supported rotation and replay detection with a deliberate storage policy. Memory-only refresh tokens reduce persistence, but a reload may require a new authorization request.
* Authorization-server CORS, redirect, refresh-token rotation, silent-renewal, and third-party-cookie policies become frontend concerns.
* The frontend cannot be trusted to hide provider tokens, enforce permissions, or protect application client secrets.

**Best fit:** a public SPA intentionally integrated with an authorization server and token-based APIs, where browser token exposure is understood and accepted.

## Compare the trust boundaries[​](#compare-the-trust-boundaries "Direct link to Compare the trust boundaries")

| Question                                               | Backend session                                                  | Token-vault BFF                                                                 | Direct SPA                                                      |
| ------------------------------------------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Does browser JavaScript see provider tokens?           | No                                                               | No                                                                              | Usually yes                                                     |
| Does JavaScript see the API credential?                | No, with an HttpOnly cookie                                      | Yes, the local access token                                                     | Yes                                                             |
| Does the API need session storage?                     | Normally yes                                                     | Not for local stateless JWT (JSON Web Token) validation                         | Not for stateless JWT validation                                |
| Is CSRF a primary API concern?                         | Yes, for cookie-authenticated APIs                               | Mainly for cookie-authenticated lifecycle routes                                | Normally no for header-only Bearer/DPoP APIs                    |
| Is browser token theft a primary concern?              | Lower for HttpOnly session IDs, but XSS can still issue requests | Yes, especially with Bearer tokens                                              | Yes                                                             |
| Can the backend revoke current API access immediately? | Yes, by deleting/disabling the session                           | Vault revocation is immediate; issued stateless tokens may survive until expiry | Depends on token lifetime and resource-server revocation checks |
| Operational complexity                                 | Lower for same-site monoliths                                    | Higher: vault + local credentials                                               | Higher on authorization-server/browser policy                   |

No pattern makes XSS harmless. In the tables above, “sees” means can *read*; script often can cause a credential to be *used* without reading it. HttpOnly cookies prevent direct cookie reads but malicious same-origin script may still make authenticated requests. In-memory tokens reduce persistence but remain available to executing script.

## Authorization belongs after authentication[​](#authorization-belongs-after-authentication "Direct link to Authorization belongs after authentication")

All three patterns need a backend authorization decision. A valid cookie or token proves an accepted credential; it does not prove permission for the requested object or action.

A typical authorization pipeline is:

```
Authenticate credential

        ↓

Resolve user, tenant, and security context

        ↓

Load permissions or policy inputs from an authoritative source

        ↓

Check action + resource + relationship + request context

        ↓

Allow or deny, then record security-relevant audit events
```

Keep these distinctions explicit:

* **Authentication:** who is making the request?
* **Token/session validation:** is the presented credential authentic and currently acceptable?
* **Coarse scope check:** is the token intended for this class of API operation?
* **Application authorization:** may this user perform this action on this specific resource?

OAuth scopes are usually not a complete application permission model. A token with `documents:read` does not by itself identify which documents the user may read. Enforce tenant isolation and object-level permissions in the backend using authoritative data, not hidden buttons or frontend route guards.

For token-based APIs, also pin the expected issuer and audience. A correctly signed token intended for another service must not become a credential for this API merely because both services trust the same authorization server.

## Logout is more than clearing browser state[​](#logout-is-more-than-clearing-browser-state "Direct link to Logout is more than clearing browser state")

A complete design defines which of these are separate operations:

| Layer                         | Possible logout/revocation behavior                                                                                                                         |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser                       | Clear in-memory tokens, cached identity, and JavaScript-visible handles.                                                                                    |
| Backend session/vault         | Delete or revoke the server-side session and rotate/clear applicable cookies.                                                                               |
| Local access token            | Let it expire, maintain a denylist/version check, or use another resource-server revocation strategy.                                                       |
| Provider access/refresh grant | Revoke upstream tokens or the grant where the provider supports it.                                                                                         |
| IdP browser session           | Optionally use RP-initiated logout to redirect the browser to the IdP; separately handle IdP front-channel/back-channel logout notifications when required. |

Logout propagates across browser, backend, provider-grant, and IdP layers, but already-issued stateless tokens may remain valid.

A local sign-out does not necessarily end the IdP session. Conversely, receiving a provider backchannel logout should revoke relevant backend sessions, but it cannot retroactively erase a stateless access token already held by a client.

Test logout with in-flight requests, multiple tabs, expired sessions, unavailable providers, and tokens issued immediately before revocation.

## Choosing a starting point[​](#choosing-a-starting-point "Direct link to Choosing a starting point")

1. **Start with a backend session** when a first-party browser and backend share a site and no independent token API is needed.
2. **Use a token-vault BFF** when provider tokens must stay server-side but local APIs need access-token semantics or stateless verification.
3. **Use direct SPA authorization** when a public browser client intentionally integrates with an authorization server and the team accepts browser token custody.
4. **Add DPoP only with its full lifecycle**—key generation and a continuity strategy, fresh proofs, nonce/replay enforcement, and recovery—not just an extra header. Keys may be ephemeral or persistent; persistence is an application choice for continuity across reloads, not a protocol requirement.
5. **Simplify when possible.** If one backend can securely own the session and API, extra token exchanges may add risk without adding capability.

Whichever pattern you choose, document the owner, storage, audience, expiry, rotation, revocation, and failure behavior of every credential. Most authentication design errors happen at those boundaries.

## Next[​](#next "Direct link to Next")

* Continue in [Cryptography in web systems](/docs/cryptography/overview.md) for the credential and token cryptography these flows rely on.
* Revisit [Browser ↔ backend authentication](/docs/authentication/browser-backend.md) for the two-design comparison this page expands.
* For the protocol mechanics behind these patterns (OAuth grants, ID-token validation, sender constraint at the AS), see [identity delegation and federation in web systems](/docs/identity-protocols/overview.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OpenID Connect Core 1.0](https://openid.net/specs/openid-connect-core-1_0.html)
* [OAuth 2.0 Security Best Current Practice — RFC 9700](https://datatracker.ietf.org/doc/html/rfc9700)
* [PKCE — RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636)
* [OAuth 2.0 Demonstrating Proof of Possession (DPoP) — RFC 9449](https://datatracker.ietf.org/doc/html/rfc9449)
* [OAuth 2.0 for Browser-Based Applications — RFC 10017](https://datatracker.ietf.org/doc/html/rfc10017)
