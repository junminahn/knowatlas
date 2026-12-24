import type { QuizGuide, QuizTopic } from './types';

function guide(id: string, label: string): QuizGuide {
  return { id, label, route: `/docs/${id}` };
}

export const QUIZ_TOPICS: QuizTopic[] = [
  {
    id: 'authentication',
    label: 'Authentication & Authorization',
    groups: [
      {
        id: 'authentication',
        label: 'Authentication & Authorization',
        guides: [
          guide('authentication/browser-backend', 'Browser ↔ backend authentication'),
          guide('authentication/flow-patterns', 'Authentication flow patterns'),
        ],
      },
    ],
  },
  {
    id: 'cryptography',
    label: 'Cryptography',
    groups: [
      {
        id: 'cryptography-core',
        label: 'Cryptography',
        guides: [
          guide('cryptography/overview', 'Cryptography in web systems'),
          guide('cryptography/algorithms', 'Choosing cryptographic algorithms'),
          guide('cryptography/application-patterns', 'Application cryptography patterns'),
        ],
      },
      {
        id: 'certificates-and-pki',
        label: 'Certificates & PKI',
        guides: [
          guide('cryptography/certificates-and-pki/foundations', 'X.509 certificates and PKI'),
          guide('cryptography/certificates-and-pki/certificate-requests', 'Create certificate requests with OpenSSL'),
          guide('cryptography/certificates-and-pki/validation-and-deployment', 'Certificate validation and deployment'),
          guide('cryptography/certificates-and-pki/lifecycle', 'Certificate lifecycle and PKI operations'),
          guide('cryptography/certificates-and-pki/post-quantum', 'Post-quantum certificates and migration'),
          guide('cryptography/certificates-and-pki/browser-enrollment', 'Browser-based key generation and enrollment'),
        ],
      },
    ],
  },
  {
    id: 'identity-protocols',
    label: 'Identity & Federation Protocols',
    groups: [
      {
        id: 'identity-protocols',
        label: 'Identity & Federation Protocols',
        guides: [
          guide('identity-protocols/overview', 'Identity delegation and federation in web systems'),
          guide('identity-protocols/oauth-2', 'The OAuth 2.0 authorization framework'),
          guide('identity-protocols/oauth-hardening', 'Hardening OAuth 2.0 deployments'),
          guide('identity-protocols/openid-connect', 'OpenID Connect: identity on top of OAuth 2.0'),
          guide('identity-protocols/saml-2', 'SAML 2.0: assertions, bindings, and federation'),
          guide('identity-protocols/provisioning-scim', 'Provisioning identities with SCIM'),
          guide('identity-protocols/delegated-flows', 'Delegated and decoupled authorization flows'),
          guide('identity-protocols/negotiated-authorization', 'Negotiated access: GNAP, UMA, and authorization APIs'),
          guide('identity-protocols/verifiable-credentials', 'Verifiable credentials and wallet protocols'),
        ],
      },
    ],
  },
  {
    id: 'networking',
    label: 'Networking & Traffic Management',
    groups: [
      {
        id: 'networking',
        label: 'Networking & Traffic Management',
        guides: [
          guide('networking/overview', 'Traffic management in web systems'),
          guide('networking/forward-proxies', 'Forward proxies and outbound access'),
          guide('networking/reverse-proxies', 'Reverse proxies'),
          guide('networking/load-balancing', 'Load balancing and traffic distribution'),
          guide('networking/api-gateways', 'API gateways and API policy'),
          guide('networking/kubernetes-services', 'Kubernetes Services and Service types'),
          guide('networking/kubernetes-ingress', 'Kubernetes ingress and Gateway API'),
          guide('networking/service-mesh', 'Service mesh architecture'),
          guide('networking/cdn-and-waf', 'CDNs, WAFs, and edge delivery'),
          guide('networking/nat-firewalls-and-vpns', 'NAT, firewalls, VPNs, and related boundaries'),
          guide('networking/realtime-sync', 'Keeping browser and backend state in sync'),
          guide('networking/architecture-selection', 'Choosing and operating a traffic architecture'),
        ],
      },
    ],
  },
  {
    id: 'rendering',
    label: 'Web Rendering & Delivery',
    groups: [
      {
        id: 'rendering',
        label: 'Web Rendering & Delivery',
        guides: [guide('rendering/rendering-strategies', 'Ways to render a web page')],
      },
    ],
  },
  {
    id: 'messaging',
    label: 'Messaging & Event Streaming',
    groups: [
      {
        id: 'messaging',
        label: 'Messaging & Event Streaming',
        guides: [guide('messaging/messaging-systems', 'Message queues and event streaming')],
      },
    ],
  },
  {
    id: 'unix-linux',
    label: 'Unix & Linux Systems',
    groups: [
      {
        id: 'unix-linux',
        label: 'Unix & Linux Systems',
        guides: [guide('unix-linux/family-trees', 'Linux distribution family trees')],
      },
    ],
  },
  {
    id: 'system-design',
    label: 'System Design Case Studies',
    groups: [
      {
        id: 'system-design',
        label: 'System Design Case Studies',
        guides: [
          guide('system-design/read-receipts', 'Read receipts with cursors'),
          guide('system-design/watch-progress', 'Resume playback with checkpointed progress'),
          guide('system-design/file-sync', 'Sync files by content'),
          guide('system-design/live-location', 'Live location without flooding'),
          guide('system-design/distributed-counters', 'Distributed counters without a hot partition'),
          guide('system-design/reservations-and-holds', 'Book without double-booking'),
          guide('system-design/autocomplete', 'Prefix suggestions in milliseconds'),
          guide('system-design/adaptive-bitrate-streaming', 'Adaptive bitrate streaming'),
          guide('system-design/cancellable-generation', 'Stopping a stream frees the work'),
        ],
      },
    ],
  },
  {
    id: 'ai-security-scanning',
    label: 'AI-Assisted Security Scanning',
    groups: [
      {
        id: 'ai-security-scanning',
        label: 'AI-Assisted Security Scanning',
        guides: [
          guide('ai-security-scanning/scanning-methodology', 'Security scanning methodology'),
          guide('ai-security-scanning/ai-assistant-patterns', 'AI assistant patterns for scanning'),
          guide('ai-security-scanning/agent-foundations', 'Retrieval, tool use, and control'),
        ],
      },
    ],
  },
  {
    id: 'tools',
    label: 'Tools',
    groups: [
      {
        id: 'tools',
        label: 'Tools',
        guides: [
          guide('tools/overview', 'Interactive tools'),
          guide('tools/browser-login', 'Browser login tool'),
          guide('tools/key-generator', 'Encryption key generator'),
        ],
      },
    ],
  },
];

export const ALL_GUIDES: QuizGuide[] = QUIZ_TOPICS.flatMap((topic) => topic.groups.flatMap((group) => group.guides));

export const GUIDE_BY_ID = new Map<string, QuizGuide>(ALL_GUIDES.map((g) => [g.id, g]));

export const TOPIC_ID_BY_GUIDE = new Map<string, string>();
for (const topic of QUIZ_TOPICS) {
  for (const group of topic.groups) {
    for (const g of group.guides) {
      TOPIC_ID_BY_GUIDE.set(g.id, topic.id);
    }
  }
}

export function topicLabelForGuide(guideId: string): string {
  const topicId = TOPIC_ID_BY_GUIDE.get(guideId);
  return QUIZ_TOPICS.find((t) => t.id === topicId)?.label ?? guideId;
}
