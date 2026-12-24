import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';

import styles from './index.module.css';

const guides = [
  {
    number: '01',
    label: 'Mental model',
    title: 'Browser ↔ backend authentication',
    description:
      'See where identity, sessions, and API credentials belong. Compare server-side session cookies with short-lived access tokens.',
    to: '/docs/authentication/browser-backend',
    linkLabel: 'Build the mental model',
  },
  {
    number: '02',
    label: 'Flow patterns',
    title: 'From sign-in to API authorization',
    description:
      'Compare backend sessions, a token-vault BFF, and direct SPA authorization. Follow the credentials through each request and response.',
    to: '/docs/authentication/flow-patterns',
    linkLabel: 'Compare the flow patterns',
  },
  {
    number: '03',
    label: 'Cryptography',
    title: 'Cryptography in web systems',
    description:
      'Build a practical mental model of encryption, hashes, MACs, signatures, key derivation, and secure random values.',
    to: '/docs/cryptography/overview',
    linkLabel: 'Learn the foundations',
  },
  {
    number: '04',
    label: 'Application patterns',
    title: 'Apply cryptography without inventing it',
    description:
      'Explore TLS, password hashing, AEAD, envelope encryption, signed tokens, hybrid encryption, and key rotation.',
    to: '/docs/cryptography/application-patterns',
    linkLabel: 'Explore application patterns',
  },
  {
    number: '05',
    label: 'Networking',
    title: 'Traffic management in web systems',
    description:
      'Compare proxies, load balancers, API gateways, ingress, service meshes, and edge delivery through request paths and trust boundaries.',
    to: '/docs/networking/overview',
    linkLabel: 'Map the traffic path',
  },
  {
    number: '06',
    label: 'Identity protocols',
    title: 'OAuth, OIDC, SAML, and beyond',
    description:
      'Four jobs — authenticate, delegate, provision, present credentials — mapped to OAuth 2.0, OpenID Connect, SAML, SCIM, GNAP, and verifiable credentials.',
    to: '/docs/identity-protocols/overview',
    linkLabel: 'Map the protocol families',
  },
  {
    number: '07',
    label: 'Rendering',
    title: 'Ways to render a web page',
    description:
      'Compare client-side, server-side, static, streamed, and island rendering by when HTML is produced and when a page becomes interactive.',
    to: '/docs/rendering/rendering-strategies',
    linkLabel: 'Choose a rendering strategy',
  },
  {
    number: '08',
    label: 'Messaging',
    title: 'Message queues and event streaming',
    description:
      'Work queues, pub/sub fan-out, and retained logs compared — and where Kafka, RabbitMQ, NATS, and Redis actually fit.',
    to: '/docs/messaging/messaging-systems',
    linkLabel: 'Compare the delivery models',
  },
  {
    number: '09',
    label: 'Unix & Linux',
    title: 'Linux distribution family trees',
    description:
      'Debian to Ubuntu to Zorin OS, Arch, Slackware, Gentoo, and the SUSE/RHEL lines — telling trunks, derivatives, forks, and clones apart.',
    to: '/docs/unix-linux/family-trees',
    linkLabel: 'Trace the family trees',
  },
  {
    number: '10',
    label: 'System design',
    title: 'Design exercises at scale',
    description:
      'Read receipts, watch progress, file sync, live location, counters, reservations, autocomplete, adaptive bitrate, and stop-generating — each reduced to its durable pattern.',
    to: '/docs/system-design/read-receipts',
    linkLabel: 'Start with read receipts',
  },
  {
    number: '11',
    label: 'AI security scanning',
    title: 'Scan with an assistant, verify like an auditor',
    description:
      'Scope, map, ledger coverage, hunt by tracing data flow — then make a fresh verifier, not the finder, prove every finding.',
    to: '/docs/ai-security-scanning/scanning-methodology',
    linkLabel: 'Learn the methodology',
  },
];

const principles = [
  {
    title: 'Keep secrets server-side',
    description: 'Client secrets and upstream provider tokens belong behind the backend trust boundary.',
  },
  {
    title: 'Choose each credential',
    description: 'Session handles, application tokens, and provider tokens have different owners and lifetimes.',
  },
  {
    title: 'Authorize every request',
    description: 'Authentication establishes identity. Your backend still decides what that identity may do.',
  },
];

