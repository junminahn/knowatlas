# Certificate lifecycle and PKI operations

Certificate failures are often process failures rather than algorithm failures: an owner leaves, a renewal job loses access, a chain changes unexpectedly, or one replica keeps serving an old credential. Treat certificates and their keys as managed assets with explicit lifecycles.

*Audience: operators responsible for issued certificates over time. Assumes: certificates already exist; [foundations](/docs/cryptography/certificates-and-pki/foundations.md) and [validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) cover issuance and checking.*

Test yourself: [take a quiz on this guide](/quiz?guide=cryptography/certificates-and-pki/lifecycle).

## Model the complete lifecycle[​](#model-the-complete-lifecycle "Direct link to Model the complete lifecycle")

```
Request and approve

        ↓

Generate or identify the key

        ↓

Enroll with a CA

        ↓

Validate issued certificate and chain

        ↓

Deploy and verify actual service behavior

        ↓

Monitor use, expiry, issuer, and configuration

        ↓

Renew / rekey / revoke / retire

        ↓

Remove obsolete access and preserve required evidence
```

Each transition needs an owner, authentication and authorization policy, logging, failure handling, and a recovery path. A certificate without an operational owner is an expiry incident waiting to happen.

## Maintain a useful inventory[​](#maintain-a-useful-inventory "Direct link to Maintain a useful inventory")

Track both certificates and the systems that depend on them. Useful metadata includes:

* service, environment, and responsible team;
* DNS names or other certified identities;
* serial number and a SHA-256 certificate fingerprint;
* issuer, chain profile, and trust anchors used by clients;
* `notBefore`, `notAfter`, and the intended renewal window;
* deployment locations, replicas, secrets references, and reload mechanism;
* key algorithm, custodian, storage type, and whether the key is exportable;
* enrollment method, credentials, and authorization account;
* revocation contacts and emergency replacement procedure; and
* known key pinners, embedded trust stores, and other hard dependencies.

The people-roles in that list are distinct even when one person holds several: the **responsible team** owns the service outcome, the **key custodian** controls how key material is stored and who may access it, the **authorization account** is the enrollment credential authorized to request certificates (an account, not a person), and **revocation contacts** are the escalation path when a replacement must be issued urgently.

Discover certificates from traffic and deployments as well as CA records. A CA inventory misses imported certificates; a file scan misses certificates held by managed load balancers or embedded in client devices.

Do not put private keys, enrollment passwords, or secret challenge values in the inventory.

## Separate CA and end-entity responsibilities[​](#separate-ca-and-end-entity-responsibilities "Direct link to Separate CA and end-entity responsibilities")

A CA hierarchy commonly separates:

* a **root CA**, whose private key receives the strongest custody and is used infrequently;
* one or more **issuing intermediate CAs**, which sign end-entity or subordinate-CA certificates; and
* **end-entity keys and certificates**, which are deployed to services, users, or devices.

Separate issuing CAs by environment, purpose, or security domain when that limits the effect of compromise and makes policy enforceable. More hierarchies also increase operational cost, so the structure should follow real isolation requirements.

CA operations need controls beyond ordinary TLS key management:

* documented certificate policy and practice statements where appropriate;
* strong root and intermediate key custody, often with HSM-backed operations;
* least-privilege enrollment and approval roles;
* protected audit records and serial/CRL issuance;
* tested backup, disaster recovery, and CA-key rollover;
* controlled trust-anchor distribution and removal; and
* procedures for revoking a subordinate CA, not just a leaf.

An RA or enrollment service must not approve identities merely because they appear in a CSR. It must authenticate the requester and authorize each requested identity and usage.

End-entity owners hold the complementary duties: protect the subject private key, request only approved identities and usages, deploy and reload verified chains, monitor expiry and validation failures, and execute renewal, rekeying, revocation, and replacement inside the windows the CA's operations allow.

## Choose an enrollment pattern[​](#choose-an-enrollment-pattern "Direct link to Choose an enrollment pattern")

| Pattern                                                 | Appropriate use                                                   | Primary design concerns                                                               |
| ------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **Manual CSR submission**                               | Infrequent issuance or exceptional systems                        | Approval integrity, secure transfer, lead time, repeatable validation                 |
| **ACME (Automated Certificate Management Environment)** | Automated domain/service certificate issuance                     | Challenge reachability, account-key custody, DNS/API permissions, renewal reliability |
| **EST (Enrollment over Secure Transport)**              | Standards-based enrollment in managed PKI environments            | Bootstrap authentication, client identity, CA discovery, reenrollment                 |
| **SCEP (Simple Certificate Enrollment Protocol)**       | Device and network enrollment where ecosystem support requires it | Profile constraints, bootstrap secrets, legacy compatibility, protocol policy         |
| **Platform or CA API**                                  | Integrated cloud or enterprise provisioning                       | API authorization, workload identity, audit, vendor/profile portability               |

