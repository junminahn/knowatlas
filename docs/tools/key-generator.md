---
title: Encryption key generator
sidebar_label: Key generator
sidebar_position: 3
description: Generate example cryptographic keys in this browser with the Web Crypto API — demonstration only; nothing is sent to a server or stored by the site.
---

import KeyGenerator from '@site/src/components/KeyGenerator';

# Encryption key generator

Generate example keys with the Web Crypto API in this tab — signature key pairs (RSA-PSS and RSASSA-PKCS1-v1_5 in 2048/3072/4096-bit, ECDSA P-256/P-384/P-521, Ed25519 where supported), key-agreement pairs (ECDH P-256/P-384/P-521, X25519 where supported), public-key encryption pairs (RSA-OAEP), and symmetric keys (AES-GCM, HMAC). The visitor’s browser generates the keys after hydration; nothing is generated at build time, sent to a server, or persisted in site storage. RSA-4096 generation can take a noticeable amount of time.

_Audience: developers learning key generation and algorithm tradeoffs. Assumes: algorithm selection from [Choosing cryptographic algorithms](../cryptography/algorithms.md), where this same component is embedded next to the selection criteria._

Test yourself: [take a quiz on this guide](/quiz?guide=tools/key-generator).

<KeyGenerator />

## Boundaries

- **Demonstration only.** Private-key export is off by default (the form generates a non-extractable private key and shows only the public key). Enabling export is for inspection and interoperability testing — never production use. Even a non-extractable key is not a production key-custody design if page scripts can use it while it exists.
- **Support varies by browser.** Ed25519 and X25519 availability depends on the browser and secure-context rules (HTTPS or localhost); the form feature-detects by attempting generation and reporting the failure instead of presenting a support matrix.
- **Real keys belong elsewhere** — a reviewed platform key store, HSM/KMS (hardware security module / key management service), hardware module, or similarly controlled system, separated by operation and purpose.

The embedded copy in [Choosing cryptographic algorithms](../cryptography/algorithms.md#generate-example-keys-in-the-browser) sits next to the feasibility analysis for browser JavaScript — including which algorithms Web Crypto covers natively, which need audited JS/WASM, and which must not be hand-rolled for a demo.

## Next

- [Choosing cryptographic algorithms](../cryptography/algorithms.md) — selection criteria before generation.
- [Application cryptography patterns](../cryptography/application-patterns.md) — TLS (Transport Layer Security), password hashing, AEAD, envelope encryption, and key rotation in real systems.

## References

- [Web Crypto API — W3C Recommendation](https://www.w3.org/TR/WebCrypto/)
- [Choosing cryptographic algorithms](../cryptography/algorithms.md)
