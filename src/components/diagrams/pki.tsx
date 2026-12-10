import { Arrow, Badge, Bar, DiagramText, Figure, Node, PathArrow, Zone } from './primitives';

/**
 * The CSR signature and the certificate signature are made by different
 * parties with different keys, so their algorithms are chosen independently.
 */
export function SignatureRolesDiagram() {
  return (
    <Figure
      title="Subject and CA signing roles in certificate issuance"
      description="A subject uses its private key A to sign a CSR containing public key A. The CA checks the request and uses its separate private key B to sign the issued certificate, which still contains public key A. Algorithms A and B are independent."
      caption="The CSR signature and certificate signature use different keys and may use different algorithms."
      viewBox="0 0 880 480"
    >
      <Zone x={16} y={44} w={416} h={386} label="Subject" />
      <Zone x={448} y={44} w={416} h={386} label="CA / RA" tone="accent" />

      <Node
        x={70}
        y={84}
        w={308}
        h={72}
        tone="accent"
        title="Subject private key A"
        lines={['only the subject holds it']}
      />
      <Node x={70} y={204} w={308} h={72} title="CSR: public key A" lines={['requested names · proof of possession']} />
      <Node x={70} y={324} w={308} h={72} title="Certificate" lines={['public key A · signed by CA key B']} />

      <Node x={502} y={84} w={308} h={72} title="CA / RA checks" lines={['identity · policy · approved fields']} />
      <Node x={502} y={204} w={308} h={72} tone="accent" title="CA private key B" lines={['only the CA holds it']} />
      <Node
        x={502}
        y={324}
        w={308}
        h={72}
        tone="muted"
        title="Algorithms independent"
        lines={['A and B need not match']}
      />

      <Arrow x1={224} y1={156} x2={224} y2={200} label="signs the CSR" labelDx={10} labelDy={-10} labelAnchor="start" />
      <Arrow x1={378} y1={240} x2={502} y2={240} label="submit CSR" />
      <Arrow
        x1={656}
        y1={160}
        x2={656}
        y2={200}
        label="if approved, signs with"
        labelDx={10}
        labelDy={-14}
        labelAnchor="start"
        dashed
        muted
      />
      <Arrow x1={502} y1={360} x2={382} y2={360} label="signs certificate" labelDy={-10} />

      <DiagramText x={440} y={466} className="">
        Example: an RSA subject key can appear in a certificate signed by an ECDSA CA.
      </DiagramText>
    </Figure>
  );
}

/**
 * A server presents the leaf and intermediates, but trust is anchored in the
 * relying party's own preconfigured root — never in a root sent by the peer.
 */
export function TrustChainDiagram() {
  return (
    <Figure
      title="Presented certificate chain versus locally trusted anchor"
      description="A TLS server presents its leaf certificate and intermediate certificates to the relying party's validator. The validator builds a path anchored in a root trust anchor already configured in the local trust store; cross-signing can provide an alternate valid path through a different issuer."
      caption="Trust comes from the relying party's preconfigured trust anchor, not from a root presented by the server."
      viewBox="0 0 880 470"
    >
      <Node x={36} y={70} w={210} h={84} title="TLS server" lines={['sends leaf +', 'intermediate(s)']} />
      <Arrow x1={246} y1={112} x2={340} y2={112} label="presents" />
      <Node
        x={340}
        y={70}
        w={240}
        h={84}
        title="Validator"
        lines={['builds path · validates', 'identity · usages · time']}
      />
      <Arrow x1={580} y1={112} x2={670} y2={112} label="anchors" />
      <Node
        x={670}
        y={70}
        w={190}
        h={84}
        tone="accent"
        title="Local trust store"
        lines={['preconfigured root', 'trust anchor']}
      />

      <Node x={670} y={206} w={190} h={66} tone="accent" title="Root CA" lines={['signs the intermediate']} />
      <Arrow x1={670} y1={239} x2={584} y2={239} label="signs" labelDy={-10} />
      <Node x={340} y={206} w={240} h={66} title="Intermediate CA" lines={['issued the leaf below']} />
      <Arrow x1={340} y1={239} x2={250} y2={239} label="signs" labelDy={-10} />
      <Node x={36} y={206} w={210} h={66} title="Leaf certificate" lines={['identity + public key']} />

      <Arrow
        x1={765}
        y1={154}
        x2={765}
        y2={202}
        label="configured locally — not sent"
        labelDx={-14}
        labelDy={-12}
        labelAnchor="end"
        muted
        dashed
      />
      <Arrow
        x1={460}
        y1={272}
        x2={460}
        y2={318}
        label="cross-signing"
        labelDx={10}
        labelDy={-12}
        labelAnchor="start"
        dashed
      />
      <Node
        x={330}
        y={326}
        w={260}
        h={66}
        tone="muted"
        title="Alternate issuer / root"
        lines={['different parties may pick', 'different valid paths']}
      />

      <DiagramText x={150} y={330}>
        The server does not need
      </DiagramText>
      <DiagramText x={150} y={352}>
        to send the root.
      </DiagramText>
      <DiagramText x={150} y={392}>
        A root sent by the peer
      </DiagramText>
      <DiagramText x={150} y={414}>
        is not trusted for being sent.
      </DiagramText>
    </Figure>
  );
}

