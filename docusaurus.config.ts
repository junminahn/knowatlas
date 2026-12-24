import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import type { PluginOptions } from '@signalwire/docusaurus-plugin-llms-txt';

const config: Config = {
  title: 'The Knowledge Atlas',
  tagline: 'A field guide to web architecture.',
  favicon: 'img/favicon.svg',

  url: process.env.DOCS_URL ?? 'http://localhost',
  baseUrl: process.env.DOCS_BASE_URL ?? '/',

  organizationName: 'knowatlas',
  projectName: 'knowatlas',
  trailingSlash: false,
  onBrokenLinks: 'throw',

  plugins: [
    [
      '@cmfcmf/docusaurus-search-local',
      {
        indexDocs: true,
        indexBlog: false,
        indexPages: true,
      },
    ],
    [
      '@docusaurus/plugin-client-redirects',
      {
        redirects: [
          {
            from: '/docs/browser-backend-authentication',
            to: '/docs/authentication/browser-backend',
          },
          {
            from: '/docs/authentication-flow-patterns',
            to: '/docs/authentication/flow-patterns',
          },
          {
            from: '/tools/browser-login',
            to: '/docs/tools/browser-login',
          },
          {
            from: '/docs/unix-linux/filesystem-trees',
            to: '/docs/unix-linux/family-trees',
          },
        ],
      },
    ],
    // Agent-readable exports: llms.txt index + per-page Markdown + llms-full.txt,
    // generated from rendered HTML at postBuild into the static build output.
    [
      '@signalwire/docusaurus-plugin-llms-txt',
      {
        siteTitle: 'The Knowledge Atlas',
        siteDescription:
          'Practical guides to the protocols, boundaries, and design decisions behind web systems: browser/backend authentication, identity and federation protocols (OAuth, OIDC, SAML, SCIM), cryptography and PKI, networking/traffic management, Linux distribution family trees, system design case studies, and AI-assisted security scanning.',
        depth: 2,
        content: {
          enableMarkdownFiles: true,
          enableLlmsFullTxt: true,
          includeDocs: true,
          includeBlog: false,
          includePages: false,
        },
      } satisfies PluginOptions,
    ],
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          path: 'docs',
          sidebarPath: './sidebars.ts',
        },
        blog: false,
        debug: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    colorMode: {
      respectPrefersColorScheme: true,
    },
    navbar: {
      title: 'The Knowledge Atlas',
      logo: {
        alt: 'The Knowledge Atlas',
        src: 'img/logo.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'guidesSidebar',
          label: 'Guides',
          position: 'left',
        },
        {
          to: '/quiz',
          label: 'Quiz',
          position: 'left',
        },
        {
          type: 'docSidebar',
          sidebarId: 'toolsSidebar',
          label: 'Tools',
          position: 'left',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Explore',
          items: [
            {
              label: 'All guides',
              to: '/docs',
            },
            {
              label: 'Quiz',
              to: '/quiz',
            },
            {
              label: 'All tools',
              to: '/docs/tools',
            },
            {
              label: 'Browser login tool',
              to: '/docs/tools/browser-login',
            },
            {
              label: 'Encryption key generator',
              to: '/docs/tools/key-generator',
            },
            {
              label: 'Authentication & Authorization',
              to: '/docs/authentication',
            },
            {
              label: 'Cryptography',
              to: '/docs/cryptography',
            },
            {
              label: 'Certificates & PKI',
              to: '/docs/cryptography/certificates-and-pki',
            },
            {
              label: 'Networking & Traffic Management',
              to: '/docs/networking',
            },
            {
              label: 'Identity & Federation Protocols',
              to: '/docs/identity-protocols',
            },
            {
              label: 'Web Rendering & Delivery',
              to: '/docs/rendering-and-delivery',
            },
            {
              label: 'Messaging & Event Streaming',
              to: '/docs/messaging',
            },
            {
              label: 'Unix & Linux Systems',
              to: '/docs/unix-and-linux',
            },
            {
              label: 'System Design Case Studies',
              to: '/docs/system-design',
            },
            {
              label: 'AI-Assisted Security Scanning',
              to: '/docs/ai-assisted-security-scanning',
            },
          ],
        },
        {
          title: 'Core topics',
          items: [
            {
              label: 'OpenID Connect',
              href: 'https://openid.net/developers/how-connect-works/',
            },
            {
              label: 'OAuth 2.0 security',
              href: 'https://datatracker.ietf.org/doc/html/rfc9700',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} The Knowledge Atlas`,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
