# Certificate validation and deployment

A certificate is useful only when a relying party can validate it for the **intended purpose and identity**. Installing a certificate without checking that path can produce intermittent failures across browsers, runtimes, proxies, and service clients.

*Audience: engineers deploying certificates and debugging validation failures. Assumes: the trust-chain model in [foundations](/docs/cryptography/certificates-and-pki/foundations.md); failure modes are mapped to the checks that catch them.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/certificates-and-pki/validation-and-deployment).

This guide focuses on TLS because it is common in web systems. Other certificate uses—document signing, email, code signing, or device identity—have different profiles and validation rules.

## Separate path building, validation, identity, and key possession[​](#separate-path-building-validation-identity-and-key-possession "Direct link to Separate path building, validation, identity, and key possession")

TLS authentication combines distinct operations:

1. **Path building:** discover one or more candidate chains from the leaf to locally configured trust anchors.
2. **Path validation:** apply X.509 signatures, validity, constraints, policies, usages, and revocation policy to a candidate path.
3. **Application identity and purpose:** verify that the leaf is acceptable for the intended protocol, service name, and operation.
4. **Private-key possession:** require the peer to prove control of the leaf's private key during the TLS handshake.

Path building, validation, identity checking, and key possession are separate gates before application authorization.

Application authorization happens afterward and is a separate decision. Encryption to an unauthenticated endpoint is not sufficient. Conversely, a familiar hostname in a certificate does not repair an untrusted or invalid chain.

The four steps are conceptually separable, not a strict sequence every implementation runs in this order. In particular, usages appear twice with different questions: path validation asks whether the chain's constraints permit the claimed usage, while the identity step asks whether this leaf is appropriate for the intended operation; private-key possession is inherent to the handshake and can only be proven after the peer presents its certificate.

## Build a path from preconfigured trust[​](#build-a-path-from-preconfigured-trust "Direct link to Build a path from preconfigured trust")

A typical path is:

```
Leaf / end-entity certificate

        ↑ issued by

Intermediate CA certificate

        ↑ issued by

Root CA certificate = locally configured trust anchor
```

The validator normally begins with the leaf and constructs a candidate path using issuer names, key identifiers, signatures, and locally available certificates. A trust anchor is accepted because of local configuration, not because a remote peer asserts that it is trustworthy.

Validation checks vary by profile and implementation, but generally include:

* a valid path to an allowed trust anchor;
* correct issuer signatures and algorithm constraints;
* the current time within each certificate's validity interval;
* `basicConstraints`, path-length, name-constraint, and policy requirements;
* permitted CA and end-entity key usages;
* supported critical extensions; and
* revocation status where required by the validation policy.

Accurate clocks matter. A certificate can appear expired or not yet valid when a client, server, or appliance has incorrect time.

## Verify the expected service identity[​](#verify-the-expected-service-identity "Direct link to Verify the expected service identity")

For TLS server authentication, the client derives a **reference identity** from its own configuration or the URL it intends to reach. It must not let the certificate choose which identity the client expected.

For common HTTPS connections:

* match DNS names against `dNSName` entries in the subject alternative names (SANs);
* match IP literals against `iPAddress` entries in SANs;
* do not use the subject Common Name as the service-identity fallback — CN is a legacy distinguished-name attribute (often absent, or an organization name), while the SAN extension is the field designed to carry DNS names and IP addresses checked as service identity; and
* require usages appropriate to TLS server authentication, including the applicable EKU profile.

A wildcard such as `*.service.example` normally matches one left-most label, such as `api.service.example`, not `service.example` itself and not `deep.api.service.example`. Application protocol rules and local policy can restrict wildcard use further.

The client also verifies during the TLS handshake that the peer controls the private key corresponding to the certificate. A copied public certificate alone cannot complete that proof.

For **mutual TLS (mTLS)**, each side validates the other under its own trust, identity, and usage policy. A valid client certificate still needs application-level mapping and authorization; it does not automatically grant access to every resource.

## Deploy the chain the server needs[​](#deploy-the-chain-the-server-needs "Direct link to Deploy the chain the server needs")

