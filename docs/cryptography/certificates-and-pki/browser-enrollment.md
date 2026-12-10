# Browser-based key generation and enrollment

A browser application can generate a key pair, construct a CSR (certificate signing request), submit it to an enrollment service, and receive an issued certificate. It does not need to run OpenSSL locally. It does need a carefully designed boundary between browser code, private-key storage, the enrollment backend, and the CA.

*Audience: engineers evaluating browser-side enrollment for managed user or device certificates. Assumes: CSR and X.509 basics — see [X.509 certificates and PKI foundations](/docs/cryptography/certificates-and-pki/foundations.md) and [understand the certificate request](/docs/cryptography/certificates-and-pki/foundations.md#understand-the-certificate-request) for the request structure this page builds on.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/certificates-and-pki/browser-enrollment).

This pattern is most relevant to managed user or device enrollment. It is usually not the simplest way to provision an ordinary public TLS server certificate, whose private key belongs on the serving endpoint.

## Draw the trust architecture first[​](#draw-the-trust-architecture-first "Direct link to Draw the trust architecture first")

A browser-generated private key stays in the browser; only the public key in a signed CSR crosses to the enrollment backend.

The CSR signature proves possession of the private key corresponding to the CSR. It does not authenticate the browser user or authorize the requested DNS names, device identity, or certificate purpose. The enrollment backend must enforce those policies independently.

Never generate a private key in the browser and then upload it “for safekeeping” unless key escrow is an explicit, separately threat-modeled requirement. Ordinary CSR enrollment needs only the public key and signed request.

## Use Web Crypto for platform cryptography[​](#use-web-crypto-for-platform-cryptography "Direct link to Use Web Crypto for platform cryptography")

Modern browsers expose the Web Crypto API through `crypto.subtle` in secure contexts. Depending on browser and algorithm support, it can:

* generate RSA or elliptic-curve key pairs;
* create and verify signatures;
* export public keys in SubjectPublicKeyInfo (SPKI) form;
* mark private keys non-extractable; and
* use the browser's cryptographic random source through `crypto.getRandomValues()`.

Web Crypto is a cryptographic API, not a complete PKI API. It does not provide a general browser-native operation for building and issuing X.509 certificates or PKCS #10 CSRs. A maintained ASN.1/PKIX library or an enrollment-specific implementation must construct the correct DER structure and use the signing interface appropriately.

"Construct a CSR in the browser" therefore means combining the two: a maintained ASN.1/PKIX JavaScript library builds and encodes the CSR structure, while Web Crypto generates the key pair and signs the CSR. The private key stays in the browser as a `CryptoKey`; only the public key inside the signed CSR crosses to the enrollment backend.

Do not infer universal algorithm support from OpenSSL capabilities. Web Crypto algorithm availability, X.509 profile support, CA acceptance, and TLS client support are separate questions. Feature-detect the exact operation and test target browsers.

## Decide where the key lives[​](#decide-where-the-key-lives "Direct link to Decide where the key lives")

A non-extractable Web Crypto private key prevents ordinary JavaScript from exporting its raw key material. The public key remains available for a CSR. This can reduce accidental disclosure, but it is not a complete security boundary.

Design for these lifecycle constraints:

* `CryptoKey` handles can be persisted using browser storage mechanisms such as IndexedDB, subject to browser behavior and origin scoping.
* Clearing site data, changing origins, using another device, or restoring to another browser can make the key unavailable.
* Extractability normally cannot be relaxed later; export and recovery requirements must be decided at generation.
* Non-extractable does not necessarily mean hardware-backed, attested, or protected from someone with device-level access.
* Code running in the same origin may still invoke signing operations with the key.
* There is no general browser API for provisioning arbitrary keys into smart cards or secure elements.

WebAuthn credentials and passkeys serve a different authentication protocol. Do not assume a WebAuthn private key can be repurposed for an arbitrary X.509 CSR or exported for general signing.

If the key is lost — site data cleared, origin changed, device replaced — recovery is a fresh enrollment, not a silent key swap:

1. Revoke the certificate bound to the lost key, so the old credential stops working everywhere.
2. Reauthenticate the user or device at the enrollment backend; possession of the old certificate is not authentication.
3. Generate a new key pair in the browser and submit a new CSR through the normal authorization checks.
4. Install the newly issued certificate and retire the old key material. Never attach a newly generated key to the old identity without step 2.

## Compare JavaScript and WebAssembly honestly[​](#compare-javascript-and-webassembly-honestly "Direct link to Compare JavaScript and WebAssembly honestly")

A CSR generator needs both cryptographic operations and ASN.1 DER encoding. JavaScript and WebAssembly (WASM) can each provide parts of that implementation.

| Consideration                  | JavaScript + Web Crypto                                                         | WASM-based implementation                                                               |
| ------------------------------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Key generation and signing** | Can use browser-managed cryptography and non-extractable keys                   | May call Web Crypto through JavaScript, or implement key handling inside WASM           |
| **ASN.1 / X.509 handling**     | Requires a reviewed library or focused encoder                                  | Can reuse a compatible native-language library after a WASM portability review          |
| **Performance**                | Usually sufficient; native Web Crypto handles expensive conventional operations | Can help CPU-intensive parsing or algorithms unavailable natively, but must be measured |
| **Code reuse**                 | Shares the JavaScript ecosystem                                                 | Can share logic with CLI or backend implementations                                     |
| **Payload and integration**    | Often simpler and smaller                                                       | Adds module size, JS/WASM bindings, and build complexity                                |
| **Debugging and assurance**    | Browser-native tooling                                                          | More complex source mapping, runtime inspection, and reproducible-build requirements    |
| **Security**                   | Depends on implementation and origin integrity                                  | Not automatically safer, isolated, constant-time, or free of side channels              |

WASM is not a separate trust domain from the hosting page. Malicious same-origin JavaScript can interact with the module, alter its inputs, request signatures, or capture exported data. WASM memory safety and zeroization behavior depend on the language, compiler, allocator, libraries, and runtime; they should not be assumed.

If a WASM library requires a raw PKCS #8 private key, it may be incompatible with the goal of keeping a Web Crypto private key non-extractable. An architecture that performs CSR signing through Web Crypto while using a library only for public structures preserves that option.

Compiling OpenSSL itself to WASM does not make browser enrollment equivalent to native OpenSSL. Providers, entropy sources, key storage, platform integration, and supported algorithms require separate validation.

## Protect the enrollment origin[​](#protect-the-enrollment-origin "Direct link to Protect the enrollment origin")

Browser-delivered cryptography inherits the security of the code-delivery channel and the origin. Use:

* HTTPS and a secure context;
* a restrictive Content Security Policy and sound XSS prevention;
* minimal third-party scripts and tightly reviewed dependencies;
* no analytics, session-replay, tag-manager, or support scripts on key-enrollment pages unless explicitly approved;
* protected build and deployment pipelines with reproducible artifacts where practical;
* explicit network allowlists so private keys and sensitive metadata cannot be posted elsewhere; and
* clear separation between enrollment and unrelated applications sharing an origin.

Non-extractable keys do not prevent malicious code from requesting fraudulent signatures. Script injection, a compromised application server, a malicious dependency, or an untrusted browser extension can undermine enrollment even when the cryptographic implementation is correct.

A downloaded offline HTML/WASM tool changes some delivery risks but introduces provenance, update, and local-file integration challenges. It is not automatically more trustworthy than a well-controlled web origin.

## Keep certificate policy on the backend[​](#keep-certificate-policy-on-the-backend "Direct link to Keep certificate policy on the backend")

The browser may propose subject and SAN values, but the enrollment backend should derive or constrain them using authenticated context:

1. Parse DER strictly and reject malformed or trailing data.
2. Verify the CSR self-signature and allowed subject-key algorithm.
3. Authenticate the enrollment session or device independently.
4. Authorize every requested identity, usage, and certificate profile.
5. Ignore unexpected CSR attributes rather than passing them blindly to the CA.
6. Bind the request to an enrollment transaction, expiry, and anti-replay policy.
7. Record an audit event without logging private keys or sensitive request metadata.
8. Validate the CA response before returning it to the browser or target endpoint.

A CSR can be publicly parseable. Avoid embedding unnecessary personal or internal infrastructure data in it, and do not treat Base64 PEM encoding as confidentiality.

## Plan installation and recovery[​](#plan-installation-and-recovery "Direct link to Plan installation and recovery")

Receiving a certificate is not the same as making it usable:

* A server certificate still needs deployment beside the matching server-held private key.
* A browser-issued client certificate may require platform-specific installation, and ordinary JavaScript cannot silently install it into arbitrary system trust or client-certificate stores.
* A non-extractable browser key may be usable only by the enrollment origin rather than by native applications.
* Certificate renewal must locate the original key or deliberately rekey and reauthorize.
* Revocation must be available when a device is lost, storage is cleared, an origin is compromised, or a user leaves.

Define these behaviors before choosing browser key generation. Otherwise, a technically valid CSR can produce a certificate that no intended client can use.

## Choose the pattern deliberately[​](#choose-the-pattern-deliberately "Direct link to Choose the pattern deliberately")

Browser enrollment is a reasonable candidate when:

* the user or device should retain local private-key custody;
* target browsers and required algorithms are controlled and tested;
* the certificate consumer can actually access the generated key;
* the backend enforces enrollment authorization; and
* loss, renewal, revocation, and recovery have explicit workflows.

Prefer endpoint-native or platform enrollment when hardware-backed key attestation, operating-system certificate stores, unattended server renewal, cross-application use, or managed device policy is required. A browser UI can still initiate those workflows without implementing the cryptographic key store itself.

## Next[​](#next "Direct link to Next")

* Revisit [X.509 certificates and PKI](/docs/cryptography/certificates-and-pki/foundations.md) for the certificate fields, extensions, and trust chain this page assumes.
* Compare with [creating certificate requests with OpenSSL](/docs/cryptography/certificates-and-pki/certificate-requests.md) for the endpoint-native equivalent of the same CSR workflow.
* See [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) for how an issued browser certificate is checked by relying parties, and [certificate lifecycle and PKI operations](/docs/cryptography/certificates-and-pki/lifecycle.md) for renewal, rekeying, and revocation at scale.

## References[​](#references "Direct link to References")

* [W3C Web Cryptography API](https://www.w3.org/TR/webcrypto/)
* [PKCS #10 Certification Request Syntax — RFC 2986](https://www.rfc-editor.org/info/rfc2986)
* [X.509 Certificate and CRL Profile — RFC 5280](https://www.rfc-editor.org/info/rfc5280)
* [W3C Secure Contexts](https://www.w3.org/TR/secure-contexts/)
* [Web Authentication (WebAuthn)](https://www.w3.org/TR/webauthn-3/)
* [WebAssembly security documentation](https://webassembly.org/docs/security/)
