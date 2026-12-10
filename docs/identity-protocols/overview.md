# Identity delegation and federation in web systems

Every sign-in button, application programming interface (API) token, and enterprise single sign-on (SSO) flow answers four different questions, and the protocols in this topic each answer only some of them well. Confusing the jobs is the root cause of most integration failures: an access token treated as proof of identity, an assertion treated as permission for every object, or an SSO login treated as account lifecycle management.

*Audience: architects and developers choosing or integrating identity protocols. Assumes: the browser/backend credential-custody patterns in [Browser ↔ backend authentication](/docs/authentication/browser-backend.md) and basic bearer-token use; cryptographic primitives are defined in [Cryptography in web systems](/docs/cryptography/overview.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/overview).

## Four jobs, four protocol families[​](#four-jobs-four-protocol-families "Direct link to Four jobs, four protocol families")

| Job                     | Question it answers                                                          | Primary protocol family in this topic                                                                       |
| ----------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Authenticate**        | Who is present, and how strongly were they authenticated?                    | OpenID Connect (OIDC) over OAuth 2.0; Security Assertion Markup Language (SAML) 2.0 identity-provider flows |
| **Delegate API access** | May this software call this API, on whose behalf, for how long?              | OAuth 2.0, GNAP (Grant Negotiation and Authorization Protocol), UMA (User-Managed Access)                   |
| **Provision**           | Should this account exist here, with these attributes and groups, right now? | System for Cross-domain Identity Management (SCIM) 2.0                                                      |
| **Present credentials** | Can the holder prove a signed statement without the issuer online?           | Verifiable credentials with wallet protocols (OpenID4VCI issuance; OpenID4VP presentation)                  |

Authentication is a property of a **moment**: a user proved themselves to an identity provider (IdP), and that provider asserts the outcome. Delegation is a property of a **grant**: a resource owner approved a client to act within limits. Provisioning is a property of **state**: accounts and memberships that exist before, between, and after logins. Presentation is a property of a **credential**: a signed statement a holder carries and shows later, often without contacting the issuer.

