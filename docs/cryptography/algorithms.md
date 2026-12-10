# Choosing cryptographic algorithms

An algorithm name is not a complete cryptographic design. Security also depends on the construction, parameters, encodings, key generation, key custody, protocol profile, and implementation. RSA, ECDSA, and Ed25519 are not interchangeable labels for “public-key cryptography”: each defines different operations, assumptions, encodings, and failure modes.

*Audience: engineers selecting cryptographic mechanisms for a web system. Assumes: basic public-key concepts; mechanisms are defined at first use below, and [application cryptography patterns](/docs/cryptography/application-patterns.md) shows them composed in running designs.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/algorithms).

Start with the operation and trust model. Then choose a standardized protocol suite that provides the required property. Only fall back to selecting individual primitives when an existing protocol profile or storage format leaves that choice to the application.

## Start with the operation, not the algorithm name[​](#start-with-the-operation-not-the-algorithm-name "Direct link to Start with the operation, not the algorithm name")

| Operation                                      | Appropriate mechanism                                                                            | Common wrong substitute                                                  |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| Fingerprint content                            | Cryptographic hash                                                                               | Unkeyed hash where the attacker can replace both content and digest      |
| Authenticate data inside one trust domain      | MAC (message authentication code) or AEAD tag                                                    | Digital signature with a shared “private” key                            |
| Provide confidentiality and integrity          | AEAD (authenticated encryption with associated data) through a maintained library or protocol    | Encryption alone, or encryption plus an unrelated hash                   |
| Let independent parties verify origin          | Digital signature                                                                                | HMAC, whose verifiers can also forge tags                                |
| Establish a shared secret                      | Protocol-defined key agreement or KEM (key encapsulation mechanism)                              | Hashing public values or deriving a secret from a password directly      |
| Encrypt for a recipient public key             | KEM–DEM, HPKE (hybrid public key encryption), or a protocol-defined public-key encryption scheme | Directly encrypting arbitrary data with RSA or elliptic-curve operations |
| Derive several keys from high-entropy material | HKDF (HMAC-based key derivation function) with salt and context separation                       | Truncating one key into unrelated keys                                   |
| Verify a stored password                       | Dedicated password-hashing function                                                              | HKDF, SHA-256, encryption, or a fast KDF                                 |
| Generate a secret                              | Platform CSPRNG (cryptographically secure pseudorandom number generator)                         | Timestamp, UUID, `Math.random()`, or a general-purpose PRNG              |

Choosing a mechanism for the wrong trust boundary matters as much as weak mathematics. A MAC authenticates only to holders of the shared key. A signature can provide public verification but does not hide the message. Key agreement establishes secret material but does not authenticate the peer unless the protocol adds authentication. A hash provides neither confidentiality nor keyed authentication.

## Match strength across the whole construction[​](#match-strength-across-the-whole-construction "Direct link to Match strength across the whole construction")

Security strength is an approximate measure of classical attack work, commonly expressed in bits. It is not a guarantee that every property has that strength: a system can pair a long key with a short tag, a weak hash, excessive messages under one nonce space, or a protocol limit that becomes the effective bound.

Set a target from data lifetime, compliance requirements, implementation cost, and the possibility that recorded ciphertext or signatures will be attacked later. Then ensure each relevant component meets it:

* symmetric key length and authentication tag length;
* hash output length for collision and preimage needs;
* signature and key-establishment security strength;
* KDF input entropy and output length;
* password-hash cost parameters;
* nonce-collision and per-key message limits.

For example, a 256-bit AEAD key does not make a truncated tag or a 128-bit collision target provide 256-bit security. Conversely, increasing one component far beyond the rest usually adds size and cost without a proportional security benefit.

Classical approximate strengths used in standards profiles include:

| Target      | Familiar examples                                                       |
| ----------- | ----------------------------------------------------------------------- |
| **112-bit** | RSA-2048                                                                |
| **128-bit** | AES-128; SHA-256 collision resistance; P-256; X25519; Ed25519; RSA-3072 |
| **192-bit** | AES-192; SHA-384 collision resistance; P-384; RSA-7680                  |
| **224-bit** | X448; Ed448                                                             |
| **256-bit** | AES-256; SHA-512 collision resistance; P-521; RSA-15360                 |