/**
 * Post-quantum key establishment and certificate authentication are separate
 * TLS properties that migrate independently.
 */
export function PostQuantumPlanesDiagram() {
  return (
    <Figure
      title="Key establishment and authentication as independent TLS planes"
      description="The upper path shows key-establishment shares, which may be classical, ML-KEM, or hybrid, deriving shared session keys. The lower path shows certificate authentication with a CA-signed leaf and proof of private-key possession. Upgrading only key establishment leaves authentication classical."
      caption="Post-quantum key establishment and certificate authentication are independent TLS properties."
      viewBox="0 0 880 440"
    >
      <Node
        x={40}
        y={104}
        w={190}
        h={186}
        title="TLS client"
        lines={['initiates the', 'connection', 'verifies the leaf']}
      />
      <Node
        x={650}
        y={104}
        w={190}
        h={186}
        title="TLS server"
        lines={['holds the leaf', 'private key', 'proves possession']}
      />

      <Arrow x1={230} y1={150} x2={650} y2={150} label="key-establishment shares" labelDy={-10} />
      <DiagramText x={440} y={116}>
        classical · ML-KEM · hybrid — derives session keys
      </DiagramText>
      <Arrow
        x1={650}
        y1={246}
        x2={230}
        y2={246}
        label="authentication: CA-signed leaf + possession proof"
        labelDy={24}
      />
      <DiagramText x={440} y={296}>
        signature algorithms chosen independently
      </DiagramText>

      <Node
        x={180}
        y={326}
        w={520}
        h={84}
        tone="warn"
        title="Classical authentication stays classical"
        lines={['ML-KEM alone does not make certificates post-quantum']}
      />
    </Figure>
  );
}

/**
 * Browser enrollment: the private key never leaves the browser; only the
 * public key in a signed CSR crosses to the enrollment backend, which —
 * not the CSR signature — controls which identities are approved.
 */
