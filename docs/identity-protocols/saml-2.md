# SAML 2.0: assertions, bindings, and federation

Security Assertion Markup Language (SAML) 2.0 is the incumbent enterprise federation protocol: an identity provider (IdP) authenticates a principal and issues a signed XML (Extensible Markup Language) assertion that a service provider (SP) consumes to establish a local session. SAML predates OAuth 2.0 (Open Authorization)’s web dominance, remains the required single sign-on (SSO) method in many enterprise and institutional federations, and fails in characteristically XML-shaped ways. Lesson from two decades of incidents: SAML security lives or dies in response validation, not in the happy-path flow.

*Audience: engineers integrating an SP with an IdP, operating a federation, or assessing a SAML implementation. Assumes: OIDC concepts from [OpenID Connect](/docs/identity-protocols/openid-connect.md) for comparison; signature concepts from [cryptography in web systems](/docs/cryptography/overview.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/saml-2).

## Model: principals, assertions, and parties[​](#model-principals-assertions-and-parties "Direct link to Model: principals, assertions, and parties")

Three roles suffice for the browser case: the **principal** (the user, in a browser), the **IdP** (authenticates the principal, issues assertions), and the **SP** (the application granting the local session). Each party has an **entityID**, a Uniform Resource Identifier (URI) that names it in metadata and assertions; entityIDs are identifiers, not necessarily fetchable URLs.

The assertion is the security object. A SAML assertion contains:

* **Subject** — who the assertion is about, usually a `NameID` (name identifier; see formats below) plus subject-confirmation data binding the assertion to its delivery (a bearer confirmation — possession of the assertion within its conditions suffices — naming the recipient endpoint and validity window is the browser norm).

* **Conditions** — validity constraints the SP must enforce: `NotBefore`/`NotOnOrAfter` time window, `AudienceRestriction` (the SP entityID), and optionally `OneTimeUse` or `ProxyRestriction` (limiting re-assertion to a bounded set of service providers).

* **Statements** — what is asserted:

  <!-- -->

  * *Authentication statement* — that authentication occurred, when (`AuthnInstant`, `SessionIndex`, `SessionNotOnOrAfter`), and how (`AuthnContext`: a class reference such as a password, smart-card, or multi-factor class, plus the methods used). This is SAML’s counterpart to an ID token’s `auth_time`/`acr`/`amr` — comparable, not identical.
  * *Attribute statement* — name/value attributes released by the IdP (mail, group memberships, entitlements), governed by the IdP’s release policy and the SP’s expectations. Attributes are the usual authorization inputs; they are not permissions until the SP authorizes with them.
  * *Authorization decision statement* — a legacy assert-or-deny about a resource/action. Rarely used in web SSO; applications decide authorization themselves.

Messages carrying assertions travel inside protocol messages (`Response`, `LogoutRequest`, and others). The SAML family is organized as **core schemas, protocols, bindings, profiles, and metadata** — the profile picks the message sequence, the binding picks the transport encoding. Read a peer’s support by profile and binding, never by “SAML supported” alone.

## The Web Browser SSO profile[​](#the-web-browser-sso-profile "Direct link to The Web Browser SSO profile")

The dominant profile is Web Browser SSO. Service-provider-initiated flow (the browser asks the SP for a protected page):

The request rides the redirect binding; the signed response rides the POST binding to the Assertion Consumer Service.

