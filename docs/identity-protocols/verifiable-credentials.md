# Verifiable credentials and wallet protocols

A verifiable credential (VC) is a tamper-evident, signed statement — a driving licence attribute, a degree, an age-over-18 claim — issued once by an authoritative issuer, carried by its holder (usually in a wallet), and presented later to any verifier who trusts that issuer. The issuer need not be online, or even known to the verifier beforehand, at presentation time. That inversion of the federation sign-in shape is the entire point, and the source of both its privacy properties and its new failure modes.

*Audience: architects evaluating wallet-based identity, selective disclosure, or offline verification. Assumes: token and signature concepts from [the OAuth 2.0 framework](/docs/identity-protocols/oauth-2.md) and [cryptography in web systems](/docs/cryptography/overview.md); federation sign-in from [OpenID Connect](/docs/identity-protocols/openid-connect.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=identity-protocols/verifiable-credentials).

## The triangle: issuer, holder, verifier[​](#the-triangle-issuer-holder-verifier "Direct link to The triangle: issuer, holder, verifier")

The issuer signs once; the holder presents selectively; the verifier checks signature, binding, and status.

Three roles replace the identity provider (IdP)/service provider (SP) pair of federation sign-in. The **issuer** signs claims about a subject and delivers the credential. The **holder** keeps it in software (a wallet app holding the holder key) and decides what to present. The **verifier** checks — signature by a trusted issuer, credential type and validity, proof that the presenter is the holder, freshness for this verification session, and status (not revoked or suspended) — then makes its own authorization decision. No account exists at the verifier by default, and no sign-in redirect reaches the issuer.

Technically, a VC is a signed data structure: claims about a subject, an issuer signature over them, validity data, optional credential-type metadata, and a binding to the holder’s key (so a copied credential is useless without the holder’s private key). Holder and subject are usually the same person; the model permits them to differ (for example, a guardian’s wallet presenting a dependent’s credential) only where the credential type and verifier policy allow it — binding proves holder-key possession, while the claims name the subject. The W3C (World Wide Web Consortium) Verifiable Credentials Data Model 2.0 (Recommendation, May 2025) defines the vocabulary — `credentialSubject`, issuance/expiry fields, proof mechanisms including Data Integrity and JOSE (JSON Object Signing and Encryption)/COSE (CBOR Object Signing and Encryption) secured forms (JSON Web Signature (JWS) and COSE_Sign1 under the JOSE/COSE securing recommendation; CBOR is Concise Binary Object Representation). Private keys never leave the wallet; what travels is signed claims plus a presentation proof.

## Credential formats are not interchangeable[​](#credential-formats-are-not-interchangeable "Direct link to Credential formats are not interchangeable")

The model is format-agnostic, which means deployments must pick concretely:

* **SD-JWT VC** — credentials in the `dc+sd-jwt` form built on Selective Disclosure for JWTs (SD-JWT, RFC 9901, November 2025): an issuer-signed JWT (JSON Web Token) in which selected claims are replaced by salted digests, plus a credential-type claim (`vct`) and optional holder-key binding (`cnf`). The SD-JWT VC formatting specification (`draft-ietf-oauth-sd-jwt-vc`) was in the RFC Editor queue as of December 2026 — still a draft to cite with its revision, not an RFC. Selective disclosure is built in: the holder reveals chosen claims as separate disclosures the verifier recomputes against the signed digests.
* **ISO mobile documents (ISO/IEC 18013-5, “mdoc”)** — the CBOR (Concise Binary Object Representation)-based mobile driving licence family: issuer-signed mobile security objects over namespaced data elements, retrieved from the holder’s device with device-signed session proofs. Optional, not mandatory, for SD-JWT deployments — and mandatory in profiles that start from the licence ecosystem.
* **W3C VC JSON-LD forms** — the data-model-native serialization secured with Data Integrity proofs or JOSE/COSE envelopes. Legible to linked-data tooling; not the form high-assurance wallet profiles standardize on.