Post-quantum parameter sets use NIST security categories rather than a simple symmetric-bit equivalence. ML-KEM-512, ML-KEM-768, and ML-KEM-1024 are Categories 1, 3, and 5. ML-DSA-44, ML-DSA-65, and ML-DSA-87 are Categories 2, 3, and 5. Treat those categories as standardized strength classes, not as claims that one parameter set is identical to an AES key size in every respect. See [post-quantum certificates and migration](/docs/cryptography/certificates-and-pki/post-quantum.md) for the PKI and protocol consequences.

## Hashes and message authentication codes[​](#hashes-and-message-authentication-codes "Direct link to Hashes and message authentication codes")

### Hash functions[​](#hash-functions "Direct link to Hash functions")

| Family    | Common selections                                                         | Selection notes                                                                                                                 |
| --------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| **SHA-2** | SHA-256, SHA-384, SHA-512; SHA-512/224 and SHA-512/256 truncated variants | Widely supported in protocols and platforms. Output length should match the collision and preimage requirements of the profile. |
| **SHA-3** | SHA3-256, SHA3-384, SHA3-512                                              | Standardized alternative to SHA-2 with different internal construction and implementation characteristics.                      |
| **SHAKE** | SHAKE128, SHAKE256                                                        | Extendable-output functions. Requested output length, domain separation, and application context are part of the design.        |

A longer digest is not automatically better. It can increase storage, bandwidth, and computation while providing more collision or preimage margin than the operation needs. Choose the output length from the threat model and the protocol profile instead of defaulting to the largest available value.

MD5 and SHA-1 must not be selected where collision resistance is required. Legacy verification or non-security identification may still encounter them, but new signatures, fingerprints, and content identifiers should use a modern hash.

### Message authentication codes[​](#message-authentication-codes "Direct link to Message authentication codes")

| Mechanism             | Use notes                                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HMAC**              | General-purpose keyed MAC using a standardized hash. Use a key with sufficient entropy and length for the target strength, and do not truncate tags unless the protocol defines and analyzes the resulting forgery bound. |
| **KMAC128 / KMAC256** | SHA-3-derived MACs from NIST SP 800-185. The customization string provides domain separation; KMAC is not merely an ordinary Keccak hash of key and message.                                                              |
| **AES-CMAC**          | AES-based MAC used by specific protocols. Its 128-bit block size and message limits per key are part of the security analysis.                                                                                            |
| **Poly1305**          | A one-time authenticator used inside constructions such as ChaCha20-Poly1305, not a general reusable MAC for arbitrary application messages.                                                                              |

Verify MACs with the library's constant-time comparison or verification API. Do not compare secret tags with an early-exit string comparison. Store MAC keys separately from encryption and signing keys.

## Authenticated encryption[​](#authenticated-encryption "Direct link to Authenticated encryption")

For new application encryption, select an AEAD construction through a maintained library or protocol. Do not expose the underlying block or stream cipher as the application API.

| Construction           | Typical parameters                                                    | Selection notes                                                                                                                                                                                                                                               |
| ---------------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **AES-GCM**            | AES-128, AES-192, or AES-256; normally a 96-bit nonce and 128-bit tag | Widely supported and commonly hardware-accelerated. Nonce reuse under one key is catastrophic: it can expose plaintext relationships and authentication-key material. Track per-key invocation limits and use a nonce strategy appropriate to the deployment. |
| **AES-GCM-SIV**        | AES-128 or AES-256; 96-bit nonce                                      | Nonce-misuse resistant: repeated nonces do not cause the same catastrophic failure as AES-GCM. It is not permission to design around nonce reuse; repeated nonce, plaintext, and associated-data combinations still produce equal ciphertexts.                |
| **ChaCha20-Poly1305**  | 256-bit key; 96-bit nonce; 128-bit tag                                | Common in software-oriented protocols. Its performance and implementation characteristics differ from AES modes, especially where AES hardware acceleration is absent.                                                                                        |
| **XChaCha20-Poly1305** | 256-bit key; 192-bit nonce; 128-bit tag                               | Extended-nonce variant based on ChaCha20. The larger nonce reduces random-nonce collision concern, but uniqueness, usage limits, and protocol requirements still matter.                                                                                      |
| **AES-CCM**            | AES key and protocol-defined nonce/tag lengths                        | Encountered in specific protocol profiles. Treat its parameter choices as part of that protocol rather than as a generic application default.                                                                                                                 |

AES is a block-cipher primitive. ECB exposes plaintext patterns, while unauthenticated CBC and CTR provide no integrity. Legacy or constrained protocols may combine modes with a MAC under a reviewed “encrypt-then-MAC” design, but new application data protection should normally use AEAD. See [application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-3-encrypt-application-data-at-rest) for nonce handling, associated data, and envelope encryption.

