# Post-quantum certificates and migration

Post-quantum cryptography (PQC) addresses cryptographic systems believed to resist relevant attacks by sufficiently capable quantum computers as well as classical computers. Migrating a PKI is not a matter of generating a different certificate signing request (CSR): key generation, certificate profiles, CA issuance, TLS behavior, relying-party validation, and trust infrastructure must all interoperate.

*Audience: engineers planning cryptographic migration. Assumes: the signature and key-establishment choices in [Choosing cryptographic algorithms](/docs/cryptography/algorithms.md); migration sequencing is developed here.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/certificates-and-pki/post-quantum).

Ecosystem status

Protocol support and browser/CA policy are evolving. This guide was last reviewed in **December 2026** and deliberately avoids a browser-version support matrix. Verify current primary documentation for every target client and CA before deployment.

## Separate key establishment from authentication[​](#separate-key-establishment-from-authentication "Direct link to Separate key establishment from authentication")

Two NIST-standardized algorithms often appear in TLS discussions:

| Algorithm  | Full name                                        | Role                                                               |
| ---------- | ------------------------------------------------ | ------------------------------------------------------------------ |
| **ML-KEM** | Module-Lattice-Based Key-Encapsulation Mechanism | Establishes shared key material; standardized as FIPS 203          |
| **ML-DSA** | Module-Lattice-Based Digital Signature Algorithm | Produces and verifies digital signatures; standardized as FIPS 204 |

They solve different problems:

* **Key establishment** protects the confidentiality of a session against future decryption when used in an appropriate protocol.
* **Digital signatures** authenticate certificates, revocation information, and protocol messages.

A TLS connection using a hybrid classical + ML-KEM key exchange can still use conventional RSA or ECDSA certificates. Post-quantum key establishment therefore does **not** imply post-quantum certificate authentication.

Post-quantum key establishment and certificate authentication are independent TLS properties.

The threat timing also differs. “Harvest now, decrypt later” primarily drives confidentiality migration because recorded traffic may be decrypted in the future. Signature migration addresses future forgery of certificates and authentication exchanges, as well as the long operational lifetime of roots and trust anchors.

## Understand ML-DSA without treating it as a drop-in RSA replacement[​](#understand-ml-dsa-without-treating-it-as-a-drop-in-rsa-replacement "Direct link to Understand ML-DSA without treating it as a drop-in RSA replacement")

ML-DSA was developed from the Dilithium design family, but standardized ML-DSA is not interchangeable with earlier Dilithium implementations. It defines three parameter sets:

| Parameter set | NIST PQC security category |
| ------------- | -------------------------- |
| **ML-DSA-44** | Category 2                 |
| **ML-DSA-65** | Category 3                 |
| **ML-DSA-87** | Category 5                 |

These category numbers are not key sizes or simple “bits of security.” Selection should follow system policy, interoperability, and performance testing rather than choosing the largest value by default.

ML-DSA generally has larger public keys and signatures than conventional ECDSA or RSA. The effect multiplies across certificate chains, revocation objects, and handshake messages. Measure parsing limits, handshake size, fragmentation, memory, storage, signing latency, and hardware-module support in the real deployment.