export function BrowserEnrollmentDiagram() {
  return (
    <Figure
      title="Browser key generation and enrollment trust architecture"
      description="The browser generates a non-extractable private key that never leaves the browser and builds a signed CSR containing only the public key. The enrollment backend authenticates the user or device, authorizes requested identities, and applies its own policy before submitting to the CA. Malicious same-origin code may misuse signing access but cannot export a non-extractable key."
      caption="A browser-generated private key stays in the browser; only the public key in a signed CSR crosses to the enrollment backend."
      viewBox="0 0 880 580"
    >
      <Zone x={140} y={36} w={600} h={206} label="Browser origin" />
      <Node
        x={170}
        y={76}
        w={260}
        h={80}
        tone="accent"
        title="Key pair"
        lines={['private key: non-extractable', 'never leaves the browser']}
      />
      <Node x={470} y={76} w={240} h={80} title="CSR" lines={['public key only · signed', 'proof of possession']} />
      <Arrow x1={430} y1={116} x2={470} y2={116} />
      <Node
        x={270}
        y={168}
        w={340}
        h={62}
        tone="warn"
        title="Signing-abuse risk"
        lines={['same-origin code may request signatures']}
      />

      <Arrow x1={440} y1={242} x2={440} y2={288} />
      <DiagramText x={454} y={258} anchor="start">
        CSR over authenticated HTTPS
      </DiagramText>
      <DiagramText x={454} y={278} anchor="start">
        identity claims are untrusted input
      </DiagramText>

      <Zone x={100} y={292} w={680} h={150} label="Enrollment backend" tone="accent" />
      <Node
        x={140}
        y={330}
        w={270}
        h={88}
        title="Authenticate + authorize"
        lines={['user or device · requested', 'identities and usages']}
      />
      <Node
        x={490}
        y={330}
        w={270}
        h={88}
        title="Policy gate"
        lines={['strict DER parse · verify', 'proof of possession']}
      />
      <Arrow x1={410} y1={374} x2={490} y2={374} label="approved" labelDy={-10} />

      <Arrow x1={235} y1={442} x2={235} y2={486} label="submit" labelDx={-10} labelDy={-14} labelAnchor="end" />
      <Node x={140} y={490} w={190} h={66} title="CA" lines={['issues certificate']} />
      <Arrow x1={330} y1={523} x2={456} y2={523} label="issues" labelDy={-10} />
      <Node x={466} y={490} w={260} h={66} title="Certificate + chain" lines={['returned to the endpoint']} />

      <PathArrow d="M726 523 H820 V120 H744" muted dashed />
      <DiagramText x={820} y={336}>
        certificate
      </DiagramText>
      <DiagramText x={820} y={358}>
        returned
      </DiagramText>
    </Figure>
  );
}

/**
 * X.509 path building, validation, identity checking, and private-key
 * possession are four independent gates; application authorization is a
 * fifth, separate decision that follows them.
 */
export function ValidationGatesDiagram() {
  const gates = [
    {
      step: '1',
      title: 'Path building',
      lines: ['find candidate chains', 'from leaf to a local trust anchor'],
      inputs: ['presented leaf +', 'intermediates +', 'local anchors'],
    },
    {
      step: '2',
      title: 'Path validation',
      lines: ['signatures · validity · constraints', 'usages · policy · revocation'],
      inputs: ['candidate', 'path'],
    },
    {
      step: '3',
      title: 'Identity check',
      lines: ['expected name from client configuration', 'compared with SAN and EKU'],
      inputs: ['client-configured', 'expected identity'],
    },
    {
      step: '4',
      title: 'Possession proof',
      lines: ['handshake proves control', 'of the leaf private key'],
      inputs: ['leaf private', 'key control'],
    },
  ];
  return (
    <Figure
      title="Four independent certificate validation gates"
      description="Presented certificates and local trust anchors enter path building, then path validation, an identity and purpose check against client-configured expectations, and proof of private-key possession in the TLS handshake. Failing any gate rejects the connection. Application authorization is a separate decision afterwards."
      caption="Path building, validation, identity checking, and key possession are separate gates before application authorization."
      viewBox="0 0 880 566"
    >
      {gates.map((gate, index) => {
        const y = 48 + index * 104;
        return (
          <g key={gate.step}>
            <Node x={190} y={y} w={500} h={78} title={gate.title} lines={gate.lines} />
            <Badge cx={190} cy={y}>
              {gate.step}
            </Badge>
            {gate.inputs.map((input, inputIndex) => (
              <DiagramText key={inputIndex} x={174} y={y + 30 + inputIndex * 22} anchor="end">
                {input}
              </DiagramText>
            ))}
            <Arrow x1={690} y1={y + 39} x2={724} y2={y + 39} dashed muted />
            <Node x={724} y={y + 12} w={132} h={54} tone="danger" title="Reject" />
            {index < gates.length - 1 ? <Arrow x1={440} y1={y + 78} x2={440} y2={y + 104} /> : null}
          </g>
        );
      })}
      <Arrow x1={440} y1={438} x2={440} y2={464} dashed muted />
      <Node
        x={190}
        y={464}
        w={500}
        h={78}
        tone="muted"
        title="Application authorization"
        lines={['separate decision — after validation']}
      />
      <DiagramText x={474} y={449} anchor="start">
        then, separately
      </DiagramText>
    </Figure>
  );
}

