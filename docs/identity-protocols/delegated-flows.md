# Delegated and decoupled authorization flows

The authorization code flow assumes the user, the client, and the consent moment meet in one browser. Real systems routinely break that assumption: a television has no keyboard, a support agent initiates a login the customer approves on their phone, a middle service must call a downstream application programming interface (API) for a user whose token it merely holds, or a sensitive operation needs fresher authentication than the session start. This guide covers the standardized patterns for those shapes. All of them remain OAuth 2.0 (Open Authorization) or OpenID Connect (OIDC) underneath — what changes is where interaction happens and what is presented to obtain a token.

*Audience: designers of device, agent, and multi-service authorization. Assumes: grants, clients, and tokens from [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md) and assurance concepts from [OpenID Connect](/docs/identity-protocols/openid-connect.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/delegated-flows).

## Choose by where the human is[​](#choose-by-where-the-human-is "Direct link to Choose by where the human is")

| Shape of the problem                                                                        | Pattern                                            | Human interaction                                                                                         |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Client device cannot browse or type (TV, command-line tool, kiosk)                          | Device authorization grant                         | User enters a code in a browser on another device                                                         |
| Initiating device and approving device differ, and the client already knows who the user is | CIBA (Client-Initiated Backchannel Authentication) | User approves on their authentication device (e.g., phone)                                                |
| Service must act for a user across internal hops                                            | Token exchange                                     | None at exchange time; original grant carries authority                                                   |
| Operation needs stronger or fresher authentication than the session has                     | Step-up challenge                                  | Re-authentication at the authorization server (AS)                                                        |
| No human at all; the workload acts for itself                                               | Client credentials grant                           | None — see [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md#grants-choose-by-who-is-present) |

## Device authorization: the code that travels by human[​](#device-authorization-the-code-that-travels-by-human "Direct link to Device authorization: the code that travels by human")

The Device Authorization Grant (RFC 8628) splits the client in two: an input-constrained **device** that cannot redirect a browser, and the user’s browser elsewhere.

1. The device requests authorization from the device authorization endpoint and receives a `device_code` (for polling), a short `user_code`, a `verification_uri`, and polling intervals.
2. The user reads the verification URI and `user_code` displayed by the device (screen, printed code, or QR code), opens the URI in any browser, authenticates, enters the code, and consents.
3. The device polls the token endpoint with the `device_code` until the AS reports approval (tokens issued). While waiting, `authorization_pending` means keep polling at the given interval, `slow_down` means poll less often, and `access_denied`/`expired_token` terminate the flow.

Security hinges on the human link: the user must be shown the client identity and requested access *at the verification page*, because the code itself proves nothing about who typed it where. Device-code phishing — an attacker obtains a code and lures the victim into approving it — is defeated only by that page’s clarity (origin, client name, scope in human terms) plus short code lifetimes and AS-side rate limits. PKCE (Proof Key for Code Exchange) can be added where the device can generate a verifier, binding the polling client to the requester (the verifier is created with the device request and presented at polling). The pattern suits televisions, command-line tools, and printers; it is a poor fit where a browser is available, because the code-entry step is the weakest human-computer link in the design.

## CIBA: approval on a second device, initiated by the client[​](#ciba-approval-on-a-second-device-initiated-by-the-client "Direct link to CIBA: approval on a second device, initiated by the client")

Client-Initiated Backchannel Authentication (CIBA Core 1.0, OpenID Foundation Final Specification) removes the browser redirect entirely. The **consumption device** initiates; the **authentication device** (typically the user’s phone, with an app the OpenID Provider (OP) can reach) completes authentication and consent. The client must already hold a user hint — `login_hint` (an identifier the OP recognizes, such as an email address or phone number) or `id_token_hint` (a prior ID token for the same user) — treat the hints as alternatives and send one; precedence when several are present is OP-defined. The constraint exists because there is no redirect during which the user could introduce themselves.

1. The client POSTs to the OP’s backchannel authentication endpoint (`/bc-authorize`), authenticated as a client, with the hint and requested scope/claims. The OP immediately returns an `auth_req_id` and begins contacting the user out-of-band.
2. The user authenticates and approves on the authentication device, where the OP presents the request context — including any `binding_message` the client supplied (optional in the protocol, operationally essential for transaction approvals; for example, transaction details) so the user can tell *what* they are approving.
3. Tokens are delivered by the mode established at registration: **poll** (client polls the token endpoint with `auth_req_id`), **ping** (OP notifies the client, which then polls), or **push** (OP posts tokens to the client’s notification endpoint).

CIBA’s value is decoupling with context: a call-center agent’s screen (consumption) and the caller’s phone approval (authentication) are different devices with different trust, and the approval screen can show the actual transaction. Its constraints are symmetric: the hint must identify the user, the client must be authenticated (this is a confidential-client pattern), and push-notification fatigue — users approving prompts they did not initiate — must be designed against with clear context, rate limiting, and number-matching or equivalent UX (user experience) in the authenticating app, which is the OP’s application concern. The Financial-grade API (FAPI) CIBA profile tightens client authentication and sender constraint for high-value decoupled flows.

## Token exchange: delegation without impersonation[​](#token-exchange-delegation-without-impersonation "Direct link to Token exchange: delegation without impersonation")

Inside a trust domain, services constantly need to call other services “as” the original user. Token Exchange (RFC 8693) standardizes that hop: a client presents a **subject token** to the authorization server — acting as a Security Token Service (STS) — and requests a new token for a target resource/audience (the `resource` or `audience` parameter), optionally presenting an **actor token** identifying the requesting service (the actor that delegation will record in the issued token’s `act` claim). `resource` (URI form) and `audience` (logical-name form) both narrow the target — use the form the AS advertises, consistently. Whether delegation or impersonation results is authorization-server policy for the client/resource pair, never a client assertion it can simply declare.

Each hop exchanges for a token scoped to the next service; delegation preserves the actor chain, impersonation hides it.

The security-critical distinction is what the issued token says about the chain:

* **Delegation** — the new token records that service B acted on behalf of the original subject (the `act` actor claim nests the chain: B acted for the user; C will see B in its `act`). Downstream services can audit and authorize the whole chain, and policy can limit depth or allowed actors.
* **Impersonation** — the new token presents B *as* the subject, with no actor record. Downstream authorization cannot distinguish B from the user, and audit trails attribute B’s actions to the user.

Both are legitimate in narrow cases (impersonation is occasionally required for legacy backends that only understand user tokens), but the exchange must be explicit, AS-mediated policy — never a client simply forwarding the user’s original token downstream (**token passthrough**), which defeats audience checks and audit alike. Enforcement points:

* The AS shrinks, never widens: exchanged tokens carry at most the subject token’s authority, normally narrowed to fewer scopes and a single downstream audience.
* The requesting client authenticates; the AS authorizes *this* client to exchange for *that* resource.
* The downstream resource server (RS) validates the new token’s audience, expiry, and actor chain (including any sender constraint), and authorization policy decides whether the chain is acceptable — a valid token from an unexpected actor is a denial, not a success.

Multi-hop service chains extend the same mechanism hop by hop. Work on transaction-scoped context propagation (carrying the original user and each hop’s intent through microservice calls) continues in the OAuth Working Group as Transaction Tokens; treat it as emerging and check its status before designing around it.

## Assertion grants as exchange inputs[​](#assertion-grants-as-exchange-inputs "Direct link to Assertion grants as exchange inputs")

Token exchange generalizes: the subject token need not be an OAuth token. Two assertion grants are token-endpoint grants precisely in that sense — the signed assertion itself is presented as the grant evidence (not forwarded to resource servers):

* **JWT (JSON Web Token) authorization grant (RFC 7523)** — the client presents a signed JWT assertion about the subject (typically a workload assertion, or a SAML-originated identity translated into a JWT by an identity provider (IdP)) as `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`. The AS validates it as it would a SAML assertion (issuer, signature, audience, expiry, replay) before minting tokens whose claims reflect the validated subject. The same RFC defines `private_key_jwt` client authentication ([hardening OAuth](/docs/identity-protocols/oauth-hardening.md#authenticate-clients-with-keys-not-shared-secrets-alone)).
* **SAML (Security Assertion Markup Language) assertion grant (RFC 7522)** — the client presents a SAML assertion (for example, one obtained through a SAML IdP) as `grant_type=urn:ietf:params:oauth:grant-type:saml2-assertion`; the AS validates issuer, signature, audience, and expiry before minting OAuth tokens.

These are the standardized SAML↔OAuth bridges referenced in [SAML 2.0](/docs/identity-protocols/saml-2.md#bridging-and-migration): trust crosses deliberately at the AS, which validates the foreign assertion under its own policy and issues tokens in its own idiom. The validation obligations are the assertion family’s own (signature, audience, conditions, replay) — the bridge does not waive them.

## Step-up: when the first authentication is not enough[​](#step-up-when-the-first-authentication-is-not-enough "Direct link to Step-up: when the first authentication is not enough")

Sessions start at one assurance level; operations demand others. Rather than treating “logged in” as binary, the Step-Up Authentication Challenge Protocol (RFC 9470) lets a resource server (RS) say, in protocol terms, “this token’s authentication event is insufficient for this operation.”

1. The client calls the API with a token whose authentication is too weak (its `acr` — authentication context class reference, the assurance class recorded for that authentication — is below the requirement) or too old (`auth_time` beyond `max_age`).
2. The resource server (RS) responds `401` with `WWW-Authenticate: Bearer error="insufficient_user_authentication", acr_values="urn:example:strong-auth", max_age="300"` — `acr_values` is a space-separated, preference-ordered list of acceptable authentication-context identifiers (ecosystem-defined, e.g. a phishing-resistant or multi-factor class), and `max_age` is the maximum authentication age in seconds (300 here: authenticated within five minutes).
3. The client starts a new authorization request carrying those `acr_values`/`max_age`; the OP re-authenticates the user at the required strength (the OIDC assurance mechanics are in [OpenID Connect](/docs/identity-protocols/openid-connect.md#authentication-context-prompt-max_age-and-assurance-values)).
4. The client retries with the new token; the RS checks the achieved `acr`/`auth_time` (from JWT claims or introspection) before proceeding.

Design obligations: the RS must actually *know* the token’s authentication context (JWT `acr`/`auth_time` claims or introspection responses — an opaque token with no context forces introspection); step-up must terminate (a `max_age` the OP can never satisfy loops the user forever — when the OP cannot meet the challenge it errors (in OIDC, `unmet_authentication_requirements`) and the client must surface that failure rather than looping; test the failure path); and step-up is not authorization — after re-authenticating, the RS still authorizes the operation for this user and resource.

## Programmatic and agent clients[​](#programmatic-and-agent-clients "Direct link to Programmatic and agent clients")

Software agents are clients with unusually shaped trust: they may act for a user under a prior grant, act as a workload in their own right, or need a human to approve a specific action. The patterns compose rather than compete:

* **Workload identity for the agent itself** — client credentials (or signed workload assertions exchanged via JWT assertion grants) authenticate the machine; the agent’s own authorization is scoped like any service account.
* **User-delegated authority** — an authorization code grant (human present at consent) or token exchange (service hops after consent) bounds the agent to the user’s granted scopes and audience. The agent must never receive the user’s password or raw IdP tokens beyond that grant — the custody rules of [authentication flow patterns](/docs/authentication/flow-patterns.md) apply unchanged.
* **Human approval per action** — when an action exceeds standing authority, decoupled patterns (CIBA) route approval to the user’s authentication device with transaction context in the `binding_message`-equivalent, instead of the agent silently widening its own grant.

A current worked example of the composition is the Model Context Protocol (MCP) authorization specification (version 2025-11-25): the MCP server acts as an OAuth resource server, clients discover its authorization servers through Protected Resource Metadata (RFC 9728), then Authorization Server Metadata (RFC 8414) or OIDC Discovery, register (pre-registered, dynamically, or via client ID metadata documents), and obtain tokens with the `resource` parameter binding them to that MCP server’s audience. The protocol changes; the invariants do not — audience-bound tokens, no token passthrough (an MCP server must not forward a client’s token to other services), authorization still enforced per request by the resource server.

## Decision summary[​](#decision-summary "Direct link to Decision summary")

* Browseless or input-poor device, human nearby with another browser → device authorization grant.
* Known user, separate approval device, transaction context to show → CIBA.
* Service-to-service, on behalf of a user, multiple hops → token exchange with delegation (actor chain) unless impersonation is explicitly required and audited.
* Valid session, insufficient assurance for one operation → step-up challenge (RFC 9470).
* Foreign assertion must become OAuth tokens at a boundary → assertion grants (RFC 7522/7523) validated by the AS.
* No human involved, ever → client credentials with a workload identity.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Device-code phishing** — victims approve attacker-initiated codes. Counter: verification page shows client identity, scopes, and origin clearly; short code lifetimes; no approval from links the user did not initiate on the device.
* **Approval fatigue and context-free consent** — push approvals rubber-stamped without transaction details. Counter: meaningful `binding_message` context, rate limits, number matching in the authenticator app.
* **Privilege-widening exchanges** — an exchange that grants more than the subject token held, or to a broader audience. Counter: AS-side down-scoping as a hard rule.
* **Passthrough masquerading as delegation** — forwarding the user’s token downstream. Counter: audience-bound exchange per hop; RS rejects foreign-audience tokens.
* **Unauditable impersonation** — actions attributed to users that services performed. Counter: delegation with `act` chains by default; impersonation only where required, logged at the AS.
* **Assertion replay at bridges** — reusing a SAML/JWT assertion to mint repeated tokens. Counter: audience + expiry + one-time-use/`jti` (JWT ID) tracking at the validating AS.
* **Step-up loops** — `max_age`/`acr` requirements the OP cannot satisfy. Counter: tested failure paths; the RS challenge must be satisfiable by the configured OP.

## Next[​](#next "Direct link to Next")

* Continue to [negotiated access](/docs/identity-protocols/negotiated-authorization.md) for protocols that negotiate the grant itself instead of fixing its shape in advance.
* For the underlying grants and client postures these flows extend, revisit [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [Device Authorization Grant — RFC 8628](https://datatracker.ietf.org/doc/html/rfc8628)
* [CIBA Core 1.0 (Final)](https://openid.net/specs/openid-client-initiated-backchannel-authentication-core-1_0-final.html)
* [Token Exchange — RFC 8693](https://datatracker.ietf.org/doc/html/rfc8693)
* [JWT Profile for OAuth 2.0 Client Authentication and Authorization Grants — RFC 7523](https://datatracker.ietf.org/doc/html/rfc7523) · [SAML 2.0 Profile for OAuth 2.0 — RFC 7522](https://datatracker.ietf.org/doc/html/rfc7522)
* [Step-Up Authentication Challenge Protocol — RFC 9470](https://datatracker.ietf.org/doc/html/rfc9470)
* [MCP Authorization specification (2025-11-25)](https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization)
