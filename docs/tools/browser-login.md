# Browser login tool

Some protocols let a browser application sign a user in with no application backend at all: the page redirects to an authorization server (OpenID Provider), receives an authorization code, exchanges it directly with PKCE (Proof Key for Code Exchange), and validates the resulting ID token locally. This tool runs that exact flow against an authorization server you configure — discovery, redirect sign-in, token exchange, ID-token signature and claims validation, UserInfo, and RP-initiated sign-out — entirely from this tab.

*Audience: developers trying browser-only sign-in against their own authorization server. Assumes: the authorization code grant from [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md) and ID-token validation from [OpenID Connect](/docs/identity-protocols/openid-connect.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=tools/browser-login).

**Demonstration tool.** You authenticate only at the provider you configure — never type a password or a client secret into this page. Tokens are kept in this tab’s memory only (never stored or sent anywhere except the endpoints you configure) and vanish on reload. Use only with an OP and public SPA client you control or trust, and never share screenshots containing tokens.

## 1 · Configure the provider and client

Point the tool at an authorization server that supports browser public clients, and register a client at that server with the redirect URI below. The provider must allow this origin to call discovery, token, JWKS, and UserInfo endpoints (CORS) — configuration meant for single-page applications does this.

\[x]OpenID Connect (login + ID token)\[ ]OAuth 2.0 only (access token, no login identity)

Issuer identifier<https://login.example.com>

Exact issuer string from discovery — no deviations, no trailing-path guessing.

Client ID (public SPA client)The client_id registered at the provider for browser apps

Redirect URI (register this exact value at the provider)

Scopesopenid profile email

OIDC needs openid; profile/email add standard claims at UserInfo. The provider grants a subset — the token response shows what was actually granted.

Fetch discoverySign in — redirect to provider

## What you need first[​](#what-you-need-first "Direct link to What you need first")

* An authorization server (OP) that supports **public browser clients** and lets browser code call its discovery, token, JWKS, and UserInfo endpoints (CORS — cross-origin resource sharing). Backend / confidential-client configurations will fail the token exchange by design.
* A registered **single-page application client** at that server with authorization-code grant enabled and **this page’s exact URL** as an allowed redirect URI (and, for sign-out redirects, as an allowed post-logout redirect URI). The tool’s Redirect URI field shows the value to register; register it character-for-character.
* HTTPS (or <http://localhost>) — PKCE and signature verification need Web Crypto, which browsers only expose in secure contexts.

Issuer examples in the form are starting points for discovery only; every example still requires your own registered client for the exact redirect URI above. A local development OP (for example a self-hosted identity server you run for testing) works the same way.

## What just happened, step by step[​](#what-just-happened-step-by-step "Direct link to What just happened, step by step")

1. **Discovery.** The tool fetched the authorization server’s metadata document and checked the issuer string, endpoints, code-flow support, and PKCE `S256` advertisement. Discovery is a lookup, not trust: the issuer value you typed is the trust anchor everything else is checked against.
2. **Redirect.** At sign-in the tool generated a PKCE verifier, `state`, and `nonce`, stored them only in this tab’s session storage, and sent your browser to the provider. You authenticated *there* — this page never sees a password.
3. **Code exchange.** Back on this page, the tool checked `state`, then exchanged the code directly with the token endpoint, presenting the PKCE verifier the redirect never carried.
4. **ID-token validation.** The tool fetched the provider’s JWKS, verified the ID token’s signature, and checked issuer, audience, times, and nonce. Only then did it display the claims as trusted — decoding without verifying would prove nothing. In OAuth-only mode there is no ID token, and correctly so: another party’s access token never proves who signed in to this page.
5. **UserInfo and sign-out.** UserInfo returned current claims for the same subject, and RP-initiated logout used the provider’s end-session endpoint. Tokens lived in page memory throughout; clearing local state erases them here without revoking them at the provider.

## Where browser-only login stops[​](#where-browser-only-login-stops "Direct link to Where browser-only login stops")

**SAML 2.0** deliberately has no equivalent here: its service provider is a server-side component that validates assertions and creates sessions, so a static page cannot safely play that role (see [SAML 2.0](/docs/identity-protocols/saml-2.md)). **WebAuthn passkeys** run their ceremony in the browser, but a relying-party server must issue challenges and verify assertions — with an IdP doing that work, the passkey is the IdP’s login method and the federation result still arrives here as an OIDC or SAML assertion. **Verifiable-credential wallets** can present proof to browser-side verifiers, but that presentation targets verifiers designed for wallet protocols ([verifiable credentials](/docs/identity-protocols/verifiable-credentials.md)), not a general sign-in button.

And the enduring caveat: “no backend” covers the *login*, not protected data. Any API this page calls must validate the access token and authorize every request server-side, and browser-held tokens are exposed to script running in the page — the custody tradeoffs (in-memory storage, rotating refresh tokens, XSS impact) are developed in [authentication flow patterns](/docs/authentication/flow-patterns.md), Pattern 3.

## Next[​](#next "Direct link to Next")

* [OpenID Connect: identity on top of OAuth 2.0](/docs/identity-protocols/openid-connect.md) — ID-token validation, UserInfo rules, assurance, logout mechanisms.
* [Hardening OAuth 2.0 deployments](/docs/identity-protocols/oauth-hardening.md) — discovery, pushed authorization requests, sender-constrained tokens, FAPI 2.0.
* [Authentication flow patterns](/docs/authentication/flow-patterns.md) — how this public-client pattern compares with backend sessions and token-vault designs.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [OpenID Connect Core 1.0 incorporating errata set 2](https://openid.net/specs/openid-connect-core-1_0.html)
* [OAuth 2.0 Security Best Current Practice — RFC 9700](https://datatracker.ietf.org/doc/html/rfc9700)
* [PKCE — RFC 7636](https://datatracker.ietf.org/doc/html/rfc7636)
