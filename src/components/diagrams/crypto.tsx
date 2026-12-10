import { Arrow, Bar, DiagramText, Figure, Node, PathArrow, Zone } from './primitives';

/**
 * AEAD encrypts the plaintext and authenticates both the ciphertext and the
 * associated data; decryption either returns the plaintext or rejects.
 */
export function AeadDiagram() {
  return (
    <Figure
      title="AEAD encryption and decryption dataflow"
      description="Encryption takes plaintext, a secret key, and a unique nonce into an AEAD operation and produces a non-secret bundle of nonce, ciphertext, authentication tag, and key identifier. Associated data is authenticated but not encrypted, and must match exactly at decryption, which returns the plaintext or rejects altered input."
      caption="AEAD encrypts the plaintext while authenticating both the ciphertext and its associated data."
      viewBox="0 0 880 500"
    >
      <Node x={24} y={60} w={170} h={66} tone="warn" title="Plaintext" lines={['secret']} />
      <Node x={24} y={138} w={170} h={66} tone="muted" title="Nonce" lines={['unique · non-secret']} />
      <Node x={24} y={216} w={170} h={66} tone="accent" title="Key" lines={['secret']} />
      <Node x={360} y={118} w={200} h={96} title="AEAD encrypt" lines={['maintained library']} />
      <Node
        x={640}
        y={118}
        w={216}
        h={96}
        tone="accent"
        title="Store / transmit"
        lines={['nonce · ciphertext · tag', 'key ID — non-secret']}
      />

      <Node
        x={320}
        y={240}
        w={240}
        h={64}
        tone="muted"
        title="Associated data"
        lines={['authenticated, not encrypted']}
      />

      <Node
        x={640}
        y={330}
        w={216}
        h={96}
        title="Stored bundle"
        lines={['nonce · ciphertext · tag', 'key ID — non-secret']}
      />
      <Node x={360} y={330} w={200} h={96} title="AEAD decrypt" lines={['verify, then decrypt']} />
      <Node x={24} y={345} w={170} h={66} tone="warn" title="Plaintext" lines={['secret']} />

      <Arrow x1={194} y1={93} x2={356} y2={145} />
      <Arrow x1={194} y1={171} x2={356} y2={166} />
      <Arrow x1={194} y1={249} x2={356} y2={187} />
      <Arrow x1={560} y1={166} x2={640} y2={166} />
      <Arrow x1={440} y1={240} x2={440} y2={218} dashed muted />
      <DiagramText x={452} y={234} anchor="start">
        also authenticated
      </DiagramText>

      <Arrow x1={640} y1={378} x2={564} y2={378} />
      <Arrow x1={360} y1={378} x2={198} y2={378} label="or reject" labelDy={26} />
      <Arrow x1={440} y1={304} x2={440} y2={326} dashed muted />
      <DiagramText x={452} y={322} anchor="start">
        must match exactly
      </DiagramText>

      <DiagramText x={440} y={472}>
        Secret: key + plaintext · Non-secret bundle: nonce, ciphertext, tag, key ID
      </DiagramText>
    </Figure>
  );
}

/**
 * Hybrid encryption: a public-key mechanism protects only the random data
 * key, while AEAD encrypts the actual content.
 */
export function HybridEncryptionDiagram() {
  return (
    <Figure
      title="Hybrid encryption two-track flow"
      description="The sender generates a random data key. AEAD encrypts the content with that key into ciphertext, while a reviewed public-key mechanism encapsulates the same data key for the recipient. The public bundle contains the ciphertext and encapsulated key. The recipient uses its private key to recover the data key, then AEAD-decrypts the content."
      caption="Hybrid encryption uses a public-key mechanism for the data key and symmetric authenticated encryption for the content."
      viewBox="0 0 880 440"
    >
      <Zone x={16} y={60} w={300} h={310} label="Sender" />
      <Zone x={340} y={60} w={220} h={310} label="Public bundle" tone="accent" />
      <Zone x={584} y={60} w={280} h={310} label="Recipient" />

      <Node x={36} y={104} w={260} h={66} tone="accent" title="Random data key" lines={['fresh · secret']} />
      <Node x={36} y={196} w={260} h={66} title="AEAD encryption" lines={['content encrypted with data key']} />

      <Node
        x={360}
        y={104}
        w={190}
        h={66}
        title="Encapsulated key"
        lines={['data key, protected for', 'the recipient']}
      />
      <Node x={360} y={196} w={190} h={66} title="Ciphertext" lines={['the encrypted content']} />

      <Node
        x={604}
        y={104}
        w={240}
        h={66}
        tone="accent"
        title="Recipient private key"
        lines={['secret — never sent']}
      />
      <Node x={604} y={196} w={240} h={66} title="Unwrap / decapsulate" lines={['recover the data key']} />
      <Node x={604} y={288} w={240} h={66} tone="warn" title="Plaintext" lines={['after AEAD decryption']} />

      <Arrow x1={166} y1={170} x2={166} y2={192} />
      <Arrow x1={296} y1={137} x2={360} y2={137} />
      <Arrow x1={296} y1={229} x2={360} y2={229} />
      <Arrow x1={550} y1={137} x2={604} y2={137} />
      <Arrow x1={724} y1={170} x2={724} y2={192} />
      <Arrow x1={724} y1={262} x2={724} y2={284} />

      <DiagramText x={440} y={404}>
        Only the small data key gets public-key protection; AEAD encrypts the content.
      </DiagramText>
    </Figure>
  );
}

/**
 * Envelope encryption: the KEK stays inside the key-service boundary and
 * storage holds only ciphertext plus wrapped data keys.
 */