A complete enterprise deployment routinely composes all four: SCIM creates the account (provision), OIDC or SAML authenticates the sign-in (authenticate), OAuth 2.0 issues tokens for API calls (delegate), and a fine-grained authorization decision still happens per request in the application. None of these substitutes for the backend authorization described in [authentication flow patterns](/docs/authentication/flow-patterns.md#authorization-belongs-after-authentication).

## The same actors, four vocabularies[​](#the-same-actors-four-vocabularies "Direct link to The same actors, four vocabularies")

The protocols reuse a small set of roles under different names. Mapping them incorrectly is a common specification-reading error — for example, assuming a SAML service provider is an OAuth client in every respect, or that an OpenID Provider issues access tokens for arbitrary APIs.

| Role in plain language         | OAuth 2.0                 | OpenID Connect       | SAML 2.0                | Verifiable credentials   |
| ------------------------------ | ------------------------- | -------------------- | ----------------------- | ------------------------ |
| User / approving party         | Resource owner            | End-User             | Principal               | Holder                   |
| Authenticating / issuing party | Authorization server (AS) | OpenID Provider (OP) | Identity provider (IdP) | Credential issuer        |
| Application requesting access  | Client                    | Relying Party (RP)   | Service provider (SP)   | Verifier (relying party) |
| API or data being protected    | Resource server (RS)      | Resource server      | SP application          | Verifier application     |

Three consequences follow from the vocabulary differences:

* **OAuth 2.0 alone does not authenticate users to clients.** The authorization server authenticates the resource owner and issues an access token for an API. It does not, by itself, tell the client who signed in — that is precisely the gap OpenID Connect fills with the ID token. Treating an OAuth access token as a login proof is a category error.
* **SAML has no separate resource-server role in its browser SSO profile.** The service provider is both the relying party and the application being accessed: it consumes the assertion itself to create the application session, rather than holding a token for calling a separate API as an OAuth client does. API delegation needs either an OAuth/OIDC layer, a SAML profile for the use case, or a bridge between the two (see [SAML 2.0](/docs/identity-protocols/saml-2.md)).
* **Verifiable credentials invert the sign-in direction.** The issuer signs once; the holder later presents to any verifier. There is no redirect to the issuer at presentation time and often no issuer–verifier relationship at all, which is why wallet protocols are a distinct family rather than “OIDC with different tokens.”

## Trust is established before the first login[​](#trust-is-established-before-the-first-login "Direct link to Trust is established before the first login")

Protocols describe messages; **federation** describes how parties decide to trust each other’s messages. Every family solves this differently, and the mechanism is part of the security design, not setup trivia:

* **OAuth 2.0 / OIDC** — the client is registered with the authorization server (statically or via Dynamic Client Registration, RFC (Request for Comments) 7591), and discovers endpoints and keys through Authorization Server Metadata (RFC 8414) or OpenID Connect Discovery. The issuer identifier string is the trust anchor: tokens are accepted only when `iss` matches the discovered issuer exactly. An OpenID Provider (OP) in this vocabulary is an authorization server that also issues ID tokens; a Relying Party (RP) is the client application consuming them.
* **SAML 2.0** — parties exchange signed **metadata** documents keyed by entity identifiers, listing endpoints and signing certificates. Federations (education and research federations are the classic example) aggregate metadata from many IdPs and SPs so bilateral setup does not scale combinatorially.
* **OpenID Federation 1.0** (OpenID Foundation Final Specification, February 2026) — applies the same idea to OIDC/OAuth: signed entity statements form chains to a trust anchor, and metadata policy constrains what a leaf entity may claim. It federates the federators, so an RP and an OP that have never met can still establish trust through a shared anchor.
* **Verifiable credentials** — trust rests on the issuer’s signing key and the rules for discovering and anchoring it (for example, trusted lists or certificate chains in a high-assurance profile), not on a bilateral registration between holder and verifier.

In all four, the failure mode is identical: accepting assertions from a party whose keys were obtained from an untrusted source. Discovery tells you *where* keys live; it does not tell you whether to believe them. The issuer or entity identifier must come from an authoritative source over a protected channel, and keys must be matched to it. This mirrors the certificate-validation discipline in [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md): signature validity, path trust, identity, and key possession are separable checks.

## Choosing a family[​](#choosing-a-family "Direct link to Choosing a family")

Start from the job, then from the counterparty you cannot change:

1. **API access by software, with or without a user present** → OAuth 2.0. This is the default delegation framework for APIs; [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md) and [hardening OAuth](/docs/identity-protocols/oauth-hardening.md) cover grant choice and the security profile to apply.
2. **“Sign in with …” for users, especially in browsers and mobile apps** → OpenID Connect, usually with the authorization code flow and PKCE (Proof Key for Code Exchange). Choose the custody pattern (backend session, token vault, or direct browser client) from [authentication flow patterns](/docs/authentication/flow-patterns.md) — OIDC defines the sign-in messages, not where tokens live afterward.
3. **Enterprise or institutional SSO to browser applications behind an existing SAML IdP** → SAML 2.0 Web Browser SSO. SAML remains the right answer where the federation, attribute release, and IdP-initiated flows are already contractual realities; see [SAML 2.0](/docs/identity-protocols/saml-2.md) for when to keep, bridge, or migrate.
4. **Joiner/mover/leaver account lifecycle across many applications** → SCIM provisioning from the directory, composed with (not replaced by) SSO. See [provisioning with SCIM](/docs/identity-protocols/provisioning-scim.md).
5. **Interaction when user, client, and resource are on different devices, or a service must act for a user across hops** → the [delegated and decoupled flows](/docs/identity-protocols/delegated-flows.md): device authorization, CIBA (Client-Initiated Backchannel Authentication), token exchange, and step-up challenges.
6. **Authorization that must be negotiated, party-to-party, or decided per-request by an external engine** → [negotiated access](/docs/identity-protocols/negotiated-authorization.md): GNAP for key-bound negotiation, UMA 2.0 for user-managed party-to-party grants, and the AuthZEN Authorization API when the missing piece is a standard call from an enforcement point to a decision engine.
7. **Proof that must work offline, selectively disclosed, or without a live issuer relationship** → [verifiable credentials](/docs/identity-protocols/verifiable-credentials.md) issued to a wallet and presented with OpenID4VP.

New deployments rarely need a choice between “SAML or OIDC” as ideologies; they need an inventory: which IdPs must be supported, where users authenticate (browser, native app, headless device, agent), what the client software may hold, and which attributes the application actually consumes. The protocol that survives those constraints is usually determined.

## Adjacent technologies: where the boundary lies[​](#adjacent-technologies-where-the-boundary-lies "Direct link to Adjacent technologies: where the boundary lies")

Several widely used technologies touch identity without being delegation or federation protocols. Placing them correctly prevents both omission and scope creep:

* **Web Authentication (WebAuthn) and passkeys** — a *authentication ceremony*, not a federation protocol. WebAuthn (World Wide Web Consortium (W3C) Recommendation, Level 3, August 2026) proves to a relying party that the user controls a credential private key scoped to that party’s identifier. When an IdP uses passkeys, OIDC or SAML then asserts the outcome to other parties. The passkey does not itself federate. See the contrast in [verifiable credentials](/docs/identity-protocols/verifiable-credentials.md#passkeys-authenticate-they-do-not-federate).
* **AuthZEN Authorization API 1.0** — standardizes the call between a policy enforcement point (PEP) and a policy decision point (PDP) (OpenID Foundation Final Specification, January 2026). It decides access; it does not authenticate users or issue delegated tokens. Token claims typically become inputs to the decision.
* **FAPI (Financial-grade API) 2.0** — not a separate protocol but a formally analyzed high-security *profile* of OAuth 2.0 and OIDC. Treat it as the hardening target for high-value APIs; see [hardening OAuth](/docs/identity-protocols/oauth-hardening.md#fapi-20-the-high-security-profile).
* **Directories and legacy enterprise protocols** — Lightweight Directory Access Protocol (LDAP) is a directory access protocol and a common *source* of provisioned identities, not a web federation protocol. Kerberos, RADIUS (Remote Authentication Dial-In User Service), and Diameter authenticate users or devices to network infrastructure and appear inside enterprises as the mechanism an IdP itself uses. WS-Federation/WS-Trust and CAS (Central Authentication Service) are earlier SSO technologies now mainly encountered as migration sources. This topic links to them at the IdP boundary but does not develop them, because the web-delegation problems they do not solve are the ones OAuth 2.0 and OIDC exist to solve.
* **Password authentication itself** — deliberately upstream. Every protocol here assumes some party authenticates the user (password, passkey, multi-factor authentication (MFA), smart card) and then asserts that outcome. Password storage and verification belong to [application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-2-store-passwords-with-a-password-hashing-function), not to federation.

## Failure modes shared across families[​](#failure-modes-shared-across-families "Direct link to Failure modes shared across families")

The syntax differs; the mistakes rhyme:

* **Audience confusion** — accepting a token or assertion issued for a different party. OAuth access tokens name their resource server audience; ID tokens name the client; SAML assertions name the SP entity. A correctly signed token issued for a different audience is still a rejection (see [OpenID Connect](/docs/identity-protocols/openid-connect.md#validate-the-id-token-do-not-just-decode-it)).
* **Bearer replay** — any credential that is merely *presented* can be replayed by whoever obtains it. Sender-constrained tokens (mutual TLS (Transport Layer Security) or Demonstrating Proof-of-Possession (DPoP)) and short lifetimes mitigate; they do not make token theft from a compromised client harmless.
* **Confusing authentication with authorization** — none of these protocols grants object-level permission by itself. Scopes, attributes, and claims are inputs to your authorization decision, which still needs current, authoritative data ([application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy) covers token validation policy).
* **Stale account state** — SSO proves who signed in *now*; it does not remove accounts for people who left last month. Provisioning (SCIM) and session/token revocation are separate operations with separate failure clocks.
* **Trust-anchor mistakes** — downloading keys or metadata from wherever a message points, without pinning the expected issuer/entity first. Discovery is a lookup, not a trust decision.

## Next[​](#next "Direct link to Next")

* Continue with [the OAuth 2.0 authorization framework](/docs/identity-protocols/oauth-2.md) for the delegation model everything else builds on.
* If your problem is browser sign-in architecture rather than wire protocols, return to [browser ↔ backend authentication](/docs/authentication/browser-backend.md) and [authentication flow patterns](/docs/authentication/flow-patterns.md) for credential custody.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OAuth 2.0 Authorization Framework — RFC 6749](https://datatracker.ietf.org/doc/html/rfc6749) and [OAuth 2.0 Security Best Current Practice — RFC 9700](https://datatracker.ietf.org/doc/html/rfc9700)
* [OpenID Connect Core 1.0 incorporating errata set 2](https://openid.net/specs/openid-connect-core-1_0.html)
* [SAML v2.0 — OASIS Standard](https://www.oasis-open.org/standard/saml)
* [SCIM 2.0 — RFC 7643 (schema) and RFC 7644 (protocol)](https://datatracker.ietf.org/doc/html/rfc7644)
* [GNAP — RFC 9635](https://datatracker.ietf.org/doc/html/rfc9635)
* [OpenID Federation 1.0 (Final, February 2026)](https://openid.net/specs/openid-federation-1_0-final.html)
* [WebAuthn Level 3 — W3C Recommendation](https://www.w3.org/TR/webauthn-3/)
