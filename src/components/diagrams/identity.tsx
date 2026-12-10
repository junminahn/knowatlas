import { Arrow, DiagramText, Figure, Node, PathArrow } from './primitives';

/**
 * OAuth 2.0 authorization code flow with PKCE: the code travels through the
 * browser redirect, while the verifier exchange and tokens stay on the
 * direct client-to-server channel.
 */
export function OAuthCodeFlowDiagram() {
  return (
    <Figure
      title="OAuth 2.0 authorization code flow with PKCE"
      description="The client sends an authorization request with a PKCE code challenge through the browser to the authorization server, which authenticates the user and any consent, then redirects back with an authorization code. The client exchanges the code with the PKCE verifier directly with the token endpoint, receiving an access token and optionally an ID token or refresh token, and calls the resource server with the access token."
      caption="The code travels through the browser redirect; in a backend-mediated design the code exchange and provider tokens stay off the browser channel."
      viewBox="0 0 880 480"
    >
      <Node x={24} y={64} w={180} h={84} title="Client" lines={['browser / backend']} />
      <Node
        x={365}
        y={64}
        w={220}
        h={84}
        tone="accent"
        title="Authorization server"
        lines={['authorize + token endpoints']}
      />
      <Node x={642} y={64} w={214} h={84} title="Resource server" lines={['protected API']} />

      <Arrow x1={204} y1={96} x2={365} y2={96} label="1 · authorize" subLabel="PKCE challenge" />
      <PathArrow d="M420 148 V196 H122 V152" label="2 · code via redirect" labelX={270} labelY={188} />

      <Node x={24} y={286} w={180} h={80} tone="muted" title="Client (direct)" lines={['confidential']} />
      <Node x={365} y={286} w={220} h={80} tone="accent" title="Token endpoint" lines={['checks code + verifier']} />
      <Node x={642} y={286} w={214} h={80} title="Tokens issued" lines={['access (+ ID / refresh)']} />

      <Arrow x1={204} y1={326} x2={365} y2={326} label="3 · code + PKCE" subLabel="direct call" />
      <Arrow x1={585} y1={326} x2={642} y2={326} />
      <PathArrow d="M749 282 V152" dashed muted />
      <DiagramText x={764} y={224} anchor="start">
        5 · API call
      </DiagramText>

      <DiagramText x={440} y={418}>
        An intercepted code alone is not enough:
      </DiagramText>
      <DiagramText x={440} y={442}>
        the exchange also needs the PKCE verifier, which never travels through the redirect.
      </DiagramText>
    </Figure>
  );
}

/**
 * SAML 2.0 Web Browser SSO, service-provider initiated: AuthnRequest via
 * redirect binding, signed Response via POST binding to the ACS.
 */
export function SamlSsoDiagram() {
  return (
    <Figure
      title="SAML 2.0 Web Browser SSO, service-provider initiated"
      description="The user requests a protected page at the service provider, which redirects the browser to the identity provider with an AuthnRequest using the HTTP Redirect binding. The identity provider authenticates the user and auto-posts a signed Response containing assertions through the HTTP POST binding to the service provider's Assertion Consumer Service. After validating the assertion, the service provider creates a local session."
      caption="The request rides the redirect binding; the signed response rides the POST binding to the Assertion Consumer Service."
      viewBox="0 0 880 540"
    >
      <Node x={24} y={60} w={190} h={84} title="Browser" lines={['principal']} />
      <Node x={345} y={190} w={210} h={84} tone="accent" title="Service provider" lines={['ACS endpoint']} />
      <Node x={640} y={60} w={216} h={84} title="Identity provider" lines={['SSO service']} />

      <Arrow x1={214} y1={104} x2={345} y2={222} />
      <DiagramText x={168} y={196}>
        1 · page requested
      </DiagramText>
      <Arrow x1={555} y1={214} x2={640} y2={118} />
      <DiagramText x={600} y={132} anchor="end">
        2 · AuthnRequest
      </DiagramText>
      <DiagramText x={590} y={154} anchor="end">
        Redirect binding
      </DiagramText>
      <PathArrow d="M748 144 V300 H559" label="3 · signed Response" labelX={653} labelY={288} />
      <DiagramText x={653} y={352}>
        POST binding
      </DiagramText>

      <Node
        x={330}
        y={370}
        w={250}
        h={84}
        tone="warn"
        title="SP validates + logs in"
        lines={['signature · audience · time', 'creates local session']}
      />
      <PathArrow d="M450 274 V366" label="validated assertion" labelX={464} labelY={324} labelAnchor="start" />

      <DiagramText x={440} y={488}>
        The browser carries the messages; trust comes from the signed assertion
      </DiagramText>
      <DiagramText x={440} y={512}>
        and the metadata both sides exchanged beforehand.
      </DiagramText>
    </Figure>
  );
}

/**
 * SCIM provisioning lifecycle: a directory source drives create, update, and
 * deactivate operations so the application account converges before, between,
 * and after logins.
 */
