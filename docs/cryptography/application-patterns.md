# Application cryptography patterns

Most applications should compose established protocols and high-level library operations, not design new cryptography. This guide maps common application needs to practical patterns and the operational decisions that make them safe.

*Audience: engineers applying cryptography in running systems. Assumes: the mechanism catalogue in [Choosing cryptographic algorithms](/docs/cryptography/algorithms.md); this guide composes those mechanisms into patterns.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/application-patterns).

| Application need                                                 | Starting pattern                                                                                                               |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Browser ↔ server or service ↔ service transport                  | TLS with correct certificate validation                                                                                        |
| Store a user's password                                          | Argon2id or another policy-approved dedicated password hash                                                                    |
| Protect an application field at rest                             | AEAD with unique nonces and context-bound associated data                                                                      |
| Encrypt many records without exposing a master key               | Envelope encryption with data keys and a KMS (key management service)/HSM (hardware security module)-backed key-encryption key |
| Authenticate a message inside one trust domain                   | HMAC with a purpose-specific shared key                                                                                        |
| Let other parties verify a message without shared signing rights | Digital signatures                                                                                                             |
| Issue a portable API credential                                  | A signed token with strict validation and an explicit theft/revocation model                                                   |
| Encrypt to a recipient's public key                              | Reviewed hybrid encryption such as HPKE                                                                                        |
| Create a session ID, reset token, or verification code           | CSPRNG output with sufficient entropy and a bounded lifetime                                                                   |

These are starting points, not universal recipes. Regulatory policy, interoperability, hardware support, and the threat model can change the selected suite. For construction- and parameter-level choices, see [choosing cryptographic algorithms](/docs/cryptography/algorithms.md).

## Generate random secrets correctly[​](#generate-random-secrets-correctly "Direct link to Generate random secrets correctly")