## Digital signatures[​](#digital-signatures "Direct link to Digital signatures")

The signature scheme, curve or modulus, internal hash procedure, and wire encoding are separate choices. “ECDSA,” for example, does not fully identify an algorithm suite until the curve, hash, signature format, and nonce-generation method are known. Ed25519 and ML-DSA define their own signing procedures rather than accepting an arbitrary separate digest option in the way many RSA and ECDSA profiles do.

| Family             | Examples                                                                       | Selection notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RSA signatures** | RSASSA-PKCS1-v1_5 and RSA-PSS                                                  | RSA verification is widely deployed and can be fast; signing and key generation are more expensive, and keys/signatures grow with modulus size. PKCS #1 v1.5 signature encoding is deterministic and remains common in certificates and established protocols. PSS is probabilistic and its hash, mask-generation function, salt length, and trailer field must be pinned by the profile. Prefer PSS for new RSA signature profiles where the ecosystem supports it; verify PKCS #1 v1.5 signatures strictly where legacy interoperability requires them. |
| **ECDSA**          | P-256, P-384, and P-521                                                        | Compact keys and signatures with broad protocol support. Per-signature nonce generation is security-critical: biased, repeated, leaked, or fault-induced nonces can reveal the private key. Use a maintained library with protected deterministic or hedged nonce generation. Encodings vary by protocol, including DER and raw `r ‖ s` forms.                                                                                                                                                                                                            |
| **EdDSA**          | Ed25519 and Ed448                                                              | Ed25519 offers approximately 128-bit classical security, a 32-byte public key, and a 64-byte signature. Ed448 offers approximately 224-bit security with larger keys and signatures. Pure, pre-hashed, and context-using variants are distinct profiles and must not be interchanged silently.                                                                                                                                                                                                                                                            |
| **ML-DSA**         | ML-DSA-44, ML-DSA-65, ML-DSA-87                                                | Standardized post-quantum signatures. Public keys and signatures are kilobyte-scale and substantially larger than Ed25519 or P-256 equivalents. Ecosystem, certificate, and protocol support determine deployability.                                                                                                                                                                                                                                                                                                                                     |
| **SLH-DSA**        | Category 1, 3, and 5 parameter sets using SHA-2 or SHAKE; “s” and “f” variants | Stateless hash-based signatures with comparatively small public keys but signatures in roughly the 8–50 KiB range and slower signing. Consider for conservative long-lived or root-signing uses where size and performance are acceptable and a profile supports it—not as a routine replacement for every web signature.                                                                                                                                                                                                                                 |
| **DSA**            | Legacy finite-field signatures                                                 | FIPS 186-5 retains DSA only for verifying existing signatures. Do not select it for new signature generation.                                                                                                                                                                                                                                                                                                                                                                                                                                             |

RSA-2048 provides approximately 112-bit classical security strength; RSA-3072 provides approximately 128-bit. Larger RSA keys increase signature size and signing cost. P-256, X25519, and Ed25519 are commonly matched to approximately 128-bit classical targets; P-384 to 192-bit; P-521 to 256-bit. A protocol profile may require a particular pairing—for example, a curve with a hash whose collision strength is in the same target class.