export function ScimLifecycleDiagram() {
  return (
    <Figure
      title="SCIM provisioning lifecycle"
      description="A directory or human-resources source records joiner, mover, and leaver events. The identity provider's SCIM client pushes create, update, group-membership, and deactivate operations to the application's SCIM service provider, so the account exists before the first login, reflects changes without a sign-in, and is disabled when the person leaves."
      caption="Provisioning converges account state continuously — before the first login and after the last one."
      viewBox="0 0 880 460"
    >
      <Node
        x={24}
        y={100}
        w={190}
        h={92}
        title="Identity source"
        lines={['directory / HR system', 'joiner · mover · leaver']}
      />
      <Node
        x={315}
        y={100}
        w={210}
        h={92}
        tone="accent"
        title="SCIM client"
        lines={['identity provider', 'pushes changes']}
      />
      <Node
        x={615}
        y={100}
        w={241}
        h={92}
        title="Application"
        lines={['SCIM service provider', 'accounts + groups converge']}
      />

      <Arrow x1={214} y1={138} x2={315} y2={138} label="events" labelDy={-12} />
      <Arrow x1={525} y1={146} x2={615} y2={146} label="writes" labelDy={-12} />
      <DiagramText x={440} y={232}>
        create · PATCH updates · group changes · active: false on the leaver event
      </DiagramText>

      <Node x={24} y={286} w={264} h={72} tone="muted" title="Joiner" lines={['account exists before first login']} />
      <Node x={308} y={286} w={264} h={72} tone="muted" title="Mover" lines={['attributes change without sign-in']} />
      <Node x={592} y={286} w={264} h={72} tone="muted" title="Leaver" lines={['account disabled, access ends']} />

      <DiagramText x={440} y={418}>
        SSO proves who signed in; SCIM decides whether the account should exist at all.
      </DiagramText>
    </Figure>
  );
}

/**
 * OAuth 2.0 token exchange: a service exchanges a subject token for a new
 * token for a downstream service, preserving the actor chain in delegation.
 */
export function TokenExchangeDiagram() {
  return (
    <Figure
      title="Token exchange and delegation across services"
      description="A front-end service holding a user token exchanges it at the authorization server for a token scoped to a downstream service. In delegation, the issued token records the acting service in its actor claim, preserving the chain from the original user; in impersonation, it does not. The downstream service validates the new token's audience and actor chain before acting."
      caption="Each hop exchanges for a token scoped to the next service; delegation preserves the actor chain, impersonation hides it."
      viewBox="0 0 880 450"
    >
      <Node x={330} y={36} w={220} h={76} tone="accent" title="Authorization server" lines={['token exchange (STS)']} />

      <Node x={24} y={196} w={190} h={88} title="Service A" lines={['frontend service', 'holds the user token']} />
      <Node
        x={340}
        y={196}
        w={200}
        h={88}
        tone="accent"
        title="Service B"
        lines={['middle service', 'requests exchange']}
      />
      <Node x={660} y={196} w={196} h={88} title="Service C" lines={['downstream resource']} />

      <Arrow x1={214} y1={240} x2={340} y2={240} label="subject token" labelDy={-12} />
      <PathArrow d="M440 196 V116" label="exchange request" labelX={454} labelY={156} labelAnchor="start" />
      <Arrow x1={660} y1={240} x2={540} y2={240} label="delegated" subLabel="act = B" />

      <DiagramText x={440} y={360}>
        Delegation keeps the chain auditable; impersonation presents B as if it were the user.
      </DiagramText>
      <DiagramText x={440} y={388}>
        Some deployments support only one of the two — discover which before designing around the other.
      </DiagramText>
    </Figure>
  );
}

/**
 * Verifiable credential triangle: issuer signs for a wallet, the holder
 * presents to a verifier, and the verifier checks signature and status
 * without involving the holder's issuer relationship.
 */
export function VcTriangleDiagram() {
  return (
    <Figure
      title="Verifiable credential issuer–holder–verifier triangle"
      description="A credential issuer signs a verifiable credential and issues it to a holder's wallet. The holder later presents a proof derived from that credential to a verifier, disclosing only selected claims. The verifier checks the issuer signature, the holder's key binding, freshness such as a nonce, and credential status, without needing a bilateral relationship with the holder or contacting the issuer at presentation time."
      caption="The issuer signs once; the holder presents selectively; the verifier checks signature, binding, and status."
      viewBox="0 0 880 510"
    >
      <Node x={24} y={64} w={210} h={84} title="Credential issuer" lines={['signs the credential']} />
      <Node x={642} y={64} w={214} h={84} title="Verifier" lines={['checks signature + status']} />
      <Node x={330} y={300} w={220} h={84} tone="accent" title="Holder wallet" lines={['holds key + credential']} />

      <Arrow x1={638} y1={96} x2={238} y2={96} label="signature + status checks" labelDy={-12} muted dashed />

      <PathArrow d="M180 148 L372 296" label="1 · issues" labelX={262} labelY={250} labelAnchor="end" />
      <PathArrow d="M508 296 L700 152" label="2 · presents proof" labelX={640} labelY={206} labelAnchor="start" />

      <DiagramText x={440} y={436}>
        Issuance via OpenID4VCI; presentation via OpenID4VP with selective disclosure.
      </DiagramText>
      <DiagramText x={440} y={462}>
        No live issuer call is needed at presentation time.
      </DiagramText>
    </Figure>
  );
}