Use the operating system or platform CSPRNG through a cryptographic library. Treat this as a fixed rule, not a menu: applications should not select or implement a DRBG algorithm; choosing one is module-design work, covered in [random values](/docs/cryptography/algorithms.md#random-values). Do not use timestamps, UUID version 4, `Math.random()`, or predictable identifiers as a substitute merely because their output looks random.

For bearer secrets such as password-reset tokens or session identifiers:

1. generate at least 128 bits of cryptographic randomness—256 bits is a common convenient choice;
2. encode the bytes with a URL-safe encoding when needed;
3. transmit them only through protected channels;
4. store only a keyed or unkeyed digest on the server when the token is a one-way lookup credential and the design supports it;
5. give the token a narrow audience, single use where appropriate, and short expiry; and
6. revoke it after use, reset, or suspected compromise.

A digest alone does not protect a low-entropy verification code from offline guessing. Short numeric codes need online attempt limits, short lifetimes, binding to the intended transaction, and often a server-held secret in the verification design.

## Pattern 1: Protect transport with TLS[​](#pattern-1-protect-transport-with-tls "Direct link to Pattern 1: Protect transport with TLS")

Use TLS for browser ↔ backend and service ↔ service connections rather than inventing message-level transport encryption.

A sound deployment includes:

* current protocol and cipher policy supported by the serving platform;
* correct certificate issuance, hostname validation, renewal, and chain configuration;
* HTTPS redirects and HSTS for web origins, with subdomains/preload considered deliberately;
* secure handling of redirects so credentials are not forwarded to another origin;
* certificate or workload identity verification on both sides when mutual TLS is required.

TLS protects a connection between endpoints. It does not protect plaintext after termination, authorize an operation, or make an internal service trustworthy merely because it presents a certificate.

For X.509 fields, CSRs, SANs, trust anchors, and certificate-chain testing, see [Certificates & PKI](/docs/cryptography/certificates-and-pki/foundations.md) and [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md).

If TLS terminates at a proxy, define the trusted proxy boundary and protect the remaining network path. Do not let forwarded headers from untrusted clients redefine the public origin or security policy. See [reverse proxies](/docs/networking/reverse-proxies.md) for termination modes, forwarding context, and the proxy's traffic-routing responsibilities.

## Pattern 2: Store passwords with a password-hashing function[​](#pattern-2-store-passwords-with-a-password-hashing-function "Direct link to Pattern 2: Store passwords with a password-hashing function")

Use a dedicated password-hashing API. Argon2id is a common default for new systems; scrypt, bcrypt, or PBKDF2 may be required by platform or compliance constraints. See [key derivation and password hashing](/docs/cryptography/algorithms.md#key-derivation-and-password-hashing) for the selection boundaries.

A password hash record normally contains:

* the algorithm and parameter version;
* a unique random salt;
* the cost parameters; and
* the derived output.

The salt is unique per password and stored in the record; it is not secret. Its purpose is distinct from the optional pepper below: uniqueness makes identical passwords produce different verifiers and defeats precomputed tables across users.

Let the library encode and verify this record rather than concatenating fields yourself. Tune cost against current guidance and your own authentication latency and denial-of-service budget, then retune as hardware and policy change. After a successful password verification, rehash when the stored algorithm or parameters no longer meet current policy.

An optional **pepper** is an additional server-side secret applied through a defined library/protocol approach. It must be stored separately from the password database and have its own rotation and recovery plan. A pepper is not a substitute for a strong password hash or a unique salt.

Password hashing is only one layer. Also use breached-password screening, rate limiting, abuse detection, secure recovery, and phishing-resistant MFA where the risk justifies it. Logging a plaintext password or reset token can bypass every storage safeguard.

## Pattern 3: Encrypt application data at rest[​](#pattern-3-encrypt-application-data-at-rest "Direct link to Pattern 3: Encrypt application data at rest")

For a field or document that must remain confidential from storage readers, use AEAD through a high-level library.

An illustrative record envelope is:

```
{

  "formatVersion": 1,

  "keyId": "tenant-data-key-2026-01",

  "nonce": "base64url-encoded-nonce",

  "ciphertext": "base64url-encoded-ciphertext-and-tag"

}
```

The exact binary or textual format can come from the selected library/protocol. It must define encoding and parsing unambiguously.

### Bind ciphertext to its context[​](#bind-ciphertext-to-its-context "Direct link to Bind ciphertext to its context")

Use associated data to prevent a valid ciphertext from being moved silently to another context. The operational consequence of binding is a tag failure on the wrong record: a ciphertext copied into another tenant's record no longer verifies under that record's context, instead of silently decrypting as the new record's plaintext — which is what happens without binding, where the copy decrypts successfully as the wrong record's plaintext. For example:

```
tenant=tenant-42 | table=documents | record=doc-17 | field=body | format=1
```

The real encoding must be deterministic and unambiguous; the pipe-delimited string above is illustrative. Avoid ambiguous concatenation where field boundaries can shift.

Associated data is not secret and must be available during decryption. It is authenticated, but if an attacker can alter both the database's associated-data columns and its ciphertext lookup path, the application still needs storage integrity and authorization controls.

### Respect nonce and usage limits[​](#respect-nonce-and-usage-limits "Direct link to Respect nonce and usage limits")

Generate nonces with the strategy required by the chosen AEAD. Random 192-bit nonces with XChaCha20-Poly1305 and counter-based 96-bit nonces with AES-GCM solve different operational problems. Do not assume one strategy is safe for every construction.

Track message counts and other per-key limits from the algorithm/library guidance. Rotate or shard keys before those limits become reachable. For AES-GCM, AES-GCM-SIV, ChaCha20-Poly1305, and XChaCha20-Poly1305 differences, see [authenticated encryption](/docs/cryptography/algorithms.md#authenticated-encryption).

### Plan for the query pattern[​](#plan-for-the-query-pattern "Direct link to Plan for the query pattern")

Ordinary randomized AEAD hides equality, so exact database searches no longer work. Deterministic encryption and blind indexes reveal different equality/frequency information and require a separate leakage analysis. Do not make encryption deterministic just to restore a query without documenting what attackers can learn.

## Pattern 4: Use envelope encryption and a key hierarchy[​](#pattern-4-use-envelope-encryption-and-a-key-hierarchy "Direct link to Pattern 4: Use envelope encryption and a key hierarchy")

Envelope encryption separates the keys that protect data from the keys that protect other keys:

* a **data-encryption key (DEK)** encrypts application data;
* a **key-encryption key (KEK)** wraps the DEK;
* a KMS, HSM, or equivalently controlled service owns and authorizes use of the KEK.

A common flow is:

Envelope encryption keeps the key-encryption key inside a controlled service while storage holds only ciphertext and wrapped data keys.

Decryption authorizes an unwrap operation with the KMS/HSM and then decrypts locally. The application never needs to export the KEK.

Choose DEK granularity deliberately: per environment, tenant, data class, record set, or record. Finer granularity can limit exposure and simplify targeted destruction, but increases key metadata and KMS calls. Cache only within an explicit security and invalidation policy.

Keep signing keys, KEKs, DEKs, MAC keys, and unrelated protocol keys separate. Access to decrypt through a KMS must be logged, least-privileged, and tested independently of database access. A KMS/HSM reduces direct key exposure, but a compromised application that retains decryption authority may still be able to request decryptions; key custody does not replace application authorization, monitoring, and compromise response.

## Pattern 5: Sign API tokens without trusting token-controlled policy[​](#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy "Direct link to Pattern 5: Sign API tokens without trusting token-controlled policy")

A signed JWT (JSON Web Token) can carry portable claims, but its payload is normally only Base64URL-encoded—not encrypted. [Encoding is not a security operation](/docs/cryptography/overview.md#encoding-is-not-a-security-operation). Do not place secrets or unnecessary personal data in it.

Use:

* an HMAC key only when issuers and verifiers belong to the same trust domain and sharing signing authority is acceptable;
* an asymmetric signature when independent services must verify without gaining signing capability — compare RSA, ECDSA, EdDSA, and ML-DSA in [digital signatures](/docs/cryptography/algorithms.md#digital-signatures); and
* a maintained JWT/JWS library with explicit algorithm and key configuration.

Verification must pin more than the signature:

```
Expected signing algorithms and keys

Expected issuer and audience

Expiry, not-before, and clock-skew policy

Required subject/token-type claims

Key confirmation, if using DPoP or another sender constraint

Application authorization for the action and resource
```

The reason for pinning is substitution: if a verifier trusted the token's own `alg`, key-location (`jku`/`x5u`), or embedded key (`jwk`) values, an attacker could present a token signed with the attacker's own key and have it verified under attacker-chosen policy.

A `kid` is a key-selection hint, not proof of trust. Resolve it only within an allowlisted key set for the expected issuer and algorithm. Do not fetch arbitrary `jku`/`x5u` URLs or trust token-provided `alg`, embedded `jwk`, certificate, or other policy values. Verify the signature with the expected key before relying on claims, then enforce the remaining protocol and authorization policy.

Short token lifetimes reduce exposure but do not provide immediate revocation. Pair them with an explicit session/revocation model. Bearer tokens can be replayed by whoever obtains them; DPoP additionally requires proof of the token-bound key at the resource server. See [browser ↔ backend authentication](/docs/authentication/browser-backend.md) for that boundary.

Use JWE or another reviewed encrypted-token format only when confidentiality is a real requirement and both sides support it correctly. Encryption does not remove the need for issuer, audience, lifetime, and authorization checks.

## Pattern 6: Use hybrid encryption for recipient public keys[​](#pattern-6-use-hybrid-encryption-for-recipient-public-keys "Direct link to Pattern 6: Use hybrid encryption for recipient public keys")

When data must be encrypted for a recipient's public key, avoid directly encrypting large messages with RSA or assembling an RSA/ECC + AES protocol yourself.

Hybrid public-key encryption (HPKE) standardizes a combination of key establishment, key derivation, and AEAD. See [key establishment and public-key encryption](/docs/cryptography/algorithms.md#key-establishment-and-public-key-encryption) for how agreement, KEMs, key transport, and HPKE differ. It provides a clearer interface for:

* sender and recipient key pairs;
* context/application information;
* encapsulated key material; and
* authenticated ciphertext.

Confirm that the selected mode provides the sender-authentication properties the application needs. HPKE base mode does not authenticate the sender; some designs also require a separate signature or an authenticated HPKE mode. Static recipient keys do not automatically provide forward secrecy if that private key is later compromised.

## Rotate keys without an outage[​](#rotate-keys-without-an-outage "Direct link to Rotate keys without an outage")

A key identifier and format version should select a **server-owned** decryption configuration, not allow untrusted data to choose arbitrary code or algorithms.

A typical rotation runbook is:

1. **Introduce** the new key and its allowed purpose.
2. **Write new data** with the new key while retaining decryption access to older keys.
3. **Read with versioned policy** that accepts only expected legacy keys and algorithms.
4. **Re-encrypt or re-wrap** existing data gradually, tracking completion and failures.
5. **Disable legacy writes** once all writers deploy the new policy.
6. **Retire legacy decryption** only after backups, replicas, delayed jobs, exports, and recovery paths no longer need it.

Key rotation overlaps old and new keys until writers, stored data, backups, and recovery paths have all migrated.

Rotating a KEK may only require re-wrapping DEKs, not decrypting every record. Rotating a DEK normally requires re-encryption or a documented new-data-only strategy. If nonce uniqueness was tied to a counter, a new key requires a new, explicitly defined counter namespace.

Rotation is not revocation: it does not undo a previous key or plaintext compromise, invalidate ciphertext copies, or revoke already-issued credentials. Compromise response may require immediate key disabling, re-encryption, credential revocation, and a separate assessment of exposed historical data.

Test restore and rotation together. A backup that can only be decrypted by a key scheduled for deletion is not a reliable recovery path.

## Common failure modes[​](#common-failure-modes "Direct link to Common failure modes")

* Designing a new encryption, signature, or token format instead of using a reviewed protocol.
* Using AES-ECB, unauthenticated CBC, or a home-grown “encrypt then hash” construction.
* Reusing a nonce with the same key or ignoring per-key message limits.
* Hashing passwords with SHA-256 or using HKDF as a password hash.
* Treating a hash, signature, or JWT payload as encrypted content.
* Accepting algorithms, issuer keys, or key URLs supplied by untrusted token data.
* Using one key across unrelated purposes, environments, tenants, or protocols.
* Encrypting data without binding it to its tenant, resource, action, or protocol context.
* Putting keys, tokens, plaintext, or sensitive associated data into source control, logs, traces, URLs, or analytics.
* Assuming key deletion, logout, or ciphertext deletion revokes already-issued stateless credentials or every backup copy.
* Treating “crypto agility” as runtime negotiation controlled by an attacker instead of versioned, server-owned migration policy.

## Prepare for algorithm migration[​](#prepare-for-algorithm-migration "Direct link to Prepare for algorithm migration")

Crypto agility starts with an inventory: where keys live, which formats embed algorithm identifiers, how long data must remain confidential, which signatures must remain valid, and which external systems interoperate.

For post-quantum planning, use finalized standards and maintained protocol/library implementations. NIST has standardized ML-KEM (FIPS 203) and ML-DSA (FIPS 204). Whether to adopt a classical, post-quantum, or hybrid construction depends on protocol support, interoperability, data lifetime, and the harvest-now/decrypt-later or long-lived-signature threat. Do not build a custom hybrid combiner. See [post-quantum and specialized algorithms](/docs/cryptography/algorithms.md#post-quantum-and-specialized-algorithms) for the selection boundary.

ML-KEM key establishment and ML-DSA certificate authentication are separate migration paths. See [post-quantum certificates and migration](/docs/cryptography/certificates-and-pki/post-quantum.md) for the PKI, TLS, and relying-party boundaries.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Document the threat model and the exact security properties each operation provides.
* Use maintained high-level libraries, approved algorithm suites, and platform CSPRNGs.
* Define key ownership, access policy, storage, backup, rotation, compromise response, and destruction.
* Version formats and key identifiers without letting protected input select unsafe behavior.
* Test nonce generation under concurrency, retries, restored snapshots, and multiple replicas.
* Test decryption and signature verification with legacy data before retiring old keys.
* Measure password-hash and KMS costs under normal and abusive traffic.
* Keep plaintext and secret-bearing inputs out of telemetry and support artifacts.
* Exercise lost-key, leaked-key, unavailable-KMS, corrupted-ciphertext, and partial-migration scenarios.

## Next[​](#next "Direct link to Next")

* Continue to [X.509 certificates and PKI](/docs/cryptography/certificates-and-pki/foundations.md) for the certificate half of application cryptography.
* Revisit [Choosing cryptographic algorithms](/docs/cryptography/algorithms.md) when a pattern leaves a mechanism choice open.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [AEAD Interface and Requirements — RFC 5116](https://datatracker.ietf.org/doc/html/rfc5116)
* [TLS 1.3 — RFC 9846](https://datatracker.ietf.org/doc/html/rfc9846)
* [TLS Service Identity — RFC 9525](https://datatracker.ietf.org/doc/html/rfc9525)
* [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
* [OWASP Cryptographic Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
* [NIST SP 800-57 — Key Management Recommendations](https://csrc.nist.gov/projects/key-management/key-management-guidelines)
* [Argon2 — RFC 9106](https://datatracker.ietf.org/doc/html/rfc9106)
* [HKDF — RFC 5869](https://datatracker.ietf.org/doc/html/rfc5869)
* [HPKE — RFC 9180](https://datatracker.ietf.org/doc/html/rfc9180)
* [JWT Best Current Practices — RFC 8725](https://datatracker.ietf.org/doc/html/rfc8725)
* [NIST FIPS 203 — ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
* [NIST FIPS 204 — ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)