There is no universal default between Ed25519 and ECDSA P-256 — both target roughly 128-bit classical security, so strength alone does not decide. Choose by protocol profile and counterparty support first (JOSE/JWT, X.509, TLS, and SSH ecosystems accept different suites and encodings), then by library maturity and nonce-generation design when shortlisting, and finally by pinning the curve/hash/encoding tuple in server-owned policy; ECDSA additionally requires the curve, hash, and encoding to be fixed by the profile, while Ed25519 fixes its own procedure and variant. The [selection workflow](#selection-workflow) below orders these inputs.

Signing security also depends on the exact bytes signed. Define a deterministic serialization or sign the protocol-defined canonical form. Do not parse a message, sign a reserialization, and assume the verifier is authenticating the same semantic object. See [digital signatures](/docs/cryptography/overview.md#digital-signatures) for this boundary and [signed API tokens](/docs/cryptography/application-patterns.md#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy) for verifier policy.

## Curves, keys, and encodings are separate choices[​](#curves-keys-and-encodings-are-separate-choices "Direct link to Curves, keys, and encodings are separate choices")

A curve name does not authorize every operation associated with related mathematics:

* An **ECDSA** key signs; an **ECDH** key establishes shared secrets. A Weierstrass curve used for one purpose does not make its keys interchangeable for the other.
* **X25519** performs Montgomery-ladder key agreement and cannot sign. **Ed25519** signs and cannot perform key agreement.
* Conversions between Curve25519 representations exist in specific protocol contexts, but casual key conversion or reuse destroys purpose separation and encoding assumptions.
* **P-256, P-384, and P-521** have different sizes, strengths, and deployment support. P-521 is not automatically the right choice merely because its name is largest.
* **secp256k1**, Brainpool curves, and other named curves appear in particular ecosystems or profiles. Their inclusion is a protocol and interoperability decision, not a generic preference.
* Public-key encodings, private-key encodings, signature formats, and algorithm identifiers differ across JOSE, X.509, SSH, TLS, and raw application formats.

Use a library that validates public keys and handles subgroup, small-order, invalid-curve, and encoding checks required by the selected protocol. Do not implement raw elliptic-curve scalar multiplication from a curve name and expect protocol security to follow.

## Key establishment and public-key encryption[​](#key-establishment-and-public-key-encryption "Direct link to Key establishment and public-key encryption")

Key agreement, KEMs, key transport, and hybrid encryption solve related but distinct problems:

* **Key agreement:** both parties contribute secret input. Ephemeral–ephemeral agreement can provide forward secrecy when ephemeral secrets are erased and the transcript is authenticated.
* **KEM:** one party encapsulates key material to a recipient public key; the recipient decapsulates it with the private key.
* **Key transport:** a sender protects an already generated secret for a recipient, as in legacy RSA key-transport profiles.
* **Hybrid encryption / KEM–DEM:** a public-key mechanism establishes a fresh data key, and AEAD encrypts the actual content.

| Mechanism                        | Examples                                                             | Selection notes                                                                                                                                                                                                                     |
| -------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Elliptic-curve key agreement** | ECDH with P-256, P-384, or P-521; X25519; X448                       | X25519 targets approximately 128-bit security; X448 approximately 224-bit. Static, ephemeral, and authenticated modes have different forward-secrecy and impersonation properties. Agreement alone does not authenticate the peer.  |
| **Finite-field key agreement**   | Protocol-defined MODP groups                                         | Group size, subgroup checks, validation, and performance are protocol decisions. Do not invent or reuse parameters outside a reviewed profile.                                                                                      |
| **ML-KEM**                       | ML-KEM-512, ML-KEM-768, ML-KEM-1024                                  | Standardized post-quantum KEMs for key establishment. They establish shared secret material; they are not signing algorithms and do not replace certificate authentication.                                                         |
| **Hybrid key establishment**     | Protocol-defined combinations of classical agreement/KEM with ML-KEM | Hybrid means something only inside a specified combiner and transcript. Do not concatenate shared secrets or public keys ad hoc and label the result hybrid.                                                                        |
| **RSA-OAEP**                     | RSAES-OAEP with a specified hash and label                           | Suitable only within profiles that define it, generally for protecting small key material. Maximum plaintext length depends on modulus size and hash output. Padding and error handling must come from a maintained implementation. |
| **HPKE**                         | DHKEM suites combined with HKDF and AEAD                             | A standardized hybrid public-key encryption framework rather than a single primitive. Select the complete suite and mode; base mode does not authenticate the sender.                                                               |

ECIES is best understood as a family of KEM–DEM-like designs whose curve, KDF, AEAD/MAC, and encoding choices must be specified by a standard profile. The name alone does not define an interoperable algorithm.

Do not directly encrypt arbitrary application data with RSA, ECDSA, or a raw shared secret. Use the protocol’s KEM or key-agreement output through its specified KDF, then encrypt content with AEAD. See [hybrid encryption patterns](/docs/cryptography/application-patterns.md#pattern-6-use-hybrid-encryption-for-recipient-public-keys).

## Key derivation and password hashing[​](#key-derivation-and-password-hashing "Direct link to Key derivation and password hashing")

### Deriving keys from high-entropy material[​](#deriving-keys-from-high-entropy-material "Direct link to Deriving keys from high-entropy material")

**HKDF** separates key derivation into extraction and expansion. Its input keying material must have sufficient entropy; HKDF does not create entropy from a low-entropy password. Use a random or protocol-established salt where required, and bind the `info` parameter to the protocol, purpose, tenant, transcript, or other unambiguous context.

HKDF output is suitable for deriving independent keys when the protocol defines lengths and labels. It is not a password verifier, a general-purpose hash, or a substitute for key agreement.

**PBKDF2** is a standardized password-based KDF used in legacy protocols and compliance-constrained password storage. Its work factor is primarily iteration count rather than memory hardness. Record the PRF, iteration count, salt, and output parameters with each verifier and upgrade them under current policy.

### Storing password verifiers[​](#storing-password-verifiers "Direct link to Storing password verifiers")

| Function        | Selection notes                                                                                                                                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Argon2id**    | Memory-hard password hash whose cost is governed by memory, iterations, and parallelism. Store the encoded algorithm version, salt, and parameters; let the library verify the complete record.                                                    |
| **scrypt**      | Memory-hard function parameterized by CPU/memory cost, block size, and parallelism. Library support and parameter tuning are deployment-specific.                                                                                                  |
| **bcrypt**      | Longstanding password hash with a cost parameter. Implementations differ historically around long-input handling, including behavior near the traditional 72-byte boundary; do not invent password preprocessing to work around an implementation. |
| **PBKDF2-HMAC** | Widely standardized and FIPS-approved in relevant profiles, especially for interoperability or compliance. Use current iteration guidance and measure login latency against denial-of-service risk.                                                |

Fast general-purpose hashes such as SHA-256 are unsuitable as password verifiers: anyone who obtains the verifier database can test guesses offline at full speed, and the defender has no cost parameter to raise. Dedicated password hashes exist precisely to make that offline guessing expensive per guess.

A password record should include the algorithm and version, unique salt, cost parameters, and derived output. Rehash after successful authentication when policy changes. An optional pepper is a separate server-side secret with its own rotation plan; it is not a substitute for salt or a dedicated password hash.

See [password storage patterns](/docs/cryptography/application-patterns.md#pattern-2-store-passwords-with-a-password-hashing-function) for record handling, pepper boundaries, and rate-limiting context.

## Random values[​](#random-values "Direct link to Random values")

Applications normally should not choose a DRBG algorithm. Use the operating-system or platform CSPRNG through a maintained cryptographic library for keys, salts, tokens, ephemeral secrets, and random nonces where the construction permits them.

When designing or evaluating a cryptographic module rather than an application, NIST distinguishes:

* **Hash_DRBG**;
* **HMAC_DRBG**; and
* **CTR_DRBG**

under SP 800-90A, with entropy-source requirements in SP 800-90B and construction guidance in SP 800-90C. Forking, virtual-machine rollback, snapshot restore, entropy-source failure, and reseeding are platform responsibilities that can break assumptions if ignored.

Internal signature nonce generation is separate from a general random API. ECDSA nonce handling, EdDSA deterministic derivation, RSA-PSS salt generation, ML-DSA signing randomness, AEAD nonce generation, and KEM encapsulation randomness must each follow the algorithm specification and library implementation.

## Parameters are part of the algorithm choice[​](#parameters-are-part-of-the-algorithm-choice "Direct link to Parameters are part of the algorithm choice")

Many interoperability and security failures are parameter confusion rather than a broken primitive. An algorithm policy should pin the complete tuple expected by the protocol, for example:

* RSA modulus size and padding scheme;
* PSS hash, mask-generation hash, salt length, and trailer field;
* ECDSA curve, internal hash, and signature encoding;
* EdDSA variant, including any pre-hash or context behavior;
* AEAD key size, nonce construction, tag length, and usage limits;
* HKDF hash, salt handling, context label, and output lengths;
* KEM or key-agreement group/curve and transcript binding;
* ML parameter set;
* password-hash algorithm version and cost parameters.

Verifiers must select algorithms from server-owned policy, not from untrusted token metadata, stored records, URLs, or attacker-controlled identifiers. Algorithm identifiers in stored data are necessary for migration, but they are hints to be checked against an allowlist—not proof that the selected algorithm is acceptable. This is the same boundary described for signed tokens in [application cryptography patterns](/docs/cryptography/application-patterns.md#pattern-5-sign-api-tokens-without-trusting-token-controlled-policy).

Separate keys by operation and purpose even when two algorithms share mathematical machinery. Certificate key-usage and extended-key-usage rules are one expression of this principle; protocol key labels and distinct key pairs are others. See [Certificates & PKI foundations](/docs/cryptography/certificates-and-pki/foundations.md) for subject-key and CA-signature separation.

## Generate example keys in the browser[​](#generate-example-keys-in-the-browser "Direct link to Generate example keys in the browser")

Yes—Docusaurus can host this kind of form because the page is a React/MDX page and the generated site is static. The important boundary is that Docusaurus does not generate the keys during the build. It renders the form shell; the visitor's browser generates keys after hydration when the user selects **Generate key**.

The form below uses the Web Crypto API in a secure context (HTTPS or localhost in supporting browsers). It sends nothing to a server and does not persist keys in site storage. RSA parameters are fixed for the demo—SHA-256 and public exponent 65537—and RSA-4096 generation may take a noticeable amount of time.

In the form, choose an algorithm group and variant, then select **Generate key**. Groups are Signature key pairs (RSA-PSS and RSASSA-PKCS1-v1_5 in 2048/3072/4096-bit, ECDSA P-256/P-384/P-521, Ed25519 where supported), Key-agreement key pairs (ECDH P-256/P-384/P-521, X25519 where supported), Public-key encryption key pairs (RSA-OAEP in 2048/3072/4096-bit), and Symmetric keys (AES-GCM 128/192/256-bit, HMAC SHA-256/384/512). The output shows the public key with copy and download actions, offers **Clear output** to discard it, and keeps private-key export off unless you explicitly enable it.

### Browser-local key generator

Checking Web Crypto…

Keys are generated with `crypto.subtle.generateKey()` in this browser tab. Nothing is sent to a server, stored in site storage, or retained after the generated output is cleared.

**Demonstration only.** Do not use exported private or secret keys from a documentation page for production identities, production data, or long-lived credentials. Use a reviewed key-management system or platform key store for real keys.

Algorithm / key typeECDSA · P-256 (ecdsa-p256)

NIST P-256 signing key pair for protocols that profile ECDSA.

Private-key export

\[ ]Allow private-key export for testing

Leave this off to generate a non-extractable private key and show only the public key.

Generate keyClear output

The same generator is also available as a standalone [key generator tool](/docs/tools/key-generator.md) from the Tools menu, for use outside this guide’s flow.

### What is feasible with browser JavaScript?[​](#what-is-feasible-with-browser-javascript "Direct link to What is feasible with browser JavaScript?")

| Category                                       | Feasibility on a static Docusaurus site                                                                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Native Web Crypto**                          | RSA-PSS, RSASSA-PKCS1-v1_5, RSA-OAEP, ECDSA and ECDH with P-256/P-384/P-521, AES-GCM, and HMAC can use `crypto.subtle.generateKey()`. Exact availability still depends on the browser and secure-context rules.                                                                                                                                                                                       |
| **Native Web Crypto, support varies**          | Ed25519 and X25519 are part of current Web Crypto implementations, but they are not uniformly available across every browser/version. The form feature-detects them by attempting generation and reporting `NotSupportedError` instead of presenting a brittle support matrix.                                                                                                                        |
| **Possible with audited JS/WASM**              | Ed448, X448, ML-KEM, ML-DSA, SLH-DSA, AES-GCM-SIV, ChaCha20-Poly1305/XChaCha20-Poly1305, additional curves, and protocol-defined finite-field groups could be generated client-side with a maintained implementation. That would require dependency and version pinning, test vectors, side-channel review, and a clear update process. WASM availability alone does not make an implementation safe. |
| **Not appropriate to hand-roll for this demo** | New DSA generation, custom finite-field parameters, raw elliptic-curve arithmetic, custom KEM combiners, and home-grown signature padding. Use a standardized protocol profile and maintained library instead.                                                                                                                                                                                        |

Private-key export is off by default for key pairs: the form generates a non-extractable private key and shows only the public key. Enabling export is for inspection and interoperability testing only. Even a non-extractable key is not a production key-custody design if page scripts can use it while it exists. Real keys belong in a reviewed platform key store, HSM/KMS, hardware module, or similarly controlled system.

## Post-quantum and specialized algorithms[​](#post-quantum-and-specialized-algorithms "Direct link to Post-quantum and specialized algorithms")

Classical RSA, finite-field Diffie–Hellman, ECDH, X25519, ECDSA, EdDSA, and DSA are vulnerable to a sufficiently large fault-tolerant quantum computer running Shor’s algorithm. Symmetric security and hash collision targets also need review for long-lived confidentiality because Grover’s algorithm provides a quadratic search speedup.

The standardized post-quantum mechanisms most relevant to ordinary web architecture are:

* **ML-KEM** for key establishment;
* **ML-DSA** for general-purpose signatures; and
* **SLH-DSA** for conservative hash-based signatures where larger signatures and signing cost are acceptable.

Hybrid classical/post-quantum key establishment and composite or alternate-chain certificate authentication are different migrations. Use only protocol-defined combiners and finalized standards with maintained implementations. Do not concatenate keys, signatures, or shared secrets and assume the composition is safe. The existing [post-quantum migration guide](/docs/cryptography/certificates-and-pki/post-quantum.md) covers certificate, TLS, browser, and relying-party compatibility.

Other families solve narrower problems:

* **LMS, HSS, and XMSS** are stateful hash-based signatures for environments that can guarantee monotonic signing state. Backup, cloning, rollback, or concurrent signers can turn state reuse into key compromise.
* **BLS signatures** support aggregation and threshold-style constructions in specialized protocols. Pairing curves, rogue-key defenses, proof of possession, and threshold assumptions are protocol-specific.
* **Threshold and multi-party signatures** distribute signing authority, but they are protocols and trust designs, not drop-in replacements for a single-signature library call.
* **Homomorphic encryption, secure multi-party computation, and zero-knowledge proof systems** are large protocol families with distinct setup, leakage, performance, and trust assumptions. They should not be selected from a generic algorithm table.

## Legacy algorithms and constructions to avoid[​](#legacy-algorithms-and-constructions-to-avoid "Direct link to Legacy algorithms and constructions to avoid")

| Legacy choice                                  | Reason not to select it for a new design                                                                                                                                                                             |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MD5 or SHA-1**                               | Collision resistance is broken in practical terms. Do not use them for signatures, fingerprints, or content identifiers where an attacker benefits from a collision.                                                 |
| **DES**                                        | The 56-bit effective key is brute-forceable.                                                                                                                                                                         |
| **Triple DES**                                 | Slow, based on a 64-bit block cipher, and constrained by birthday bounds. Migrate to AES-based constructions defined by the protocol.                                                                                |
| **RC4**                                        | Statistical biases and deprecated protocol use.                                                                                                                                                                      |
| **AES-ECB**                                    | Deterministic block encryption exposes plaintext patterns and provides no integrity.                                                                                                                                 |
| **Unauthenticated CBC or CTR alone**           | Padding, malleability, and forgery risks require a reviewed protocol construction; prefer AEAD for new application encryption.                                                                                       |
| **RSA PKCS #1 v1.5 encryption**                | Padding-oracle attacks have repeatedly broken implementations. Use RSA-OAEP or HPKE/KEM–DEM only where a maintained profile specifies them. This concern is distinct from strictly verified PKCS #1 v1.5 signatures. |
| **DSA generation**                             | Retained for legacy verification in current NIST guidance; prefer RSA-PSS, ECDSA, or EdDSA for new signatures.                                                                                                       |
| **Static RSA key transport in a new protocol** | Can sacrifice forward secrecy and depends entirely on legacy padding and transcript design. Prefer authenticated ephemeral key establishment defined by the protocol.                                                |
| **Undersized parameters**                      | RSA-1024, very small DH groups, short tags, truncated hashes, and weak password costs may appear only as legacy-interoperability exceptions with an expiry and migration plan.                                       |

Legacy verification and decryption may still be necessary during migration. Isolate those paths, enforce an expiry, monitor use, and prevent legacy data from selecting modern security policy.

## Selection workflow[​](#selection-workflow "Direct link to Selection workflow")

1. **Name the operation.** Determine whether the need is fingerprinting, MAC authentication, AEAD, public verification, key establishment, recipient encryption, key derivation, password verification, or random secret generation.
2. **Name the trust domain.** Decide who may hold keys, who verifies, who can forge under the design, and whether compromise of one verifier must not create signing capability.
3. **Start from a protocol profile.** Identify the suites, encodings, algorithm identifiers, and parameter tuples supported by every counterparty and by the required standards profile.
4. **Set the security target.** Account for compliance, data lifetime, signature lifetime, harvest-now/decrypt-later exposure, and post-quantum migration horizons.
5. **Shortlist standardized suites.** Compare strength, sizes, performance, implementation maturity, side-channel protections, hardware support, and operational limits.
6. **Pin the complete parameter tuple.** Record hash, curve/group, padding, encoding, nonce/tag lengths, KDF context, and parameter-set choices as server-owned policy.
7. **Test negative cases.** Include wrong key type, wrong curve, wrong hash, malformed encoding, altered associated data, replayed nonce cases in a test harness, downgrade attempts, and legacy-record handling.
8. **Plan migration before deployment.** Version records and keys, support old and new suites only for a bounded period, re-encrypt or rehash where required, and define retirement criteria.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Inventory every operation, key, algorithm suite, parameter tuple, encoding, owner, and data lifetime.
* Confirm the selected suite is standardized for the protocol and supported by all required counterparties.
* Match key, hash, tag, and parameter strengths to the stated security target.
* Use maintained libraries or validated modules; do not implement primitives, curve arithmetic, padding, or nonce generation in application code.
* Generate keys and secrets with a platform CSPRNG and protect private keys according to their purpose.
* Separate signing, agreement, encryption, MAC, KDF, and password-verification keys and contexts.
* Pin expected algorithms and parameters at verifiers; never let protected input choose them.
* Enforce nonce uniqueness, per-key message limits, tag lengths, and associated-data rules defined by the construction.
* Store password-hash algorithm, version, salt, and cost parameters together; rehash when policy strengthens.
* Version encrypted and signed records so algorithms can be retired without ambiguous decryption or verification.
* Test interoperability, malformed encodings, downgrade attempts, key rollover, restore from backup, and legacy-data migration.
* Track post-quantum deadlines per data class: key establishment for confidentiality has a different urgency from signature validity.

## Next[​](#next "Direct link to Next")

* Apply the selection in [Application cryptography patterns](/docs/cryptography/application-patterns.md), where mechanisms are composed into transport, storage, token, and envelope patterns.
* See [Post-quantum certificates and migration](/docs/cryptography/certificates-and-pki/post-quantum.md) for how algorithm choices change during a migration.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

Start with NIST SP 800-57 for strength and lifetime framing and with your protocol's profile standard for the complete suite; the remaining entries specify individual constructions and parameter sets.

* [NIST SP 800-57 Part 1 Rev. 5 — Key Management Recommendations](https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final)
* [FIPS 180-4 — Secure Hash Standard](https://doi.org/10.6028/NIST.FIPS.180-4)
* [FIPS 202 — SHA-3 Standard](https://csrc.nist.gov/pubs/fips/202/final)
* [NIST SP 800-185 — SHA-3 Derived Functions: cSHAKE, KMAC, TupleHash, and ParallelHash](https://csrc.nist.gov/pubs/sp/800/185/final)
* [NIST SP 800-38D — Galois/Counter Mode](https://csrc.nist.gov/pubs/sp/800/38/d/final)
* [AES-GCM-SIV — RFC 8452](https://datatracker.ietf.org/doc/html/rfc8452)
* [ChaCha20 and Poly1305 — RFC 8439](https://datatracker.ietf.org/doc/html/rfc8439)
* [FIPS 186-5 — Digital Signature Standard](https://doi.org/10.6028/NIST.FIPS.186-5)
* [NIST SP 800-186 — Elliptic Curve Domain Parameters](https://csrc.nist.gov/pubs/sp/800/186/final)
* [EdDSA — RFC 8032](https://datatracker.ietf.org/doc/html/rfc8032)
* [Elliptic Curves for Security: X25519 and X448 — RFC 7748](https://datatracker.ietf.org/doc/html/rfc7748)
* [PKCS #1: RSA Cryptography Specifications — RFC 8017](https://datatracker.ietf.org/doc/html/rfc8017)
* [NIST SP 800-56A — Key-Establishment Schemes Using Discrete Logarithms](https://csrc.nist.gov/pubs/sp/800/56/a/r3/final)
* [NIST SP 800-56C — Key Derivation](https://csrc.nist.gov/pubs/sp/800/56/c/r2/final)
* [HKDF — RFC 5869](https://datatracker.ietf.org/doc/html/rfc5869)
* [PBKDF2 — RFC 8018](https://datatracker.ietf.org/doc/html/rfc8018)
* [Argon2 — RFC 9106](https://datatracker.ietf.org/doc/html/rfc9106)
* [HPKE — RFC 9180](https://datatracker.ietf.org/doc/html/rfc9180)
* [W3C Web Cryptography API](https://www.w3.org/TR/WebCrypto/)
* [MDN SubtleCrypto.generateKey()](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/generateKey)
* [NIST SP 800-90A — Random Bit Generation](https://csrc.nist.gov/pubs/sp/800/90/a/r1/final)
* [NIST FIPS 203 — ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
* [NIST FIPS 204 — ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)
* [NIST FIPS 205 — SLH-DSA](https://csrc.nist.gov/pubs/fips/205/final)