/**
 * Renewal, rekeying, intermediate replacement, and trust-anchor rollover
 * differ in what changes and how old and new material overlap in time.
 */
export function LifecycleTimelinesDiagram() {
  return (
    <Figure
      title="Overlapping timelines for renewal, rekeying, intermediate replacement, and trust-anchor rollover"
      description="Four timeline lanes. Renewal overlaps old and new certificates, possibly with the same key. Rekeying overlaps old and new key pairs briefly. Intermediate replacement changes the issuer while the leaf key stays the same. Trust-anchor rollover uses a dual-trust window until the old root can be removed."
      caption="Renewal, rekeying, intermediate replacement, and trust-anchor rollover change different objects over different timelines."
      viewBox="0 0 880 452"
    >
      <DiagramText x={210} y={56} anchor="start">
        earlier
      </DiagramText>
      <DiagramText x={856} y={56} anchor="end">
        later
      </DiagramText>

      <Node x={24} y={84} w={168} h={66} title="Renewal" lines={['subject key may stay']} />
      <Bar x={210} y={84} w={330} h={66} tone="muted" />
      <Bar x={460} y={84} w={396} h={66} tone="accent" />
      <DiagramText x={360} y={114}>
        Old certificate
      </DiagramText>
      <DiagramText x={360} y={136}>
        still deployed
      </DiagramText>
      <DiagramText x={648} y={114}>
        New certificate
      </DiagramText>
      <DiagramText x={648} y={136}>
        deployed gradually
      </DiagramText>

      <Node x={24} y={168} w={168} h={66} title="Rekey" lines={['new key + certificate']} />
      <Bar x={210} y={168} w={300} h={66} tone="muted" />
      <Bar x={470} y={168} w={386} h={66} tone="accent" />
      <DiagramText x={345} y={198}>
        Old key pair
      </DiagramText>
      <DiagramText x={345} y={220}>
        brief overlap only
      </DiagramText>
      <DiagramText x={653} y={198}>
        New key pair
      </DiagramText>
      <DiagramText x={653} y={220}>
        switch after verifying
      </DiagramText>

      <Node x={24} y={252} w={168} h={66} title="Intermediate swap" lines={['leaf key unchanged']} />
      <Bar x={210} y={252} w={323} h={66} tone="muted" />
      <Bar x={533} y={252} w={323} h={66} tone="accent" />
      <DiagramText x={371} y={282}>
        Old issuer
      </DiagramText>
      <DiagramText x={371} y={304}>
        same leaf key
      </DiagramText>
      <DiagramText x={694} y={282}>
        New issuer
      </DiagramText>
      <DiagramText x={694} y={304}>
        same leaf key
      </DiagramText>

      <Node x={24} y={336} w={168} h={66} title="Anchor rollover" lines={['dual-trust window']} />
      <Bar x={210} y={336} w={470} h={66} tone="muted" />
      <Bar x={400} y={336} w={456} h={66} tone="accent" />
      <DiagramText x={300} y={366}>
        Old root
      </DiagramText>
      <DiagramText x={300} y={388}>
        retire last
      </DiagramText>
      <DiagramText x={756} y={366}>
        New root
      </DiagramText>
      <DiagramText x={756} y={388}>
        adopt first
      </DiagramText>

      <DiagramText x={440} y={436}>
        Overlap is deliberate: deploy and verify the new material before retiring the old.
      </DiagramText>
    </Figure>
  );
}
