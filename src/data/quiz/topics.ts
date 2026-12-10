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
          guide('networking/kubernetes-ingress', 'Kubernetes ingress and Gateway API'),
          guide('networking/service-mesh', 'Service mesh architecture'),
          guide('networking/cdn-and-waf', 'CDNs, WAFs, and edge delivery'),
          guide('networking/nat-firewalls-and-vpns', 'NAT, firewalls, VPNs, and related boundaries'),
          guide('networking/architecture-selection', 'Choosing and operating a traffic architecture'),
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