export default function Home() {
  return (
    <Layout description="Clear, practical field guides to web architecture, identity, cryptography, traffic management, system design, and AI-assisted security scanning.">
      <main>
        <section className={styles.hero} aria-labelledby="home-title">
          <div className={`container ${styles.heroInner}`}>
            <div className={styles.heroCopy}>
              <p className={styles.eyebrow}>A field guide to web architecture</p>
              <h1 id="home-title">Understand the systems behind the screen.</h1>
              <p className={styles.heroDescription}>
                Clear explanations and concrete implementations for the boundaries that matter—starting with browser and
                backend authentication.
              </p>
              <div className={styles.heroActions}>
                <Link className={`${styles.action} ${styles.primaryAction}`} to="/docs/authentication/browser-backend">
                  Start with authentication <span aria-hidden="true">→</span>
                </Link>
                <Link className={`${styles.action} ${styles.secondaryAction}`} to="/docs/authentication/flow-patterns">
                  Compare flow patterns
                </Link>
                <Link className={`${styles.action} ${styles.secondaryAction}`} to="/quiz">
                  Test yourself with a quiz
                </Link>
              </div>
            </div>

            <div className={styles.authCard} aria-label="Authentication architecture at a glance">
              <div className={styles.cardHeader}>
                <span>First guide</span>
                <span className={styles.status}>
                  <span aria-hidden="true" /> Authentication
                </span>
              </div>
              <h2>One flow. Three responsibilities.</h2>
              <ol className={styles.actorList}>
                <li>
                  <span className={styles.actorNumber}>01</span>
                  <div>
                    <strong>Browser</strong>
                    <p>Starts sign-in and holds only the credentials the design requires.</p>
                  </div>
                  <span className={styles.actorTag}>Experience</span>
                </li>
                <li>
                  <span className={styles.actorNumber}>02</span>
                  <div>
                    <strong>Backend</strong>
                    <p>Validates identity, protects secrets, and authorizes API requests.</p>
                  </div>
                  <span className={styles.actorTag}>Trust</span>
                </li>
                <li>
                  <span className={styles.actorNumber}>03</span>
                  <div>
                    <strong>Identity provider</strong>
                    <p>Authenticates the user through OpenID Connect.</p>
                  </div>
                  <span className={styles.actorTag}>Identity</span>
                </li>
              </ol>
              <div className={styles.cardNote}>
                <span aria-hidden="true">↳</span> Provider tokens can stay behind the backend.
              </div>
            </div>
          </div>
        </section>

        <section className={styles.topicStrip} aria-label="Topics covered">
          <div className={`container ${styles.topicInner}`}>
            <span>OpenID Connect</span>
            <span>OAuth 2.0</span>
            <span>SAML 2.0</span>
            <span>SCIM</span>
            <span>Access tokens</span>
            <span>DPoP</span>
            <span>AEAD</span>
            <span>X.509 & PKI</span>
            <span>Key management</span>
            <span>Password hashing</span>
            <span>Reverse proxies</span>
            <span>API gateways</span>
            <span>Service mesh</span>
            <span>Web rendering</span>
            <span>Event streaming</span>
            <span>Family trees</span>
            <span>System design</span>
            <span>AI security scanning</span>
          </div>
        </section>

        <section className={`container ${styles.guides}`} aria-labelledby="guides-title">
          <div className={styles.sectionHeading}>
            <div>
              <p className={styles.sectionEyebrow}>Featured guides</p>
              <h2 id="guides-title">Build the mental model, then apply it</h2>
            </div>
            <p>
              Explore identity flows, practical cryptography, and traffic architecture through trust boundaries,
              concrete patterns, and tradeoffs.
            </p>
          </div>
          <div className={styles.guideGrid}>
            {guides.map(({ number, label, title, description, to, linkLabel }) => (
              <article key={number} className={styles.guideCard}>
                <div className={styles.guideMeta}>
                  <span>{number}</span>
                  <span>{label}</span>
                </div>
                <h3>{title}</h3>
                <p>{description}</p>
                <Link to={to}>
                  {linkLabel} <span aria-hidden="true">↗</span>
                </Link>
              </article>
            ))}
          </div>
        </section>

        <section className={styles.principles} aria-labelledby="principles-title">
          <div className="container">
            <p className={styles.sectionEyebrow}>The guiding principle</p>
            <h2 id="principles-title">Draw the trust boundary first.</h2>
            <div className={styles.principleGrid}>
              {principles.map(({ title, description }, index) => (
                <div key={title} className={styles.principle}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
    </Layout>
  );
}