The protocol transports and authorizes enrollment; it does not eliminate private-key custody or deployment work. Use the CA's supported profile rather than implementing an enrollment protocol from scratch. Where two patterns both fit — for example ACME and a platform API for an automated cloud service — prefer the one the CA operator already supports and your platform team already runs; pattern choice follows the operating CA and its authorization model, not the other way round.

With ACME, the **account key** authenticates the enrollment account and is separate from each certificate's subject key. Identifier challenges demonstrate control under the CA's validation policy; they do not automatically establish an organization's legal identity. EST and SCEP likewise need explicit bootstrap authentication and enrollment authorization.

DNS Certification Authority Authorization (CAA) records let domain owners constrain which CAs may issue under the applicable profile. CAA is checked by a CA during issuance; it is not a runtime client-validation mechanism and does not replace monitoring or enrollment controls.

Generate the end-entity private key at its destination or inside its assigned cryptographic module whenever practical. A CSR lets the public key travel without sending the private key to the CA.

## Build a safe automated renewal flow[​](#build-a-safe-automated-renewal-flow "Direct link to Build a safe automated renewal flow")

A robust automation sequence falls into three groups — **before** renewal (steps 1–3: eligibility, key, authenticated request), **during** (steps 4–7: validate, assemble, stage/reload, probe), and **after** (steps 8–9: retain rollback until healthy, then remove obsolete access):

1. **Detect eligibility** early enough to tolerate repeated failures and manual intervention.
2. **Generate or select the key** according to the rekey policy.
3. **Request only approved identities and usages** through an authenticated enrollment channel.
4. **Validate the response** against the expected public key, SANs, EKU, issuer policy, and validity.
5. **Assemble the required chain** without blindly trusting returned file ordering or unrelated certificates.
6. **Stage and reload atomically** so no process sees a mismatched key/certificate pair.
7. **Probe every replica and critical client path**, including SNI and service identity.
8. **Retain rollback material** until the new credential is proven healthy.
9. **Remove obsolete key access** only after dependent systems and delayed workloads no longer require it.

Alert when renewal fails; do not wait until the final expiry alert. Respect CA rate limits and `Retry-After` behavior, use bounded retries with exponential backoff and jitter, and avoid synchronized renewal storms across a fleet. Where the CA and client support ACME Renewal Information (ARI), use its suggested renewal window while retaining safe fallback behavior.

Test failure paths such as denied DNS challenges, unreachable CA services, changed account credentials, invalid chain responses, full disks, and reload failures.

## Distinguish renewal, rekey, and trust rollover[​](#distinguish-renewal-rekey-and-trust-rollover "Direct link to Distinguish renewal, rekey, and trust rollover")

| Operation                          | What changes                                           | What does not change automatically                               |
| ---------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------- |
| **Certificate renewal/reissuance** | Certificate serial, validity, and often chain metadata | The subject key may remain the same                              |
| **End-entity rekey**               | Subject private/public key and certificate             | Old certificate copies, pins, or compromised keys are not erased |
| **Intermediate replacement**       | Issuing CA certificate and served chain                | End-entity key can remain unchanged                              |
| **Trust-anchor rollover**          | Root accepted by relying parties                       | Every client's trust store still needs coordinated migration     |

Renewal and rekeying are independent. Rekeying does not revoke a stolen old key, and revocation does not deploy a replacement.

For an uninterrupted end-entity change, overlap old and new validity where policy allows, deploy before expiry, verify, and then retire the old credential. For a CA or trust-anchor change, map every relying party first. A dual-trust or staged migration may be necessary; cross-signing can create multiple valid paths and must be tested with actual path builders.

Renewal, rekeying, intermediate replacement, and trust-anchor rollover change different objects over different timelines.

Avoid broad, long-lived certificate or public-key pinning in ordinary web applications. It can turn routine renewal into an outage and is not a substitute for normal validation. If a controlled protocol genuinely requires pinning, define backup keys, update delivery, expiry behavior, and emergency recovery as part of the protocol.

## Respond to expiry and compromise differently[​](#respond-to-expiry-and-compromise-differently "Direct link to Respond to expiry and compromise differently")