[RFC 9881](https://www.rfc-editor.org/info/rfc9881) defines conventional X.509 identifiers for pure ML-DSA subject keys and signatures, not HashML-DSA. Standardization of a representation does not mean that every X.509 library, TLS stack, CA, or browser implements it.

ML-KEM public keys also have an X.509 representation under [RFC 9935](https://www.rfc-editor.org/info/rfc9935), but an ML-KEM certificate is not a drop-in replacement for a TLS signing certificate. KEM-based TLS authentication requires a protocol that explicitly supports it; ordinary hybrid ML-KEM key exchange in TLS is a different mechanism.

## Evaluate every authentication layer[​](#evaluate-every-authentication-layer "Direct link to Evaluate every authentication layer")

A usable post-quantum TLS certificate design requires compatible behavior at several boundaries:

| Boundary                    | Required capability                                                                                                                                        |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Subject key generation**  | The endpoint or cryptographic module can generate and protect the selected key                                                                             |
| **CSR and enrollment**      | Tooling and CA accept the public-key algorithm and requested profile                                                                                       |
| **CA issuance**             | CA supports the subject key and its own signing algorithm, chain, certificate revocation list (CRL)/Online Certificate Status Protocol (OCSP), and policy  |
| **Serving stack**           | TLS server can load the credential and produce supported handshake signatures                                                                              |
| **Certificate negotiation** | Server and client can select compatible chains and signature algorithms where multiple credentials exist                                                   |
| **Relying party**           | Client recognizes algorithms, validates the complete path, checks identity, and trusts the anchor                                                          |
| **Operations**              | Inventory, hardware security module (HSM)/key management service (KMS) support, transparency or audit, revocation, backup, and renewal support the profile |

The subject key and issuer signature remain independent. For example, a CA with a post-quantum signing key might certify a conventional subject key, but the resulting TLS authentication is not fully post-quantum if the server still authenticates with a conventional signature. Every accepted alternative also matters: permitting a classical fallback can permit downgrade to classical authentication unless the protocol and policy prevent it.

Use this matrix when evaluating claims:

| Deployment change                              | What it can improve                                         | What it does not prove                                              |
| ---------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------- |
| Hybrid/PQ key exchange only                    | Session key-establishment resistance                        | PQ certificate or CA authentication                                 |
| PQ-signed CA chain only                        | Resistance of covered CA signatures                         | PQ security of a classical leaf's TLS signature                     |
| PQ leaf key with classical chain               | PQ capability of the leaf key                               | End-to-end PQ authentication                                        |
| PQ key exchange + compatible PQ chain and leaf | Both selected confidentiality and authentication properties | Protection from endpoints, misconfiguration, or classical fallbacks |

## Detect OpenSSL capabilities[​](#detect-openssl-capabilities "Direct link to Detect OpenSSL capabilities")

OpenSSL introduced native ML-DSA and ML-KEM support in **OpenSSL 3.5**. Actual availability still depends on the running version, enabled providers, distribution choices, and local cryptographic policy.

Inspect the installation:

```
openssl version -a

openssl list -providers

openssl list -public-key-algorithms

openssl list -kem-algorithms

openssl list -signature-algorithms

openssl list -tls-groups

openssl list -tls-signature-algorithms
```

Look for `ML-DSA-44`, `ML-DSA-65`, and `ML-DSA-87` in the relevant output. Inspect KEMs and TLS groups separately when evaluating ML-KEM. On a supporting build the expected strings are `ML-DSA-44/65/87` among signature and public-key algorithms, `ML-KEM-512/768/1024` among KEM algorithms, and hybrid TLS group names containing `MLKEM` (for example `X25519MLKEM768`) among TLS groups; absence from a list means that binary and provider set does not expose the feature, not that the algorithm is unavailable in other tooling. Primitive presence does not prove X.509 profile support, CA issuance, chain validation, TLS negotiation, or browser acceptance. Do not infer support from an unexecuted example or from the version of a different `openssl` binary on the same system.

For an isolated interoperability lab where the selected CA profile supports it (and the capability checks above found ML-DSA in this OpenSSL 3.5+ installation), a request can be created as follows. The `-aes-256-cbc` option makes key generation prompt for a passphrase, which protects the key file at rest and must be handled like any other password-hash secret — never placed in scripts or logs:

```
openssl genpkey -algorithm ML-DSA-65 \

  -aes-256-cbc -out mldsa-private.key



openssl req -new \

  -key mldsa-private.key \

  -subj "/CN=pq-test.example" \

  -addext "subjectAltName=DNS:pq-test.example" \

  -out mldsa-request.csr



openssl req -in mldsa-request.csr -noout -verify -text
```

Do not add `-sha256`: ML-DSA has its own standardized signing procedure. Generating this CSR proves local tooling capability only. It does not prove that the CA will issue the certificate or that any relying party will accept it.

Use the operating system's supported package process or an isolated, verified installation for newer tooling. Do not replace system cryptographic libraries merely to run an experiment, and verify source or package provenance before installation.

## Distinguish private PKI experiments from public deployment[​](#distinguish-private-pki-experiments-from-public-deployment "Direct link to Distinguish private PKI experiments from public deployment")

A controlled private PKI can limit the set of CAs, endpoints, clients, and trust stores. That makes interoperability testing practical without assuming public Web PKI support.

Public deployment additionally depends on:

* CA issuance policy and public trust-program requirements;
* browser and non-browser relying-party support;
* TLS and X.509 protocol profiles;
* revocation and transparency ecosystems; and
* compatibility with inspection devices, service meshes, embedded clients, and other intermediaries.

Size is an operational property, not only a cryptographic one: kilobyte-scale ML-DSA keys and signatures multiplied across a chain can exceed the initial congestion window and fragment handshakes, adding round trips or retransmissions — and, in the public Internet, interacting badly with MTU limits and middleboxes — in ways a loopback or private-LAN lab will not reproduce. Measure through representative public paths and clients, not only inside the lab.

Some ecosystems are exploring alternative certificate representations, including Merkle Tree Certificates, to address post-quantum size and transparency tradeoffs. Those designs are not interchangeable with conventional X.509 certificates. Treat them as separate protocol and trust-infrastructure work, not as a CSR option enabled by OpenSSL.

## Plan a migration rather than an algorithm switch[​](#plan-a-migration-rather-than-an-algorithm-switch "Direct link to Plan a migration rather than an algorithm switch")

1. **Inventory cryptographic dependencies.** Include roots, intermediates, leaf keys, CRLs, OCSP, enrollment, HSMs, embedded clients, and archives.
2. **Write the security objective.** Separate confidentiality lifetime, authentication lifetime, regulatory needs, and interoperability constraints.
3. **Select standardized profiles.** Use maintained protocol implementations and CA-supported formats; do not invent a hybrid certificate or signature combiner.
4. **Build an isolated test hierarchy.** Exercise root, intermediate, leaf, revocation, renewal, and failure handling—not just key generation.
5. **Measure end-to-end behavior.** Test handshake signatures, chain negotiation, sizes, latency, memory, fragmentation, logging, and every required client.
6. **Define downgrade policy.** A stronger option provides limited assurance if an attacker can force a weaker accepted alternative.
7. **Stage compatibility.** Use explicitly supported parallel credentials or protocol negotiation rather than assuming one certificate fits every client.
8. **Retain rollback and recovery.** Avoid deleting classical credentials or trust paths before the new system and its recovery procedures are proven.
9. **Track primary sources.** Record the tested versions and review dates for client, CA, protocol, and library support.

“Hybrid” can describe different standardized compositions in key establishment or authentication. It is not a universal security label, and concatenating RSA/ECDSA with ML-DSA does not automatically create a safe hybrid protocol. Where no standardized hybrid authentication profile is yet supported by your CA and clients, the supported composition is parallel credentials — separate classical and post-quantum certificates for the same identity, with negotiation and policy selecting between them (step 7) — not an invented combined signature.

## Production readiness checklist[​](#production-readiness-checklist "Direct link to Production readiness checklist")

* The CA explicitly supports the subject key, issuer signatures, chain, and enrollment profile.
* Every relying party validates the complete intended path with production trust policy.
* The serving stack supports the leaf key's TLS handshake signature, not just PEM parsing.
* Revocation, renewal, inventory, backup, and incident response work with the new algorithms.
* Size, performance, and constrained-client behavior have been measured.
* Classical alternatives and downgrade behavior are explicit and tested.
* Deployment guidance cites current protocol standards and vendor/root-program documentation.

## Next[​](#next "Direct link to Next")

* Continue to [browser-based key generation and enrollment](/docs/cryptography/certificates-and-pki/browser-enrollment.md) for a client-side enrollment pattern that must survive algorithm transitions.
* Revisit [certificate lifecycle and PKI operations](/docs/cryptography/certificates-and-pki/lifecycle.md) for the renewal and revocation machinery migration depends on.

## Standards and current primary sources[​](#standards-and-current-primary-sources "Direct link to Standards and current primary sources")

* [NIST FIPS 203 — ML-KEM](https://csrc.nist.gov/pubs/fips/203/final)
* [NIST FIPS 204 — ML-DSA](https://csrc.nist.gov/pubs/fips/204/final)
* [ML-DSA in X.509 Certificates and CRLs — RFC 9881](https://www.rfc-editor.org/info/rfc9881)
* [ML-KEM in X.509 — RFC 9935](https://www.rfc-editor.org/info/rfc9935)
* [PQ/T Hybrid Key Agreement for TLS 1.3 — RFC 10024](https://www.rfc-editor.org/info/rfc10024)
* [OpenSSL 3.5 ML-DSA guidance](https://docs.openssl.org/3.5/man7/EVP_PKEY-ML-DSA/)
* [OpenSSL 3.5 `genpkey` command](https://docs.openssl.org/3.5/man1/openssl-genpkey/)
* [OpenSSL 3.5 `list` command](https://docs.openssl.org/3.5/man1/openssl-list/)
* [Chromium post-quantum HTTPS authentication roadmap](https://www.chromium.org/Home/chromium-security/post-quantum-auth-roadmap/)
* [NIST Post-Quantum Cryptography project](https://csrc.nist.gov/projects/post-quantum-cryptography)