A TLS server commonly needs:

* its leaf certificate;
* any required intermediate CA certificates, in the order expected by the serving stack;
* the matching private key, protected separately; and
* configuration selecting the right credential for the virtual host or server name indication (SNI) name.

The server usually does **not** need to send the root CA. Clients should use their locally installed trust anchor rather than trusting a root supplied by the connection. Sending the root is unnecessary rather than forbidden — it never makes the root trusted, because trust comes only from the client's local configuration — so omit it unless a specific client is tested to require full-chain presentation.

Avoid these ambiguous practices:

* concatenating unrelated chains into one file;
* deploying only a cross-signed or alternate intermediate without testing all client paths;
* placing a private key in a world-readable certificate bundle;
* assuming a load balancer, ingress, and backend all reload the same file at the same time; or
* testing only from a client that already cached the missing intermediate.

Some clients can retrieve an issuer through Authority Information Access (AIA), but this is not universal and should not substitute for serving the correct chain.

For the traffic roles involved, see [reverse proxies](/docs/networking/reverse-proxies.md), [load balancing and traffic distribution](/docs/networking/load-balancing.md), and [Kubernetes ingress and Gateway API](/docs/networking/kubernetes-ingress.md). Certificate identity and chain validation remain the same regardless of which component terminates TLS.

## Inspect certificates before deployment[​](#inspect-certificates-before-deployment "Direct link to Inspect certificates before deployment")

Inspect the leaf:

```
openssl x509 -in leaf.pem -noout -text

openssl x509 -in leaf.pem -noout \

  -subject -issuer -dates -serial -fingerprint -sha256

openssl x509 -in leaf.pem -noout \

  -ext subjectAltName,extendedKeyUsage,basicConstraints
```

Verify a known chain with an explicitly selected root and intermediate:

```
openssl verify \

  -purpose sslserver \

  -verify_hostname service.example \

  -CAfile root-ca.pem \

  -untrusted intermediate-ca.pem \

  leaf.pem
```

`-CAfile` here identifies trusted test anchors; `-untrusted` supplies path-building certificates. `-purpose sslserver` selects the TLS server purpose, while `-verify_hostname` checks the expected identity. Use `-verify_ip` instead when the reference identity is an IP literal. A successful signature-only or chain-only test does not prove HTTPS identity validation.

Exercise a live TLS endpoint:

```
openssl s_client \

  -connect service.example:443 \

  -servername service.example \

  -verify_hostname service.example \

  -verify_return_error \

  -showcerts
```

For a private PKI, add the intended test trust configuration, such as `-CAfile root-ca.pem`. `-servername` sends SNI; `-verify_hostname` checks the expected identity. They answer different questions and should not be omitted merely because an IP address is used for the network connection.

Inspect the final verification result and negotiated certificate. `-showcerts` displays certificates sent by the peer; it does not mean each displayed certificate belongs to the path that was ultimately validated. `s_client` is a diagnostic tool, not a replacement for testing every actual client runtime, trust store, revocation policy, or CT policy.

## Understand revocation and transparency limits[​](#understand-revocation-and-transparency-limits "Direct link to Understand revocation and transparency limits")

Certificates can be revoked before expiry through mechanisms such as:

* **Certificate Revocation Lists (CRLs):** signed lists of revoked certificates;
* **Online Certificate Status Protocol (OCSP):** queried status responses; and
* **Short-lived certificates:** reduce the period during which stale credentials remain useful, but do not make key compromise harmless.

Revocation behavior differs across ecosystems. Clients may fail closed, fail open, use cached information, require stapled responses (an OCSP response attached by the server to the handshake), or omit some online checks. The mechanisms also fail differently: a CRL is only as fresh as its last issued list, an OCSP check depends on responder availability and on whether the client soft-fails (proceeds despite an unreachable responder) when the responder cannot be reached, and short lifetimes shrink the window in which any of these stale answers matter. Revoke compromised certificates promptly, but also remove key access, replace credentials, and investigate use; revocation alone is not complete containment. It does not terminate existing sessions, erase copied keys, or make a compromised key safe to reuse.

