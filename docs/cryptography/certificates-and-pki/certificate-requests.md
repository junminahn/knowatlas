# Create certificate requests with OpenSSL

OpenSSL can generate keys and PKCS #10 certificate signing requests (CSRs), inspect their contents, and verify their self-signatures. The commands below use OpenSSL 3 syntax, link to the OpenSSL 3.5 reference documentation, and use example names in the reserved `.example` domain. Check the documentation for the exact version and providers installed locally.

*Audience: operators issuing certificates with OpenSSL 3. Assumes: a working OpenSSL installation and the CSR structure from [understand the certificate request](/docs/cryptography/certificates-and-pki/foundations.md#understand-the-certificate-request); commands state their purpose, and inspection sections show the output to expect.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/certificates-and-pki/certificate-requests).

A successful CSR is only an enrollment input. The CA (certification authority) decides whether to issue, which extensions to include, its own signature algorithm, and the certificate's validity and chain.

## Define the request before running commands[​](#define-the-request-before-running-commands "Direct link to Define the request before running commands")

Confirm the CA's certificate profile and the service's requirements:

* accepted subject-key algorithms and sizes;
* subject attributes required by policy;
* every DNS, IP, URI, or other identity that must appear in the subject alternative names (SANs);
* intended Key Usage and Extended Key Usage;
* whether renewal may reuse a key or requires a new one;
* submission format, enrollment authentication, and returned chain format; and
* where the private key will be generated, stored, backed up, and retired.

Key Usage and Extended Key Usage are *requested* extensions, not settings the applicant imposes: add them to a request with repeated `-addext` options when the CA profile accepts CSR extensions, for example `-addext "keyUsage=critical,digitalSignature,keyEncipherment"` and `-addext "extendedKeyUsage=serverAuth"`. The CA still decides which requested extensions appear in the issued certificate.

Generate the key on the system or cryptographic module that should own it whenever practical. Moving a key through workstations, tickets, chat, source control, or deployment pipelines increases its exposure. Run the key-generation commands in a directory reserved for key material with restrictive permissions, and set restrictive permissions on the private-key file immediately if your umask would make it broadly readable.

## Generate an RSA key and CSR[​](#generate-an-rsa-key-and-csr "Direct link to Generate an RSA key and CSR")

The following example creates a 2048-bit RSA private key, encrypts the key file with a prompted passphrase, and creates a CSR signed with SHA-256:

```
openssl genpkey -algorithm RSA \

  -pkeyopt rsa_keygen_bits:2048 \

  -aes-256-cbc -out service-private.key



openssl req -new \

  -key service-private.key \

  -sha256 \

  -subj "/CN=service.example" \

  -addext "subjectAltName=DNS:service.example,DNS:www.service.example" \

  -out service-request.csr
```

The resulting CSR should report:

```
Public Key Algorithm: rsaEncryption

Public-Key: (2048 bit)

Signature Algorithm: sha256WithRSAEncryption
```

Obtain them with `openssl req -in service-request.csr -noout -text` (see [Inspect and verify the CSR](#inspect-and-verify-the-csr)). These values describe the **subject key** and the **CSR self-signature**. They do not prescribe the issuing CA's signature algorithm. Despite its historical name, `sha256WithRSAEncryption` is a signature algorithm, not certificate encryption.

An encrypted private-key file protects key material at rest only when its passphrase remains separate and protected. Use appropriate operating-system permissions or a managed key store as well. Automation should retrieve secrets through an approved mechanism rather than placing passphrases directly in command lines, logs, or repository files.

`openssl req -new -newkey ...` can combine key generation and CSR creation; this guide separates them to make key custody explicit. `openssl req -new -key ...` uses an existing key. In contrast, `openssl req -x509 ...` creates a self-signed certificate rather than a CSR and should not be submitted as an ordinary PKCS #10 request.

## Reuse an existing private key[​](#reuse-an-existing-private-key "Direct link to Reuse an existing private key")

When policy permits key reuse, create a new CSR from the existing key:

```
openssl req -new \

  -key existing-private.key \

  -sha256 \

  -subj "/CN=service.example" \

  -addext "subjectAltName=DNS:service.example,DNS:www.service.example" \

  -out renewed-request.csr
```

Reusing a key and generating a replacement key are different operational choices:

| Choice                 | Benefit                                                                | Cost and risk                                                                      |
| ---------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **Reuse the key**      | Preserves continuity for systems deliberately bound to that public key | Extends exposure to any historical key compromise and does not provide rekeying    |
| **Generate a new key** | Limits key lifetime and removes dependence on older key custody        | Requires deployment coordination and updates to any legitimate public-key bindings |

Do not generate a new key and then deploy an old certificate, or reuse an old CSR with a different key. The public keys must match.

A fresh CSR does not renew anything by itself. A CA must issue a replacement certificate, and the service must deploy it before the old certificate expires.

## Generate an ECDSA request where supported[​](#generate-an-ecdsa-request-where-supported "Direct link to Generate an ECDSA request where supported")

For a CA and relying-party ecosystem that supports ECDSA P-256, first run the discovery commands in [Discover local OpenSSL capabilities](#discover-local-openssl-capabilities) and confirm this installation actually exposes EC support (an active provider listing EC public-key algorithms); if it does not, use the RSA procedure above or a supported OpenSSL installation rather than assuming P-256 generation will work:

```
openssl genpkey -algorithm EC \

  -pkeyopt ec_paramgen_curve:P-256 \

  -aes-256-cbc -out service-ec-private.key



openssl req -new \

  -key service-ec-private.key \

  -sha256 \

  -subj "/CN=service.example" \

  -addext "subjectAltName=DNS:service.example" \

  -out service-ec-request.csr
```

The text output will use different algorithm names, such as `id-ecPublicKey` and `ecdsa-with-SHA256`. That is expected; compatibility with the CA and all relying parties matters more than making output look like an RSA request.

Do not add `-sha256` mechanically to every key type. Ed25519, Ed448, and ML-DSA define their own signing procedures. RSA-PSS also requires explicit, policy-compatible signature parameters rather than being interchangeable with the RSA PKCS #1 v1.5 name above. See [digital signatures](/docs/cryptography/algorithms.md#digital-signatures) for the family-level distinctions.

## Use a configuration file for repeatable requests[​](#use-a-configuration-file-for-repeatable-requests "Direct link to Use a configuration file for repeatable requests")

For multiple names or repeatable automation, keep non-secret request data in a reviewed configuration file:

```
[req]

distinguished_name = request_subject

prompt = no

req_extensions = request_extensions



[request_subject]

CN = service.example



[request_extensions]

subjectAltName = @service_names



[service_names]

DNS.1 = service.example

DNS.2 = www.service.example
```

Create the request with:

```
openssl req -new \

  -key service-private.key \

  -sha256 \

  -config service-request.cnf \

  -out service-request.csr
```

Treat configuration generation as part of the security boundary. Validate names and templates rather than inserting untrusted input into OpenSSL configuration syntax. Do not store private-key passphrases in this file.

Use typed SAN entries for each identity. For example, an IP literal uses `IP:192.0.2.10`, while a DNS name uses `DNS:service.example`; do not encode an IP address as a DNS SAN and hope every client interprets it as intended. Only request identities that the CA authorizes and the service actually needs.

Requested extensions are not automatically accepted or copied by a CA. Inspect the issued certificate instead of assuming it matches the CSR.

## Inspect and verify the CSR[​](#inspect-and-verify-the-csr "Direct link to Inspect and verify the CSR")

Print the complete request in a readable form:

```
openssl req -in service-request.csr -noout -text
```

Verify the CSR self-signature:

```
openssl req -in service-request.csr -noout -verify
```

A successful result such as `Certificate request self-signature verify OK` means the CSR signature matches its embedded public key. It does **not** mean that a CA trusts the requester or approves the requested names.

For targeted checks:

```
openssl req -in service-request.csr -noout -subject -nameopt RFC2253

openssl req -in service-request.csr -noout -pubkey
```

Check the full text output for SAN, algorithm, key size, and unexpected attributes before submission. CSRs are not secret in the private-key sense, but their identity and infrastructure metadata can still be sensitive.

## Confirm that a key, CSR, and certificate match[​](#confirm-that-a-key-csr-and-certificate-match "Direct link to Confirm that a key, CSR, and certificate match")

Compare digests of their DER-encoded public keys rather than comparing private-key files or RSA-only modulus output:

```
openssl pkey -in service-private.key -pubout -outform DER | openssl dgst -sha256

openssl req -in service-request.csr -noout -pubkey \

  | openssl pkey -pubin -outform DER | openssl dgst -sha256

openssl x509 -in service-certificate.pem -noout -pubkey \

  | openssl pkey -pubin -outform DER | openssl dgst -sha256
```

All three digest values must be identical when they represent the same key. A match proves key consistency, not certificate validity or trust.

After issuance, inspect the certificate separately:

```
openssl x509 -in service-certificate.pem -noout -text

openssl x509 -in service-certificate.pem -noout \

  -subject -issuer -dates -serial -fingerprint -sha256

openssl x509 -in service-certificate.pem -noout \

  -ext subjectAltName,extendedKeyUsage
```

Confirm that the CA included the expected identities and usages, then validate the chain and service identity as described in [validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md).

## Discover local OpenSSL capabilities[​](#discover-local-openssl-capabilities "Direct link to Discover local OpenSSL capabilities")

Available algorithms depend on the OpenSSL version, enabled providers, local policy, and distribution backports. Inspect the actual installation instead of relying on a generic algorithm list:

```
openssl version -a

openssl list -providers

openssl list -public-key-algorithms

openssl list -signature-algorithms

openssl list -digest-algorithms

openssl list -cipher-algorithms
```

Not everything in these lists is suitable for a CSR. Digest and symmetric-cipher algorithms do not become certificate public-key algorithms merely because OpenSSL lists them. Distribution upgrades should use supported packages or an isolated installation; avoid replacing operating-system cryptographic libraries with an untested local build.

## Common request failures[​](#common-request-failures "Direct link to Common request failures")

Each failure below is paired with the corrective action:

* Omitting SAN and placing a hostname only in Common Name — add every identity as a typed SAN (`subjectAltName`); do not rely on CN.
* Requesting every possible alias instead of the smallest useful identity set — request only identities the service is authorized to prove and actually serves.
* Assuming the CSR signature algorithm controls the CA certificate signature — choose digest/signature options for the CSR only; the CA selects its own signing algorithm.
* Reusing an old CSR after generating a replacement key — create a fresh CSR from the current key; never submit a CSR whose public key does not match the deployed private key.
* Treating proof of possession as proof of domain or organization control — complete the CA's enrollment authentication and domain/organization validation separately; a CSR signature proves key possession only.
* Selecting SHA-1, MD5, or an algorithm outside the CA profile for a new request — use a profile-accepted modern algorithm (the examples use SHA-256 where the suite allows a digest option).
* Applying an RSA digest option to algorithms with a fixed signing procedure — omit `-sha256` for EdDSA/ML-DSA and follow the suite's parameter rules for RSA-PSS.
* Assuming every requested extension will be copied into the certificate — inspect the issued certificate and confirm each identity and usage you depend on.
* Uploading the private key to the CA or including it in ordinary CSR submissions — submit only the CSR; generate and keep the key on its owning system.
* Losing the only key after the CA issues the certificate — protect key material with the backup/retirement plan defined before generation; a lost key means re-enrollment, not key recovery from the CA.
* Using a self-signed test certificate as a production substitute without an explicit trust design — only do so where every relying party is deliberately configured to trust it (for example a controlled test environment), never as a silent stand-in for CA issuance.

## Next[​](#next "Direct link to Next")

* Continue to [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) for checking the issued certificate at a relying party.
* Revisit [understand the certificate request](/docs/cryptography/certificates-and-pki/foundations.md#understand-the-certificate-request) if a field or signature role is unclear.

## References[​](#references "Direct link to References")

* [OpenSSL `req` command](https://docs.openssl.org/3.5/man1/openssl-req/)
* [OpenSSL `genpkey` command](https://docs.openssl.org/3.5/man1/openssl-genpkey/)
* [OpenSSL `x509` command](https://docs.openssl.org/3.5/man1/openssl-x509/)
* [PKCS #10 — RFC 2986](https://www.rfc-editor.org/info/rfc2986)
* [TLS Service Identity — RFC 9525](https://www.rfc-editor.org/info/rfc9525)