1. The SP, seeing no local session, redirects the browser to the IdP’s Single Sign-On service (HTTP Redirect binding) with an `AuthnRequest` (carrying the SP entityID, the requested NameID format policy, the assertion consumer service (ACS) endpoint index, and a unique request `ID`), plus an opaque `RelayState` remembering the target URL.
2. The IdP authenticates the principal (existing IdP session or fresh login, possibly with requested authentication context), builds a `Response` containing one or more assertions, signed as the profile requires for the binding in use (see [signing and encryption](#signing-encryption-and-algorithm-discipline)), and returns it through the browser to the SP’s ACS endpoint, echoing `RelayState`.
3. The SP validates the response (checklist below), maps `NameID`/attributes to a local account, creates the SP session, and redirects to the `RelayState` target.

**IdP-initiated (unsolicited) SSO** skips step 1: the IdP posts a `Response` directly to an SP endpoint, so there is no request `ID` to match in `InResponseTo`. It exists for portal/bookmark deployments. It is valid SAML, but the SP loses caller-intent binding, so destination, audience, freshness, and signature validation carry the entire security load; `RelayState` in unsolicited responses is attacker-controllable and must never be treated as a trusted return address (validate it as an open-redirect surface).

## Bindings: how messages ride HTTP[​](#bindings-how-messages-ride-http "Direct link to Bindings: how messages ride HTTP")

Front channel means the message travels through the browser; back channel means direct server-to-server communication.

| Binding                  | Typical use                                                        | Encoding                                                                                                                                                                       | Character                                                                                     |
| ------------------------ | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| **HTTP Redirect**        | Requests (`AuthnRequest`, logout requests)                         | XML DEFLATE-compressed, Base64-encoded, carried in the query string; optional detached signature over the query parameters (`SigAlg`, `Signature`)                             | URL-length limits apply; signed query parameters must be reconstructed byte-exactly to verify |
| **HTTP POST**            | Responses (the usual `Response` delivery)                          | XML carried in an auto-submitted HTML form field (`SAMLResponse`); enveloped XML Signature inside the document                                                                 | No redirected-URL exposure; the document itself is the security object                        |
| **HTTP-POST SimpleSign** | Responses where enveloped signing is impractical                   | Detached signature over the POST fields, in the style of the redirect binding’s signature                                                                                      | Simpler than enveloped XML Signature; signature covers fields, not a canonicalized node       |
| **HTTP Artifact**        | Responses needing a back channel                                   | Browser carries only a short artifact handle; SP dereferences it at the IdP’s Artifact Resolution Service over SOAP (Simple Object Access Protocol) with mutual authentication | Keeps assertions off the browser path entirely; both parties must operate the SOAP endpoint   |
| **SOAP**                 | Back-channel protocols (artifact resolution, attribute query, ECP) | XML envelope over HTTP                                                                                                                                                         | Server-to-server; TLS and message security apply                                              |

Two consequences recur in real deployments. First, response binding choice changes the threat surface: POST and SimpleSign expose the full assertion to the browser channel (signature-protected, but readable — including attributes the user’s own browser can inspect), while Artifact keeps assertion content server-to-server, at the cost of endpoint complexity. Second, redirect-binding signature verification is over the *raw query string as received*; proxies that re-encode or reorder parameters break verification in ways that tempt operators to disable it. Preserve the raw query for verification, or do not sign on redirect.

Non-browser clients use the **Enhanced Client/Proxy (ECP) profile**, where a trusted client agent speaks SOAP with PAOS headers (the Profile for Authentication: the SP Assertion Consumer Service binding). It is historically niche; most API clients use OAuth 2.0 through a bridge instead (see [bridging and migration](#bridging-and-migration)).

## Metadata and federation trust[​](#metadata-and-federation-trust "Direct link to Metadata and federation trust")

Parties do not configure each other by pasted snippets in a federation; they exchange **metadata**, an XML document per entity (`EntityDescriptor`) listing:

* roles and their endpoints per binding (IdP Single Sign-On service, SP Assertion Consumer Service indexed by binding and URL);
* signing and encryption certificates (`KeyDescriptor` elements);
* supported NameID formats, organization and contact data, and (for SPs) the ACS endpoints assertions may be delivered to.

Metadata may itself be signed. Bilateral exchange (upload this file, pin that certificate) works for a handful of partners and collapses at federation scale, which is why federations publish **signed metadata aggregates**: a federation operator signs one document containing every member’s `EntityDescriptor`. Trust then rests on the aggregate signature plus exact entityID matching. Operational rules learned the hard way:

* **Pin entityIDs, not URLs.** Endpoints change; entityIDs are the identity. Validate `Issuer` in messages against the expected entityID from trusted metadata.
* **Plan key rollover.** Metadata rotation with overlapping validity (old and new signing keys published together) is the only non-disruptive path. An SP that hard-codes a single IdP certificate will break — or worse, tempt an operator to disable validation — at the first rotation.
* **Expire and refresh.** Aggregates carry validity windows. Serving stale metadata past signing-key expiry silently extends trust in keys the IdP may have retired after compromise.

This is the same trust problem OpenID Federation solves for OIDC ([OpenID Connect](/docs/identity-protocols/openid-connect.md#federating-providers-openid-federation)) with chains of signed JWTs instead of signed aggregates. Neither mechanism is “more secure” in the abstract; both fail identically when the trust anchor is fetched from an attacker-chosen location.

## Signing, encryption, and algorithm discipline[​](#signing-encryption-and-algorithm-discipline "Direct link to Signing, encryption, and algorithm discipline")

SAML offers two independent protections, often confused:

* **Signing** (XML Signature enveloped in the message) provides origin authentication and integrity. In the Web Browser SSO profile over HTTP POST, the `Response` or the `Assertion`(s) must be signed; many deployments sign both. Where `EncryptedAssertion` uses CBC (cipher block chaining) mode XML Encryption without integrity protection, the surrounding `Response` should be signed so the ciphertext is integrity-protected (approved SAML errata guidance).
* **Encryption** (`EncryptedAssertion`, encrypted NameIDs/attributes) provides confidentiality toward the intended SP, using the SP key published in metadata. Encryption does not authenticate the sender — anyone can encrypt to a public key — so encrypted-but-unsigned content is forgeable. Sign *and*, where attribute confidentiality in the browser channel matters, encrypt.

Algorithm floor for new integrations, regardless of peer tolerance: RSA/ECDSA with SHA-256 or stronger for signatures and digests (SHA-1 signatures are disallowed by current cryptographic policy such as NIST Special Publication 800-131A), and modern key-transport/content-encryption algorithms from maintained libraries. The XML stack’s flexibility is the risk: accept an explicit allowlist rather than whatever the document offers. Certificates validating these signatures go through the same trust discipline as TLS certificates — chain, identity, validity — developed for X.509 in [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md); SAML’s usual shortcut is “certificate came from metadata,” which is only as strong as the metadata channel.

## Validate the response: the checklist that prevents bypasses[​](#validate-the-response-the-checklist-that-prevents-bypasses "Direct link to Validate the response: the checklist that prevents bypasses")

Most SAML authentication bypasses in the wild are validation omissions in otherwise-signed flows. A conforming SP, in order:

1. **Parse defensively, once.** Disable DTD (document type definition) processing and external entities (XXE), reject documents with unexpected structure, and schema-validate against *local, trusted* schemas before any security decision. Use one maintained library and one parse: signature verification and assertion consumption must operate on the *same* document tree.
2. **Verify the signature over the consumed node.** Establish the signing key from trusted metadata — never trust a key merely because the document presents it in `KeyInfo`. Confirm the signature’s `Reference` actually resolves to the assertion (or response) the SP is about to consume, the digest matches, and the signature validates. Reject duplicate element IDs and multiple-assertion ambiguity: if the signed assertion and the read assertion can differ, wrapping attacks win (below).
3. **Check the message envelope.** `Issuer` equals the expected IdP entityID; `Destination` (when present) equals the ACS URL actually receiving the POST; `InResponseTo`, for SP-initiated flow, equals the outstanding `AuthnRequest` ID, and unsolicited responses are accepted only if the deployment intentionally enables IdP-initiated SSO.
4. **Check the assertion conditions.** `AudienceRestriction` contains the SP entityID; `NotBefore`/`NotOnOrAfter` hold (with small, bounded clock-skew allowance — minutes, not hours); subject confirmation `Recipient` equals the ACS URL and `NotOnOrAfter` holds; `OneTimeUse` assertions are consumed once, with assertion IDs tracked until expiry to defeat replay inside the validity window.
5. **Map identity deliberately.** Interpret `NameID` per its format (below). Persistent NameIDs map stably to local accounts; transient NameIDs are per-session pseudonyms that must be paired with an account-linking rule, never treated as durable keys. Attributes are taken from the validated assertion only, released per IdP policy you have agreed — not every attribute the IdP *can* send.
6. **Establish the session with SAML’s limits in mind.** Honor `SessionNotOnOrAfter`; remember that SAML has no token to introspect later — session lifetime, logout propagation (single logout, below), and re-authentication policy are SP-side decisions.

XML Signature Wrapping (XSW)

The signature-wrapping class exploits a gap between “the node that was signed” and “the node the application reads”: an attacker relocates the legitimately signed assertion and injects a forged one where the SP expects it. Signature verification passes over the moved original; business logic consumes the forgery. Parser disagreements — different components (or libraries) canonicalizing or selecting nodes differently — have produced critical bypasses as recently as 2025 in widely used SAML stacks. Defenses are the checklist above, structurally: schema-validate first, take keys from trusted metadata rather than the document, verify that the `Reference` resolves to the exact node consumed, reject duplicate IDs, and never select assertion nodes by loose tag search on an unvalidated tree. See the [OWASP SAML Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SAML_Security_Cheat_Sheet.html) for the operational version.

## NameID formats and attribute release[​](#nameid-formats-and-attribute-release "Direct link to NameID formats and attribute release")

The `NameID`’s `Format` declares how to interpret the value; misreading formats is both an interop and a security bug:

| Format                               | Meaning                                                           | Account-mapping implication                                                                                                                                           |
| ------------------------------------ | ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `persistent`                         | Opaque, per SP–principal pair, stable over time, never reassigned | The durable mapping key — SAML’s equivalent of a pairwise `sub`                                                                                                       |
| `transient`                          | Opaque, unique per authentication                                 | Pseudonymous per login; needs a separate linking assertion/attribute to find the account                                                                              |
| `emailAddress`                       | The value purports to be an email address                         | Identifies only as strongly as the IdP’s guarantee; do not auto-link local accounts on it without verified-address policy (the OIDC `email` lesson applies unchanged) |
| `unspecified` / `encrypted` variants | Peer-defined, or confidentiality-protected                        | Interoperability depends on the bilateral agreement; encrypted NameIDs must be decrypted with the SP key and still signature-validated in context                     |

Attribute release is bilateral policy: the IdP decides what to send, the SP decides what to require. Production failure mode is the inverse pair — an SP demanding attributes the IdP will not release to it (login works, provisioning fails), or consuming `mail`/group attributes without checking they came from the validated assertion of the expected IdP.

## Single logout (SLO)[​](#single-logout-slo "Direct link to Single logout (SLO)")

The Single Logout profile propagates logout with `LogoutRequest`/`LogoutResponse` messages (`NameID` plus `SessionIndex` identifying sessions), over redirect or POST bindings (front channel, classically via the browser) or SOAP (back channel). Reality check shared with OIDC front-channel logout: browser-mediated SLO reaches only living browser sessions, IdP-initiated logout cannot enumerate every SP session an SP created outside SAML’s view, and already-established SP sessions survive SLO failures. Design SP session lifetimes and re-authentication (`ForceAuthn` — require fresh authentication — and `IsPassive` — fail rather than prompt when no session exists — in the SP’s request) as the enforcement mechanism; treat SLO as propagation, not proof.

## Mapping SAML to OIDC — with the seams showing[​](#mapping-saml-to-oidc--with-the-seams-showing "Direct link to Mapping SAML to OIDC — with the seams showing")

| SAML concept                         | Closest OIDC/OAuth concept                         | Where the equivalence breaks                                                                                                                             |
| ------------------------------------ | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| IdP                                  | OP                                                 | SAML IdPs are often attribute authorities too; OIDC splits claims across ID token/UserInfo                                                               |
| SP                                   | RP                                                 | An SP is also the protected application; an RP is usually the client of a separate API                                                                   |
| Assertion (authentication statement) | ID token                                           | Assertion travels SP-directed inside a `Response`; no separate access-token artifact exists in the profile                                               |
| `AuthnRequest`                       | Authorization request                              | No PKCE (Proof Key for Code Exchange), no scopes, no token endpoint; message transports differ (bindings vs redirects + direct calls)                    |
| ACS endpoint                         | `redirect_uri` (approximately)                     | ACS is metadata-selected by index/binding; SAML `RelayState` is not OAuth `state` — it is a return target, not a CSRF (cross-site request forgery) token |
| `NameID` persistent/transient        | Pairwise `sub` (closest analog)                    | Transient has no `sub` equivalent (per-session pseudonym); formats must be negotiated in metadata                                                        |
| `AuthnContext` class/methods         | `acr`/`amr`                                        | Value vocabularies differ per ecosystem; no registry translation exists                                                                                  |
| Attribute statement                  | Claims (ID token + UserInfo)                       | SAML attributes ship inside the assertion by default; OIDC minimizes ID-token claims and fetches the rest                                                |
| Metadata aggregate                   | Discovery + JWKS (JSON Web Key Set) (+ federation) | Trust mechanics differ (signed XML aggregate vs discovery/JWKS pinning); neither substitutes for the other                                               |
| SLO profile                          | OIDC logout specifications                         | SAML SLO is one profile with several bindings; OIDC splits initiation and four propagation mechanisms                                                    |

The row that matters most operationally: **SAML has no access token for APIs in its core browser profile.** An SP session is not an OAuth grant; translating a SAML login into “therefore call APIs with this assertion” invents a delegation protocol SAML does not define.

## Bridging and migration[​](#bridging-and-migration "Direct link to Bridging and migration")

Deployments commonly need both worlds — a SAML IdP fronting browser apps, APIs expecting OAuth/OIDC. Honest patterns:

* **Dual-stack IdP.** The same IdP speaks SAML to SPs and OIDC to RPs/APIs. Account identity must still be reconciled: a SAML `persistent` NameID and an OIDC (`iss`, `sub`) are different keys for the same person until the operator maps them. Migration that changes the stable identifier orphans every local account binding.
* **SAML SP with local session, OAuth for APIs.** The browser app uses SAML SSO; its backend obtains API tokens through its own OAuth client credentials (the service acting for itself) or an on-behalf-of token exchange (the service acting for the signed-in user; see [token exchange](/docs/identity-protocols/delegated-flows.md#token-exchange-delegation-without-impersonation)). The SAML assertion itself is never presented to APIs.
* **Assertion grants at the boundary.** OAuth assertion grants let a client present a SAML assertion (RFC 7522) or JWT (RFC 7523) to obtain OAuth tokens — a standardized bridge where the authorization server (AS) validates the assertion. It transfers trust deliberately instead of inventing a translation layer.
* **Migration SAML → OIDC.** Preserve the stable subject mapping (persistent NameID value becomes the basis for (`iss`, `sub`) linking or a pairwise derivation), re-release attributes as claims with explicit consent/policy, re-implement logout propagation per OIDC mechanisms, and keep SAML SPs running during transition. Attribute-by-attribute cutover without identifier continuity is the classic failed migration.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* SP and IdP entityIDs, endpoints, and certificates exchanged as signed metadata (or federation aggregate); rollover tested with overlapping keys.
* Response validation implemented as the six-step checklist above, in a maintained library, with DTDs disabled and an explicit signature-algorithm allowlist (SHA-256 or stronger).
* Signing keys taken from trusted metadata; signed node proven to be the consumed node; duplicate IDs and wrapping shapes rejected by construction and tested.
* Conditions enforced: audience, destination/recipient, time window with bounded skew, `InResponseTo` for SP-initiated flow, one-time-use/replay tracking.
* NameID format interpreted per metadata agreement; account linking never based on unverified email-shaped values.
* Attribute requirements agreed with the IdP and tested (`mail`, group, entitlement) — absence handled as designed behavior, not a crash.
* SLO implemented where required, with SP session lifetimes as the real enforcement bound.
* If APIs are involved, a deliberate bridge (dual-stack IdP or assertion grant) — never SAML assertions presented as API tokens.

## Next[​](#next "Direct link to Next")

* Continue to [provisioning with SCIM](/docs/identity-protocols/provisioning-scim.md) for the account lifecycle SAML SSO assumes but does not provide.
* For the OIDC mechanisms SAML is compared against above, revisit [OpenID Connect](/docs/identity-protocols/openid-connect.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [SAML v2.0 Core, Bindings, Profiles, and Metadata — OASIS Standard](https://www.oasis-open.org/standard/saml) (including approved errata)
* [SAML Technical Overview 2.0 — OASIS](https://docs.oasis-open.org/security/saml/Post2.0/sstc-saml-tech-overview-2.0.html)
* [OWASP SAML Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SAML_Security_Cheat_Sheet.html)
* [Secure SAML Validation to Prevent XML Signature Wrapping Attacks](https://arxiv.org/abs/1401.7483)
* [SAML assertion grant — RFC 7522](https://datatracker.ietf.org/doc/html/rfc7522)