**Certificate Transparency (CT)** provides public, append-only logs for publicly trusted certificate issuance. It improves detection and accountability. CT is not a revocation mechanism, a replacement for path validation, or proof that a service is safe.

Private PKIs need a deliberate revocation-distribution design. Publishing a CRL URL in a certificate does not make that URL reachable or ensure that every client enforces it.

## Treat private PKI trust as its own deployment[​](#treat-private-pki-trust-as-its-own-deployment "Direct link to Treat private PKI trust as its own deployment")

A private root should be:

* distributed through an authenticated, controlled mechanism;
* installed only in the intended trust stores and applications;
* separated from unrelated environments and purposes where practical;
* constrained by CA hierarchy, naming, and usage policy; and
* inventoried so it can eventually be rotated or removed.

Adding a private root to a general system browser store can give it broad authority. Prefer application- or domain-scoped trust where the platform and threat model support it. Never respond to validation failures by disabling certificate verification in production. For the outbound interception model and its privacy and compatibility consequences, see [forward proxies and outbound access](/docs/networking/forward-proxies.md).

## Map common failures to checks[​](#map-common-failures-to-checks "Direct link to Map common failures to checks")

| Symptom                             | Likely area                                                      | Useful checks                                                        |
| ----------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| Untrusted issuer                    | Missing intermediate or different trust store                    | Served chain, `-untrusted`, each client's configured roots           |
| Hostname mismatch                   | Missing or wrong SAN type                                        | Requested URL, SAN `dNSName`/`iPAddress`, SNI selection              |
| Certificate expired / not yet valid | Validity or clock problem                                        | `notBefore`, `notAfter`, client and server time                      |
| Key does not match certificate      | Wrong deployment pair                                            | Compare DER public-key digests from the key and certificate          |
| Works in one client only            | Different trust, path building, protocol, or revocation behavior | Test actual runtimes, proxies, alternate chains, and policies        |
| Wrong certificate for virtual host  | SNI or reload configuration                                      | `-servername`, listener mappings, certificate selection              |
| Works until renewal                 | Old chain, cached credential, incomplete reload                  | Deployed files, running processes, all replicas, alternate issuers   |
| Client certificate rejected         | Client chain, EKU, identity mapping, or authorization            | Both validation directions, allowed CAs, application identity policy |

Do not use “the browser accepts it” as the complete acceptance test. Backend HTTP clients, language runtimes, containers, mobile applications, and appliances can have independent trust stores and stricter behavior.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Confirm that the issued public key matches the intended private key.
* Confirm every SAN, usage, validity interval, issuer, and chain against policy.
* Serve required intermediates without relying on client-side retrieval.
* Protect the key and prevent it from entering logs, images, or public artifacts.
* Test SNI, hostname/IP verification, chain validation, and actual application clients.
* Reload certificates atomically across replicas and retain a tested rollback path.
* Monitor the certificate that clients actually receive, not only a file on disk.
* Keep revocation, replacement, and trust-anchor removal procedures operational.

## Next[​](#next "Direct link to Next")

* Continue to [certificate lifecycle and PKI operations](/docs/cryptography/certificates-and-pki/lifecycle.md) for renewal, rekeying, and revocation after deployment.
* Use [map common failures to checks](#map-common-failures-to-checks) above as the debugging entry point.

## References[​](#references "Direct link to References")

* [X.509 Certificate and CRL Profile — RFC 5280](https://www.rfc-editor.org/info/rfc5280)
* [TLS Service Identity — RFC 9525](https://www.rfc-editor.org/info/rfc9525)
* [Certificate Transparency Version 2 — RFC 9162](https://www.rfc-editor.org/info/rfc9162)
* [OpenSSL `verify` command](https://docs.openssl.org/3.5/man1/openssl-verify/)
* [OpenSSL `s_client` command](https://docs.openssl.org/3.5/man1/openssl-s_client/)
* [OpenSSL verification options](https://docs.openssl.org/3.5/man1/openssl-verification-options/)
