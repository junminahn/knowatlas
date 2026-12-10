# X.509 certificates and PKI

An X.509 certificate is a signed data structure that binds a **public key** to a subject and a set of constraints. A public key infrastructure (PKI) is the broader system that issues, distributes, validates, renews, and revokes those certificates.

*Audience: engineers who deploy or validate certificates. Assumes: basic public-key signatures — see [Cryptography in web systems](/docs/cryptography/overview.md#digital-signatures); certificate structure is built from first principles.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/certificates-and-pki/foundations).

The infrastructure includes more than cryptography: certificate authorities, registration and approval processes, policies, trust stores, revocation services, key custody, auditing, and operational ownership all affect the result.

## Start with the actors[​](#start-with-the-actors "Direct link to Start with the actors")

| Actor                            | Responsibility                                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Subject / end entity**         | Controls the private key and uses the certificate for a defined purpose, such as a TLS server or client                 |
| **Relying party**                | Validates the certificate and decides whether its identity and key are acceptable for an operation                      |
| **Certification authority (CA)** | Verifies requests according to policy and signs certificates or revocation information                                  |
| **Registration authority (RA)**  | Optionally performs enrollment and identity checks on behalf of a CA                                                    |
| **Trust anchor**                 | A public key and associated name, usually represented by a root CA certificate, explicitly trusted by the relying party |
| **Intermediate CA**              | A CA certified by another CA and used to issue lower-level CA or end-entity certificates                                |

Terminology used below: the **subject** is the bound name entity in this table, and its **constraints** are expressed through extensions and usages. For TLS and other service identities, the Subject Alternative Name (SAN) extension normally carries the name a relying party actually checks — see [Use extensions to constrain meaning](#use-extensions-to-constrain-meaning).

A **public PKI** participates in a broadly distributed trust ecosystem such as the Web PKI. A **private PKI** serves a controlled organization or technical domain and requires its trust anchors to be distributed deliberately. The certificate format can be the same while issuance policy and trust distribution differ substantially.

A self-signed certificate is signed with its own subject private key. That signature proves internal key consistency; it does not make the certificate trusted. A self-signed certificate can still be useful as an explicitly configured trust anchor or in a controlled test environment.

## Read a certificate by field[​](#read-a-certificate-by-field "Direct link to Read a certificate by field")

A typical X.509 v3 certificate contains:

| Field                       | Meaning                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Version**                 | Certificate structure version, normally v3 when extensions are used                                                                                                                                           |
| **Serial number**           | Identifier assigned by the issuing CA                                                                                                                                                                         |
| **Issuer**                  | Name of the issuing CA                                                                                                                                                                                        |
| **Subject**                 | Name attributes associated with the subject; it is not the general-purpose service-hostname field                                                                                                             |
| **Validity**                | `notBefore` and `notAfter` interval                                                                                                                                                                           |
| **Subject Public Key Info** | The subject's public key, algorithm identifier, and parameters                                                                                                                                                |
| **Extensions**              | Constraints and metadata such as SAN, Key Usage, and Extended Key Usage                                                                                                                                       |
| **Signature algorithm**     | Algorithm the issuer used to sign the certificate                                                                                                                                                             |
| **Signature value**         | The issuer's signature over the DER (Distinguished Encoding Rules) encoding of the certificate's **TBSCertificate** portion — every field above except the signature algorithm and signature value themselves |

The certificate contains a public key, not the corresponding private key. It can normally be distributed publicly, although its identity fields may still reveal information useful for inventory or privacy analysis.

### Three algorithm roles are independent[​](#three-algorithm-roles-are-independent "Direct link to Three algorithm roles are independent")

Certificate work often mixes three different algorithm fields:

| Value                               | Owned or selected by                        | Example                                                     |
| ----------------------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| **Subject public-key algorithm**    | Certificate requester, subject to CA policy | RSA 2048 or ECDSA P-256                                     |
| **CSR signature algorithm**         | Requester using the subject private key     | `sha256WithRSAEncryption`                                   |
| **Certificate signature algorithm** | Issuing CA using its own private key        | ECDSA with SHA-384, RSA-PSS, or another supported algorithm |

They do not have to match. An RSA subject key can appear in a certificate signed by an ECDSA CA. Requesting SHA-256 for a CSR does not require the CA to use RSA or SHA-256 for the issued certificate.

The CSR signature and certificate signature use different keys and may use different algorithms.

The historical name `sha256WithRSAEncryption` denotes an RSA PKCS #1 v1.5 signature using SHA-256. It does **not** mean that the certificate or CSR is encrypted. Many signature schemes incorporate hashing, but algorithms such as Ed25519 and ML-DSA define their own signing procedure rather than accepting an arbitrary separate digest option. See [cryptographic foundations](/docs/cryptography/overview.md#digital-signatures) and [choosing cryptographic algorithms](/docs/cryptography/algorithms.md#digital-signatures).

## Understand the certificate request[​](#understand-the-certificate-request "Direct link to Understand the certificate request")

A common CSR uses the PKCS #10 format. It normally contains:

* requested subject attributes;
* the subject public key;
* requested attributes or extensions, such as Subject Alternative Name; and
* a signature created with the corresponding private key.

The CSR signature provides **proof of possession** of the private key and detects malformed or altered request content. It does not prove control of a domain, organization, device, or user identity. The CA or RA must perform those checks independently and decide which requested fields may appear in the certificate.

```
Subject                                      CA / RA

  │                                             │

  ├─ Generate and protect a private key         │

  ├─ Create a CSR containing the public key     │

  ├─ Sign and submit the CSR ──────────────────▶│

  │                                             ├─ Authenticate enrollment

  │                                             ├─ Validate requested identities

  │                                             └─ Apply issuance policy

  │◀──────────────── Receive signed certificate ┤

  ├─ Verify key, names, chain, and policy       │

  └─ Deploy certificate while retaining key custody
```

The CSR is not a certificate, and submitting one is not the end of renewal. The requester still needs to validate, deploy, and monitor the issued certificate.

## Use extensions to constrain meaning[​](#use-extensions-to-constrain-meaning "Direct link to Use extensions to constrain meaning")

Common extensions include:

| Extension                              | Purpose                                                                                               |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Subject Alternative Name (SAN)**     | Typed identities such as DNS names, IP addresses, URIs, or email addresses                            |
| **Key Usage**                          | Permitted cryptographic operations, such as digital signatures or certificate signing                 |
| **Extended Key Usage (EKU)**           | Application purposes, such as TLS server or client authentication                                     |
| **Basic Constraints**                  | Whether the subject is a CA and, where applicable, a certification-path length limit                  |
| **Subject / Authority Key Identifier** | Helps identify keys and construct certification paths                                                 |
| **CRL Distribution Points / AIA**      | Locations for revocation or issuer information; their presence does not guarantee validation succeeds |

For TLS service identity, use the appropriate SAN entry. A DNS name belongs in a `dNSName` SAN; an IP address belongs in an `iPAddress` SAN. Do not rely on the subject Common Name as a substitute. Keep names and usages as narrow as the service allows.

An extension marked **critical** tells a validator that it must understand and enforce that extension. Marking an extension critical does not make an unsupported system interoperable.

## Separate structure from encoding[​](#separate-structure-from-encoding "Direct link to Separate structure from encoding")

ASN.1 describes certificate and CSR structures. Encodings represent those structures as bytes or text:

| Term                        | What it means                                                                            | Security property                                   |
| --------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------- |
| **DER**                     | Distinguished Encoding Rules: a deterministic binary ASN.1 encoding                      | None by itself                                      |
| **PEM**                     | A textual representation with Base64-encoded data and labels such as `BEGIN CERTIFICATE` | None by itself                                      |
| **Base64 / Base64URL**      | Reversible encodings of bytes into text alphabets                                        | No encryption, integrity, or authenticity           |
| **PKCS #7 / CMS container** | A structure often used to carry certificates or signed data                              | Depends on the contained objects and verification   |
| **PKCS #12 container**      | A container commonly used for certificates and private keys                              | Depends on protection settings and password custody |

File extensions such as `.crt`, `.cer`, `.pem`, `.key`, and `.csr` are conventions, not reliable descriptions of their contents. Inspect the actual format and labels. A file containing a private key needs a fundamentally different handling policy from a public certificate.

See [encoding versus encryption and hashing](/docs/cryptography/overview.md#encoding-is-not-a-security-operation) for the general distinction.

## Follow the trust chain[​](#follow-the-trust-chain "Direct link to Follow the trust chain")

A common TLS chain is:

Trust comes from the relying party's preconfigured trust anchor, not from a root presented by the server.

The root is trusted because it was securely installed in a trust store, not because the server presented it. A server commonly sends the leaf certificate and required intermediates; the relying party uses its own trust anchors.

This diagram is a logical example, not the only possible path. Cross-signing and locally cached intermediates can create alternate paths through different issuers. Path building and validation may therefore select different chains across relying parties even when they receive the same leaf certificate.

A valid chain is necessary but not sufficient. The relying party must also check validity intervals, allowed usages, constraints, the expected service identity, and applicable revocation policy. [Validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) develops that process.

## What a certificate does—and does not—establish[​](#what-a-certificate-doesand-does-notestablish "Direct link to What a certificate does—and does not—establish")

A successfully validated certificate can establish that a trusted CA certified a binding between a public key, an identity, and defined usages under its policy. The TLS peer must also prove control of the corresponding private key.

It does not establish that:

* the service is honest, uncompromised, or authorized for every application action;
* the private key has never been copied or misused;
* data remains confidential after TLS termination;
* every requested CSR field was accepted by the CA;
* a certificate is appropriate outside its validated purpose; or
* a PEM label, Base64 payload, or self-signature makes an object trustworthy.

Certificate-based authentication and application authorization remain separate decisions.

## Continue through the lifecycle[​](#continue-through-the-lifecycle "Direct link to Continue through the lifecycle")

* [Create and verify CSRs with OpenSSL](/docs/cryptography/certificates-and-pki/certificate-requests.md)
* [Validate and deploy certificate chains](/docs/cryptography/certificates-and-pki/validation-and-deployment.md)
* [Operate certificates through their lifecycle](/docs/cryptography/certificates-and-pki/lifecycle.md)
* [Evaluate post-quantum certificates](/docs/cryptography/certificates-and-pki/post-quantum.md)
* [Design browser-based enrollment](/docs/cryptography/certificates-and-pki/browser-enrollment.md)

## Next[​](#next "Direct link to Next")

* Continue to [Create certificate requests with OpenSSL](/docs/cryptography/certificates-and-pki/certificate-requests.md) to build the CSR structure described above.
* Then see [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) for how relying parties check the issued certificate.

## Standards and further reading[​](#standards-and-further-reading "Direct link to Standards and further reading")

* [Internet X.509 PKI Certificate and CRL Profile — RFC 5280](https://www.rfc-editor.org/info/rfc5280)
* [TLS Service Identity — RFC 9525](https://www.rfc-editor.org/info/rfc9525)
* [PKCS #10 Certification Request Syntax — RFC 2986](https://www.rfc-editor.org/info/rfc2986)
* [Textual Encodings of PKIX, PKCS, and CMS Structures — RFC 7468](https://www.rfc-editor.org/info/rfc7468)
* [Base16, Base32, and Base64 Data Encodings — RFC 4648](https://www.rfc-editor.org/info/rfc4648)
* [Certificate Policy and Certification Practices Framework — RFC 3647](https://www.rfc-editor.org/info/rfc3647)