Picking a format is picking a verifier ecosystem: a verifier accepts the formats its trust and tooling support, and a wallet interoperates by implementing the overlap. Profiles exist to collapse this choice (next section).

## Issuance and presentation protocols: OpenID4VCI and OpenID4VP[​](#issuance-and-presentation-protocols-openid4vci-and-openid4vp "Direct link to Issuance and presentation protocols: OpenID4VCI and OpenID4VP")

The OpenID Foundation’s wallet protocols move credentials over OAuth 2.0 plumbing, with two Final Specifications in 2025:

* **OpenID for Verifiable Credential Issuance 1.0 (OpenID4VCI, Final September 2025)** — the wallet, acting as an OAuth client, obtains credentials from a credential issuer (which may also be the authorization server). Flow: credential offer (link or quick-response (QR) code carrying the offer), wallet authorization (authorization code flow in the high-assurance profile), proof of possession of the holder key, credential endpoint request, credential delivered bound to that key. Issuer metadata advertises credential configurations, formats, and proof requirements.
* **OpenID for Verifiable Presentations 1.0 (OpenID4VP, Final July 2025)** — the verifier requests a presentation: a query (DCQL, Digital Credentials Query Language) naming the credential types and claims it needs. The wallet selects matching credentials, derives a presentation disclosing only requested claims, binds it with a key-binding proof over the verifier’s nonce (and audience), and returns it — direct POST to the verifier, encrypted response in the profile, or the wallet-mediated Digital Credentials API path now standardized at W3C.
* **Self-Issued OpenID Provider v2 (SIOPv2)** — the wallet acting as its own OpenID Provider (OP) with a self-issued ID token (see [OpenID Connect](/docs/identity-protocols/openid-connect.md#discovery-and-keys-the-ops-public-contract)) for pseudonymous authentication without an issuer account. Unlike OpenID4VP presentation (issuer-signed credentials shown to a verifier), SIOPv2 authenticates the wallet itself — no third-party issuer claim is involved. Still at Implementer’s Draft status relative to the two finals above; do not design greenfield systems on it without checking current status.

The **High Assurance Interoperability Profile (HAIP) 1.0 (Final, December 2025)** narrows all of the above to one interoperable choice set: SD-JWT VC or mdoc credentials, ES256 signatures, authorization code flow with PKCE (Proof Key for Code Exchange), pushed authorization requests, and Demonstrating Proof of Possession (DPoP) at issuance, DCQL queries, signed presentation requests identifying verifiers by certificate hash, encrypted responses, and Token Status List for revocation. If an ecosystem (notably the European Union Digital Identity Wallet programme) mandates a profile, it will look like HAIP: the value is that wallets and verifiers stop negotiating every option point bilaterally. HAIP conformance is now testable — the OpenID Foundation completed OpenID4VP/OpenID4VCI conformance suites with HAIP self-certification in 2026 — which is the practical meaning of “the interoperable profile” for procurement.

## Selective disclosure: powerful within limits[​](#selective-disclosure-powerful-within-limits "Direct link to Selective disclosure: powerful within limits")

Selective disclosure lets a holder prove “over 18” without presenting name, address, and document number — where the issuer attests the derived predicate itself, or the disclosed birth-date claim lets the verifier derive it. The mechanics are digest-based (SD-JWT) or element-based (mdoc): undisclosed values are replaced by salted hashes or left in unrevealed issuer-signed elements, so the verifier learns exactly the disclosed claims and nothing else from the credential content.

The limits are equally structural:

* **Presented values are learned permanently.** Disclosure minimizes, but every verifier sees the claims shown and can log or correlate them.
* **Correlation survives minimization.** Reusing one credential across verifiers links those presentations through the issuer signature, disclosed identifiers, credential-type metadata, and status-check patterns — unless credentials are issued in batches or singly for unlinkability (fresh credential instances per presentation), at issuance cost. Salted digests stop *guessing* undisclosed values; they do not make presentations unlinkable by themselves.
* **Holder binding fights sharing, deliberately.** The `cnf` holder key plus a presentation-time key-binding JWT (fresh nonce, audience = verifier) makes a copied credential non-presentable. The cost: key loss means credential loss until reissuance, and wallet custody becomes a consumer-security problem of the first order.

## Status and revocation without calling the issuer[​](#status-and-revocation-without-calling-the-issuer "Direct link to Status and revocation without calling the issuer")

A signed credential that cannot be revoked is a permanent liability; one whose every check phones home destroys the privacy model. The working compromise is a **status list**: the issuer publishes a signed bitstring (Token Status List, Internet Engineering Task Force (IETF) draft in the RFC Editor queue as of December 2026; HAIP pins an earlier draft revision, so implementers must match the profile’s pinned revision, not the newest draft) sufficiently large that individual credentials occupy bit positions. Revocation or suspension is effected by setting the credential’s bit and publishing a newly signed list; the credential’s status reference carries its list location and index, and the verifier downloads the whole list (within its freshness validity) and checks that index locally. Fetching the list avoids per-credential phone-home; each credential gets a unique, unpredictable status index so the list lookup itself does not become a correlation handle for the verifier; the list host can still observe fetch timing and volume, which is why fetches are whole-list and cacheable rather than per-presentation queries. Verifiers that skip status checks accept revoked credentials knowingly — policy, not cryptography, decides whether that is tolerable.

## Trust anchoring: a valid signature is not a trusted issuer[​](#trust-anchoring-a-valid-signature-is-not-a-trusted-issuer "Direct link to Trust anchoring: a valid signature is not a trusted issuer")

Establishing that trust is setup the verifier must do in advance; presentation-time non-contact with the issuer does not waive it. Presentation verification answers “did issuer key K sign this?” — deployment must also answer “should K be trusted for this claim type, here?” Mechanisms in use: X.509 chains in credential and request certificates (HAIP’s verifier identification and wallet attestation use certificate hashes), trusted lists published by governance frameworks, and decentralized identifiers (DIDs, W3C) whose resolution and governance vary by DID method. Treat DID resolution as a key-discovery mechanism with method-specific trust, never as trust itself: resolving an identifier tells you which key it claims now, not whether that identity was entitled to issue licences. Governance — who may issue what, under which certification — is the layer cryptography cannot supply, and skipping it produces perfectly signed nonsense accepted by perfectly correct verifiers.

## Passkeys authenticate; they do not federate[​](#passkeys-authenticate-they-do-not-federate "Direct link to Passkeys authenticate; they do not federate")

WebAuthn (the Web Authentication API; W3C Recommendation, Level 3, August 2026) is the other credential technology readers meet alongside VCs, and the boundary is worth stating exactly. A WebAuthn credential is created for one relying party identifier (RP ID — the registrable domain scope the browser enforces); authentication produces an assertion *for that RP*, with origin binding enforced by the browser and authenticator. That makes passkeys a superb phishing-resistant way to authenticate *to* an IdP or application — after which OIDC/SAML federation asserts the outcome elsewhere, exactly as with a password or smart card.

A passkey is not a verifiable credential: it carries no third-party-issued claims (it is not “the government says Alice is over 18”), it cannot be selectively disclosed to arbitrary verifiers, and its RP-ID scoping forbids transplanting assertions across parties. Level 3’s additions (conditional mediation/autofill, backup-eligibility and backup-state flags distinguishing synced passkeys from device-bound credentials, related-origin requests across a party’s own domains, credential signals) improve the authentication ceremony at scale; they do not change the federation boundary. Design rule: passkeys *inside* the IdP login; VCs *across* organizational boundaries without live issuer involvement; OIDC/SAML when a live IdP relationship already exists.

## Choosing wallet presentation over federation sign-in[​](#choosing-wallet-presentation-over-federation-sign-in "Direct link to Choosing wallet presentation over federation sign-in")

Reach for VCs when at least two hold: verification must work without contacting the issuer (offline, cross-ecosystem, or at presentation scale); the holder must disclose fewer claims than an account profile contains; multiple independent issuers’ attributes must combine (licence + degree + employer) without accounts at each; or a governance framework (a national or sectoral wallet programme) already mandates the formats and trust lists. Reach for OIDC/SAML when a live IdP relationship exists, sessions and account recovery matter, attributes must stay current, and “the issuer is online anyway” — which is most first-party sign-in. Hybrid designs are normal: OIDC for the app session, VC presentation for the one regulated attribute.

## Failure modes[​](#failure-modes "Direct link to Failure modes")

* **Signature-only verification** — accepting any well-signed credential without type, trust-anchor, holder-binding, freshness, and status checks. Counter: the full verifier checklist, with trust anchoring as policy.
* **Over-requesting claims** — verifiers demanding full identity documents to check one attribute. Counter: DCQL queries scoped to the actual decision; data-minimization is the verifier’s design duty, not the holder’s refusal burden.
* **Correlation by reuse** — one long-lived credential presented everywhere. Counter: batch/single-presentation issuance where unlinkability is a requirement, pairwise subject identifiers, unique status indices.
* **Wallet custody collapse** — lost device, lost key, unrecoverable credentials (and the phished reissuance path that replaces them). Counter: recovery designed as reissuance by issuers, with the same identity proofing as original issuance.
* **Draft-revision drift** — implementing the newest SD-JWT VC/status-list drafts while the mandated profile pins older revisions. Counter: implement the profile’s pinned revisions; verify against conformance suites.
* **Confusing passkeys with presentation** — expecting WebAuthn assertions to satisfy third-party verifiers. Counter: the boundary above; passkey ceremonies terminate at their RP.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Credential format and profile pinned (HAIP or ecosystem equivalent) with revisions recorded; conformance suites run for wallet, issuer, and verifier roles.
* Issuer trust anchoring decided per claim type (chains, trusted lists, governance) — signature validity never accepted as trust.
* Verifier checks complete: signature, type/`vct`, validity window, holder key binding with fresh nonce and audience, status list current within its freshness bound.
* Queries minimized to the decision at hand; disclosed claims logged under the same retention rules as any personal data.
* Wallet key custody, backup, and reissuance paths designed and proofed like account recovery.
* Status-list fetching authenticated, cached within validity windows, and privacy-reviewed (fetches must not become per-presentation phone-home).
* Passkeys used for RP authentication inside IdPs/apps; VCs reserved for cross-party, issuer-offline presentation.

## Next[​](#next "Direct link to Next")

* Return to [identity delegation and federation overview](/docs/identity-protocols/overview.md) for the four-jobs map this model completes.
* For the live-IdP alternative presentation agents often combine with wallets, revisit [OpenID Connect](/docs/identity-protocols/openid-connect.md).

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [W3C Verifiable Credentials Data Model 2.0](https://www.w3.org/TR/vc-data-model-2.0/) · [Securing VCs using JOSE and COSE](https://www.w3.org/TR/vc-jose-cose/)
* [Selective Disclosure for JWTs — RFC 9901](https://datatracker.ietf.org/doc/html/rfc9901) · [SD-JWT VC — draft-ietf-oauth-sd-jwt-vc](https://datatracker.ietf.org/doc/draft-ietf-oauth-sd-jwt-vc/)
* [OpenID4VCI 1.0 (Final)](https://openid.net/specs/openid-4-verifiable-credential-issuance-1_0-final.html) · [OpenID4VP 1.0 (Final)](https://openid.net/specs/openid-4-verifiable-presentations-1_0.html) · [HAIP 1.0 (Final)](https://openid.net/specs/openid4vc-high-assurance-interoperability-profile-1_0-final.html)
* [WebAuthn Level 3 — W3C Recommendation](https://www.w3.org/TR/webauthn-3/)
* [ISO/IEC 18013-5 — mobile driving licence and mdoc](https://www.iso.org/standard/69084.html)
