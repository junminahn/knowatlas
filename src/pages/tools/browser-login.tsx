import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';

import BrowserLoginTool from '@site/src/components/browser-login/BrowserLoginTool';

export default function BrowserLoginPage() {
  return (
    <Layout
      title="Browser login tool"
      description="Try OpenID Connect and OAuth 2.0 sign-in directly in your browser: authorization code flow with PKCE against an authorization server you configure, with ID-token validation and UserInfo — no backend of your own."
    >
      <main className="container" style={{ padding: '2rem 1rem 4rem', maxWidth: '52rem' }}>
        <h1>Try browser-only sign-in</h1>
        <p>
          Some protocols let a browser application sign a user in with no application backend at all: the page redirects
          to an authorization server (OpenID Provider), receives an authorization code, exchanges it directly with PKCE
          (Proof Key for Code Exchange), and validates the resulting ID token locally. This tool runs that exact flow
          against an authorization server you configure — discovery, redirect sign-in, token exchange, ID-token
          signature and claims validation, UserInfo, and RP-initiated sign-out — entirely from this tab.
        </p>
        <p>
          It demonstrates the public-client pattern of{' '}
          <Link to="/docs/identity-protocols/oauth-2">the OAuth 2.0 framework</Link> with the identity layer from{' '}
          <Link to="/docs/identity-protocols/openid-connect">OpenID Connect</Link>. Read the boundary notes below before
          pointing it at anything real.
        </p>

        <BrowserLoginTool />

        <h2>What you need first</h2>
        <ul>
          <li>
            An authorization server (OP) that supports <strong>public browser clients</strong> and lets browser code
            call its discovery, token, JWKS, and UserInfo endpoints (CORS — cross-origin resource sharing). Backend /
            confidential-client configurations will fail the token exchange by design.
          </li>
          <li>
            A registered <strong>single-page application client</strong> at that server with authorization-code grant
            enabled and <strong>this page’s exact URL</strong> as an allowed redirect URI (and, for sign-out redirects,
            as an allowed post-logout redirect URI). The tool’s Redirect URI field shows the value to register; register
            it character-for-character.
          </li>
          <li>
            HTTPS (or http://localhost) — PKCE and signature verification need Web Crypto, which browsers only expose in
            secure contexts.
          </li>
        </ul>
        <p>
          Issuer examples in the form are starting points for discovery only; every example still requires your own
          registered client for the exact redirect URI above. A local development OP (for example a self-hosted identity
          server you run for testing) works the same way.
        </p>

        <h2>What just happened, step by step</h2>
        <ol>
          <li>
            <strong>Discovery.</strong> The tool fetched the authorization server’s metadata document and checked the
            issuer string, endpoints, code-flow support, and PKCE <code>S256</code> advertisement. Discovery is a
            lookup, not trust: the issuer value you typed is the trust anchor everything else is checked against.
          </li>
          <li>
            <strong>Redirect.</strong> At sign-in the tool generated a PKCE verifier, <code>state</code>, and{' '}
            <code>nonce</code>, stored them only in this tab’s session storage, and sent your browser to the provider.
            You authenticated <em>there</em> — this page never sees a password.
          </li>
          <li>
            <strong>Code exchange.</strong> Back on this page, the tool checked <code>state</code>, then exchanged the
            code directly with the token endpoint, presenting the PKCE verifier the redirect never carried.
          </li>
          <li>
            <strong>ID-token validation.</strong> The tool fetched the provider’s JWKS, verified the ID token’s
            signature, and checked issuer, audience, times, and nonce. Only then did it display the claims as trusted —
            decoding without verifying would prove nothing. In OAuth-only mode there is no ID token, and correctly so:
            another party’s access token never proves who signed in to this page.
          </li>
          <li>
            <strong>UserInfo and sign-out.</strong> UserInfo returned current claims for the same subject, and
            RP-initiated logout used the provider’s end-session endpoint. Tokens lived in page memory throughout;
            clearing local state erases them here without revoking them at the provider.
          </li>
        </ol>

        <h2>Where browser-only login stops</h2>
        <p>
          <strong>SAML 2.0</strong> deliberately does not appear in this tool: its service provider is a server-side
          component that validates assertions and creates sessions, so a static page cannot safely play that role.
          <strong> WebAuthn passkeys</strong> run their ceremony in the browser, but a relying-party server must issue
          challenges and verify assertions — with an IdP doing that work, the passkey is the IdP’s login method and the
          federation result still arrives here as an OIDC or SAML assertion.
          <strong> Verifiable-credential wallets</strong> can present proof to browser-side verifiers, but that
          presentation targets verifiers designed for wallet protocols, not a general sign-in button.
        </p>
        <p>
          And the enduring caveat: “no backend” covers the <em>login</em>, not protected data. Any API this page calls
          must validate the access token and authorize every request server-side, and browser-held tokens are exposed to
          script running in the page — the custody tradeoffs (in-memory storage, rotating refresh tokens, XSS impact)
          are developed in <Link to="/docs/authentication/flow-patterns">authentication flow patterns</Link>, Pattern 3.
        </p>

        <h2>Next</h2>
        <ul>
          <li>
            <Link to="/docs/identity-protocols/openid-connect">OpenID Connect: identity on top of OAuth 2.0</Link> —
            ID-token validation, UserInfo rules, assurance, logout mechanisms.
          </li>
          <li>
            <Link to="/docs/identity-protocols/oauth-hardening">Hardening OAuth 2.0 deployments</Link> — discovery,
            pushed authorization requests, sender-constrained tokens, FAPI 2.0.
          </li>
          <li>
            <Link to="/docs/authentication/flow-patterns">Authentication flow patterns</Link> — how this public-client
            pattern compares with backend sessions and token-vault designs.
          </li>
        </ul>
      </main>
    </Layout>
  );
}