export function EnvelopeEncryptionDiagram() {
  return (
    <Figure
      title="Envelope encryption key hierarchy across application, key service, and storage"
      description="The application generates a random data-encryption key and encrypts data locally with AEAD, then erases the plaintext key. The key service wraps the data key with a non-exportable key-encryption key and returns only the wrapped key. Storage holds ciphertext, the wrapped data key, key identifiers, and nonce metadata. Decryption reverses this through an authorized unwrap; the KEK never leaves the key service."
      caption="Envelope encryption keeps the key-encryption key inside a controlled service while storage holds only ciphertext and wrapped data keys."
      viewBox="0 0 880 456"
    >
      <Zone x={16} y={56} w={280} h={264} label="Application" />
      <Zone x={312} y={56} w={260} h={264} label="Key service / KMS · HSM" tone="accent" />
      <Zone x={588} y={56} w={276} h={264} label="Storage" />

      <Node x={36} y={96} w={240} h={66} tone="accent" title="Random DEK" lines={['fresh data-encryption key']} />
      <Node x={36} y={206} w={240} h={84} title="AEAD encrypt" lines={['data → ciphertext', 'erase DEK when done']} />
      <Node x={332} y={96} w={220} h={66} tone="accent" title="KEK" lines={['non-exportable']} />
      <Node
        x={608}
        y={206}
        w={236}
        h={84}
        title="Stored bundle"
        lines={['ciphertext + wrapped DEK', 'key IDs · nonce metadata']}
      />

      <Arrow x1={156} y1={162} x2={156} y2={202} />
      <Arrow x1={276} y1={129} x2={332} y2={129} />
      <PathArrow d="M552 129 H726 V202" label="wrapped DEK" labelX={639} labelY={119} />
      <PathArrow d="M156 290 V350 H726 V294" label="ciphertext" labelX={440} labelY={340} muted />

      <DiagramText x={440} y={398}>
        Decryption reverses this: authorized unwrap in the key service, then AEAD-decrypt locally.
      </DiagramText>
      <DiagramText x={440} y={422}>
        The KEK never leaves its controlled boundary, and storage alone cannot decrypt.
      </DiagramText>
    </Figure>
  );
}

/**
 * Key rotation overlaps old and new keys until writers, stored data,
 * backups, and recovery paths have all migrated.
 */
export function KeyRotationTimelineDiagram() {
  return (
    <Figure
      title="Key rotation timeline with overlapping old and new keys"
      description="Four lanes over time. Writers switch from the old key to the new key at one point. Readers temporarily accept both keys. Existing data, backups, and replicas migrate gradually with a long tail. Legacy decryption is retired only after no backup, replica, job, or recovery path still needs the old key. Rotating a KEK may only re-wrap data keys, while rotating a DEK normally re-encrypts data."
      caption="Key rotation overlaps old and new keys until writers, stored data, backups, and recovery paths have all migrated."
      viewBox="0 0 880 470"
    >
      <DiagramText x={210} y={56} anchor="start">
        earlier
      </DiagramText>
      <DiagramText x={856} y={56} anchor="end">
        later
      </DiagramText>
      <DiagramText x={510} y={76}>
        switch when all writers deployed
      </DiagramText>

      <Node x={24} y={84} w={168} h={66} title="Writers" lines={['new-data policy']} />
      <Bar x={210} y={84} w={300} h={66} tone="muted" />
      <Bar x={510} y={84} w={346} h={66} tone="accent" />
      <DiagramText x={360} y={114}>
        Write with old key
      </DiagramText>
      <DiagramText x={360} y={136}>
        existing writers
      </DiagramText>
      <DiagramText x={683} y={114}>
        Write with new key
      </DiagramText>
      <DiagramText x={683} y={136}>
        after the switch point
      </DiagramText>

      <Node x={24} y={168} w={168} h={66} title="Readers" lines={['decryption policy']} />
      <Bar x={210} y={168} w={200} h={66} tone="muted" />
      <Bar x={410} y={168} w={260} h={66} tone="accent" />
      <Bar x={670} y={168} w={186} h={66} tone="muted" />
      <DiagramText x={310} y={198}>
        Old only
      </DiagramText>
      <DiagramText x={310} y={220}>
        before introduction
      </DiagramText>
      <DiagramText x={540} y={198}>
        Old + new
      </DiagramText>
      <DiagramText x={540} y={220}>
        temporary allowlist
      </DiagramText>
      <DiagramText x={763} y={198}>
        New only
      </DiagramText>
      <DiagramText x={763} y={220}>
        legacy retired
      </DiagramText>

      <Node x={24} y={252} w={168} h={66} title="Stored data" lines={['copies + backups']} />
      <Bar x={210} y={252} w={560} h={66} tone="muted" />
      <Bar x={560} y={252} w={296} h={66} tone="accent" />
      <DiagramText x={385} y={282}>
        Legacy copies
      </DiagramText>
      <DiagramText x={385} y={304}>
        gradually migrated — long tail
      </DiagramText>
      <DiagramText x={708} y={282}>
        New data
      </DiagramText>
      <DiagramText x={708} y={304}>
        under the new key
      </DiagramText>

      <Node x={24} y={336} w={168} h={66} title="Retirement" lines={['old key removal']} />
      <Bar x={210} y={336} w={420} h={66} tone="muted" />
      <Bar x={630} y={336} w={226} h={66} tone="accent" />
      <DiagramText x={420} y={366}>
        Legacy still needed
      </DiagramText>
      <DiagramText x={420} y={388}>
        backups · replicas · delayed jobs
      </DiagramText>
      <DiagramText x={743} y={366}>
        Retire old key
      </DiagramText>
      <DiagramText x={743} y={388}>
        only now
      </DiagramText>

      <DiagramText x={440} y={434}>
        KEK rotation may only re-wrap DEKs; DEK rotation normally re-encrypts data.
      </DiagramText>
    </Figure>
  );
}