### Approaching expiry[​](#approaching-expiry "Direct link to Approaching expiry")

* Renew and validate the replacement.
* Deploy across all active endpoints and disaster-recovery environments.
* Verify externally observed certificates and critical clients.
* Update the inventory and investigate why early automation or alerts did not resolve it.

### Suspected private-key compromise[​](#suspected-private-key-compromise "Direct link to Suspected private-key compromise")

* Invoke the incident process and preserve relevant evidence.
* Restrict use of the key where feasible without losing essential evidence or availability.
* Issue a replacement with a new key from a separate trusted environment.
* Revoke the affected certificate through the CA's supported mechanism.
* Deploy and validate the replacement across every location.
* Review logs, enrollment authority, deployment systems, and possible unauthorized certificates.
* Remove the compromised key from service and rotate related automation credentials if their trust is in doubt.

Do not assume revocation reaches every relying party immediately or at all. Containment may also require blocking keys or identities at application and network layers.

### CA or enrollment compromise[​](#ca-or-enrollment-compromise "Direct link to CA or enrollment compromise")

A compromised CA or approval path can affect identities beyond one certificate, so work in scope order rather than reissuing one leaf: escalate to the CA incident process; establish which CA keys, systems, accounts, and time window were exposed; inventory every certificate issued or self-approved in that window; revoke affected end-entity certificates and, where the issuing CA itself is compromised, revoke the subordinate CA or remove its trust; coordinate relying-party changes (anchor removal or rollover) so clients stop trusting the old hierarchy; and reissue under the replacement hierarchy. Reissuing only the original leaf is rarely sufficient.

## Plan backup and destruction by key role[​](#plan-backup-and-destruction-by-key-role "Direct link to Plan backup and destruction by key role")

CA keys, decryption keys, and short-lived TLS authentication keys do not necessarily need the same recovery policy.

* Non-exportable HSM/KMS keys reduce copying but require device/service recovery planning.
* Archived CA keys and revocation-signing capability may be needed for the lifetime of retained certificates or evidence.
* Decryption keys are the exception that must be recoverable: losing the only copy of a key that decrypts stored data loses the data, so backup or escrow for decryption keys follows the data's retention requirement, not the shorter authentication-key instinct.
* Backing up a routine TLS private key can simplify recovery but creates another copy to protect; rekeying may be safer.
* Losing an end-entity key should trigger replacement, not silent reuse of an unrelated certificate.
* Destroy obsolete key material and authorization to use it, while respecting retention and recovery requirements.

Test recovery under realistic conditions. A backup that cannot be decrypted, imported, or authorized during an incident is not a recovery plan.

## Measure operational health[​](#measure-operational-health "Direct link to Measure operational health")

Monitor more than days to expiry:

* renewal attempts, successes, latency, and consecutive failures;
* externally observed certificate fingerprint, issuer, SAN, and chain;
* endpoints still serving an older credential after rollout;
* upcoming intermediate and trust-anchor transitions;
* unexpected public certificates through transparency monitoring where applicable;
* revocation-publication freshness and availability; and
* inventory entries without an active owner or validated deployment record.

Exercise an end-to-end renewal periodically in production-like conditions. A successful unit test of a CSR generator does not prove that a running service reloaded its key.

## Next[​](#next "Direct link to Next")

* Continue to [post-quantum certificates and migration](/docs/cryptography/certificates-and-pki/post-quantum.md) for planning algorithm transitions across the lifecycle.
* Revisit [certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) when a failure looks like a validation problem rather than an operational one.

## References[​](#references "Direct link to References")

* [ACME — RFC 8555](https://www.rfc-editor.org/info/rfc8555)
* [ACME Renewal Information — RFC 9773](https://www.rfc-editor.org/info/rfc9773)
* [DNS Certification Authority Authorization — RFC 8659](https://www.rfc-editor.org/info/rfc8659)
* [Enrollment over Secure Transport — RFC 7030](https://www.rfc-editor.org/info/rfc7030)
* [Simple Certificate Enrolment Protocol — RFC 8894](https://www.rfc-editor.org/info/rfc8894)
* [Certificate Policy and Certification Practices Framework — RFC 3647](https://www.rfc-editor.org/info/rfc3647)
* [NIST SP 800-57 — Key Management Guidance](https://csrc.nist.gov/projects/key-management/key-management-guidelines)
* [CA/Browser Forum Baseline Requirements](https://cabforum.org/working-groups/server/baseline-requirements/)
