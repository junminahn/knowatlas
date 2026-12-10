# Cryptography in web systems

Cryptography gives a system specific security properties under a specific threat model. It does not make an application secure by itself. A well-chosen algorithm can still be defeated by exposed keys, reused nonces, unsafe protocol composition, compromised endpoints, or missing authorization.

*Audience: engineers who use cryptography in web systems but do not design primitives. Assumes: basic request/response and key concepts. Primitives are introduced in [Map the primitives](#map-the-primitives); algorithm criteria and parameters are in the linked [algorithms](/docs/cryptography/algorithms.md) guide.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/overview).

Start with what must be protected, from whom, and where trust boundaries lie. Then select a reviewed protocol and maintained library that provide those properties. A **threat model** names the assets, the attacker capabilities you assume, and the failures you accept; a **trust boundary** is any point where the system stops trusting input, a component, or a peer and starts verifying it.

## Name the security goal[​](#name-the-security-goal "Direct link to Name the security goal")

| Goal                             | Question                                               | Typical tools                                                                                                                 |
| -------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| **Confidentiality**              | Can an unauthorized party read the data?               | Authenticated encryption, TLS, hybrid encryption                                                                              |
| **Integrity**                    | Can unauthorized modification be detected?             | AEAD (authenticated encryption with associated data) authentication tag, MAC (message authentication code), digital signature |
| **Data-origin authentication**   | Did the data come from someone with a particular key?  | MAC or digital signature                                                                                                      |
| **Entity authentication**        | Is the other party the expected live peer?             | TLS, OIDC/OAuth protocols, challenge-response protocols                                                                       |
| **Password verification**        | Can a password be checked without storing it directly? | A dedicated password-hashing function                                                                                         |
| **Key establishment/derivation** | Can independent keys be derived or agreed safely?      | HKDF (HMAC-based key derivation function), a protocol-supported key exchange, HPKE (hybrid public key encryption)             |

Integrity and confidentiality are different. Encryption without authentication can allow undetected modification. A hash or signature does not hide the underlying data.

## Map the primitives[​](#map-the-primitives "Direct link to Map the primitives")

### Random generation[​](#random-generation "Direct link to Random generation")

A cryptographically secure random number generator (CSPRNG) produces unpredictable values for keys, tokens, salts, and some nonces.

Use the platform's cryptographic random source, such as Web Crypto's `crypto.getRandomValues()` in a browser or the operating-system-backed crypto API on a server. General-purpose generators such as `Math.random()` are not designed for secrets.

Randomness is not automatically uniqueness. A randomly generated nonce must have enough bits and an appropriate generation strategy for the algorithm and the number of messages encrypted under each key.

### Authenticated encryption[​](#authenticated-encryption "Direct link to Authenticated encryption")

Authenticated encryption with associated data (AEAD) protects ciphertext confidentiality and detects modification with an authentication tag. Common constructions include AES-GCM, ChaCha20-Poly1305, and XChaCha20-Poly1305, selected through a maintained library and platform policy.

AEAD requires careful nonce handling. Reusing a nonce with the same key can destroy the construction's security; the exact consequences and usage limits depend on the algorithm.

AEAD also accepts **associated data**:

* associated data is authenticated but not encrypted;
* changing it causes decryption to fail;
* it can bind ciphertext to a tenant, record, purpose, or protocol message;
* it must be encoded unambiguously and reproduced exactly for decryption.

A typical AEAD operation returns a nonce, ciphertext, and authentication tag. These values can be stored alongside a non-secret key identifier. The plaintext and key must remain protected.

AEAD encrypts the plaintext while authenticating both the ciphertext and its associated data.

AEAD authenticates individual messages; it does not by itself prevent valid ciphertexts from being replayed, reordered, omitted, or substituted between application contexts. A protocol that needs those properties must add authenticated sequence numbers, transaction state, expiry, and/or other explicit defenses.

### Cryptographic hashes[​](#cryptographic-hashes "Direct link to Cryptographic hashes")

A hash function maps arbitrary data to a fixed-length digest. Anyone who knows the input can compute it; no key is involved. Security-oriented hashes such as SHA-256 are designed to make collisions and preimages computationally infeasible.

Use hashes for content fingerprints, integrity when the reference digest is independently protected, and as internal building blocks of standardized protocols. Verifying a fingerprint is recomputation plus comparison: hash the received content and compare digests in constant time for secret-adjacent values. The integrity guarantee fails if the attacker can also replace the reference digest, because recomputation then matches the attacker's replaced content and replaced digest.

A hash is **not**:

* encryption—the input is not recovered through a key;
* a MAC—an attacker can often replace both the content and its unkeyed hash;
* a password hash—fast general-purpose hashes make password guessing cheaper;
* a hiding mechanism for low-entropy or predictable input.

MD5 and SHA-1 should not be selected for new security designs that require collision resistance.

### Encoding is not a security operation[​](#encoding-is-not-a-security-operation "Direct link to Encoding is not a security operation")

An encoding changes how bytes are represented so they can be stored or transported. It does not encrypt, authenticate, or hash the underlying data.

* **Base64** represents bytes with a text alphabet and can be reversed by anyone. Base64URL changes the alphabet and padding conventions for URL-safe contexts.
* **Hex** represents each byte with two hexadecimal characters; it is also reversible.
* **DER** is a deterministic binary encoding for ASN.1 structures.
* **PEM** normally wraps Base64-encoded binary objects in labels such as `BEGIN CERTIFICATE`.

These formats can carry encrypted, signed, hashed, or completely unprotected content—the container does not determine the security property. A Base64URL JWT payload and a PEM certificate remain readable. Conversely, decoding Base64 does not decrypt data that was encrypted before encoding.

Use constant-time comparison for secret equality decisions where required, but do not confuse an encoded secret's appearance with protection. Encoding also does not provide integrity: an attacker can usually modify data and re-encode it unless a separate signature, MAC, or authenticated protocol protects it.

### Message authentication codes[​](#message-authentication-codes "Direct link to Message authentication codes")

A message authentication code (MAC), such as HMAC, uses a shared secret to authenticate data. Anyone with the key can both create and verify tags — there is no separate signing-only capability — which is precisely why a MAC cannot prove to a third party which key holder produced a tag. Without the key, producing a valid tag for chosen content is computationally infeasible under a secure MAC.

Use a MAC when the same trust domain shares the key and all verifiers are also trusted to generate messages. A MAC does not provide confidentiality, and it cannot prove to a third party which key holder created a message.

### Digital signatures[​](#digital-signatures "Direct link to Digital signatures")

A digital signature is created with a private key and verified with the corresponding public key. Modern choices include Ed25519 and ECDSA with an appropriate standardized curve; RSA-PSS remains an option in ecosystems that require RSA.

Signatures provide integrity and data-origin authentication while allowing public verification. Without the private key, producing a valid signature for new content is computationally infeasible under a secure scheme and uncompromised key. They do not encrypt the signed content. The verifier still needs an authentic way to associate the public key with the expected signer.

Signature security also depends on what bytes are signed. Define a deterministic message format or sign a protocol-defined canonical representation; parsing and reserializing data can change its meaning or bytes.

Many RSA and ECDSA schemes hash the message as part of signing and allow a policy-approved digest such as SHA-256. This does not mean every signature algorithm accepts a separate hash option: Ed25519 and ML-DSA, for example, define their own standardized signing procedures. Use the library's algorithm-specific API rather than manually hashing and signing unless a protocol explicitly requires that construction.

### Key derivation[​](#key-derivation "Direct link to Key derivation")

A key-derivation function (KDF) produces key material from input material and context.

* **HKDF** derives independent keys from high-entropy input keying material. Context labels and distinct outputs help separate purposes.
* **Password hashing** is deliberately expensive and salted for low-entropy human passwords. Argon2id is a common starting point for new password storage.

HKDF is not a substitute for password hashing. A fast KDF does not make a weak password expensive to guess.

### Public-key encryption and hybrid encryption[​](#public-key-encryption-and-hybrid-encryption "Direct link to Public-key encryption and hybrid encryption")

Public-key encryption allows a public key to protect data for the holder of a private key. In practice, protocols usually combine public-key operations with symmetric encryption: a symmetric data key protects the content, while the public-key mechanism establishes or protects key material.

This is called **hybrid encryption**. Use a reviewed construction such as HPKE rather than inventing a combination of RSA, AES, random values, and serialization. Recipient-only encryption does not inherently authenticate the sender, and static recipient keys do not automatically provide forward secrecy if that private key is later compromised.

Hybrid encryption uses a public-key mechanism for the data key and symmetric authenticated encryption for the content.

## Keys, nonces, salts, and IVs are not interchangeable[​](#keys-nonces-salts-and-ivs-are-not-interchangeable "Direct link to Keys, nonces, salts, and IVs are not interchangeable")

| Value                          | Secret?                                         | Main requirement                                                                                |
| ------------------------------ | ----------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Key**                        | Yes, except public verification/encryption keys | Sufficient entropy, authorized use, and a defined lifecycle                                     |
| **Nonce**                      | Usually no                                      | The uniqueness or unpredictability property required by the exact construction                  |
| **Salt**                       | No                                              | Unique enough to prevent reusable password/hash precomputation; normally stored with the result |
| **IV**                         | Usually no                                      | Whatever property the selected mode requires; it is not automatically a nonce-safe substitute   |
| **Key ID / algorithm version** | No                                              | Unambiguous selection of migration and decryption policy                                        |
| **Associated data**            | No                                              | Authentic, unambiguous context available at both encryption and decryption                      |

Never treat documentation for one mode as permission to reuse values in another. AES-GCM, CBC (cipher block chaining), XChaCha20-Poly1305, and password hashing have different input requirements.

## Separate keys by purpose and context[​](#separate-keys-by-purpose-and-context "Direct link to Separate keys by purpose and context")

Do not use one key merely because it is convenient for unrelated operations. Separate at least:

* encryption and signing;
* production and non-production environments;
* independent protocols or protection spaces;
* tenants or security domains where compromise isolation requires it;
* key-encryption keys and data-encryption keys.

Deriving purpose-specific subkeys with a KDF can be appropriate when the protocol defines it. Include a distinct, unambiguous context label rather than improvising prefixes or truncating one key into several.

## What cryptography does not solve[​](#what-cryptography-does-not-solve "Direct link to What cryptography does not solve")

* **Endpoint compromise:** malware or XSS can read plaintext or use keys through the application.
* **Authorization:** a valid signature proves an accepted key signed something, not that the signer may perform the requested action.
* **Metadata protection:** ordinary encryption may still expose record sizes, timing, IP addresses, identifiers, and access patterns.
* **Availability:** encryption cannot replace backups, rate limits, or resilient service design.
* **Key custody:** strong algorithms cannot compensate for keys committed to source control or available to every service.
* **Protocol meaning:** a ciphertext or signature must be bound to the correct issuer, audience, tenant, action, and resource.
* **Data correctness:** authenticated garbage remains garbage; validation still matters.

## Selection rules[​](#selection-rules "Direct link to Selection rules")

1. Prefer an existing reviewed protocol—especially TLS—over designing message-level security.
2. Use a maintained library and its high-level API rather than implementing primitives.
3. Choose AEAD for new symmetric application encryption unless a documented requirement says otherwise.
4. Use dedicated password hashing for passwords, not SHA-256, HKDF, or encryption.
5. Generate keys and secret tokens with a CSPRNG and explicit entropy requirements.
6. Bind protected data to its context and define nonce, rotation, and recovery behavior.
7. Version formats and key metadata so migration is possible without letting input choose unsafe algorithms.
8. Threat-model browser JavaScript separately: non-extractable keys can still be used by malicious code running in the same context.

## Next: choose and apply algorithms[​](#next-choose-and-apply-algorithms "Direct link to Next: choose and apply algorithms")

Continue to [choosing cryptographic algorithms](/docs/cryptography/algorithms.md) to compare standardized hashes, AEADs, signatures, key-establishment mechanisms, KDFs, and password hashes by purpose, strength, size, interoperability, and migration constraints.

Then continue to [application cryptography patterns](/docs/cryptography/application-patterns.md) for transport security, password storage, field encryption, envelope encryption, signed tokens, hybrid encryption, and key rotation.

For public-key identities and certificate operations, continue to [Certificates & PKI](/docs/cryptography/certificates-and-pki/foundations.md), which covers X.509 structures, CSRs, trust chains, deployment, lifecycle management, post-quantum migration, and browser enrollment.
