import { Arrow, Badge, DiagramText, Figure, Node, PathArrow, Zone } from './primitives';

/**
 * Token-vault hybrid: provider tokens stay in the backend vault while the
 * vault handle and the local API token follow independent paths.
 */
export function TokenVaultDiagram() {
  return (
    <Figure
      title="Token-vault BFF credential custody"
      description="The identity provider issues upstream provider tokens to the backend, which exchanges them server-to-server and stores them in a backend vault inside the trusted zone. The browser receives only an opaque vault-session handle, transported by HttpOnly cookie or JSON body, and separately holds a short-lived local access token in memory for API calls. The local token may be Bearer or DPoP-bound; that choice does not protect the vault handle."
      caption="Provider tokens stay in the backend vault; the browser holds only the vault handle and a separate short-lived local access token."
      viewBox="0 0 880 460"
    >
      <Node x={24} y={96} w={190} h={84} title="Identity provider" lines={['issues provider tokens']} />
      <Zone x={300} y={64} w={252} h={132} label="Backend trusted zone" tone="accent" />
      <Node x={316} y={96} w={220} h={84} tone="accent" title="Backend / BFF" lines={['provider tokens in vault']} />
      <Node x={628} y={96} w={228} h={84} title="Browser" lines={['vault handle only', 'refresh · logout here']} />

      <Arrow x1={214} y1={124} x2={316} y2={124} label="auth code" labelDy={-12} />
      <Arrow x1={316} y1={152} x2={218} y2={152} label="token exchange (server-to-server)" labelDy={58} muted dashed />
      <Arrow x1={536} y1={138} x2={628} y2={138} label="handle" labelDy={-12} />

      <Node x={24} y={300} w={220} h={84} title="Application API" lines={['validates the local token']} />
      <Node
        x={628}
        y={300}
        w={228}
        h={84}
        tone="accent"
        title="Browser memory"
        lines={['local access token', 'Bearer or DPoP-bound']}
      />

      <PathArrow d="M426 196 V250 H742 V296" label="issues local token" labelX={584} labelY={240} />
      <Arrow x1={628} y1={342} x2={248} y2={342} label="local token / DPoP proof" labelDy={-12} />

      <DiagramText x={440} y={430}>
        DPoP-binding the local token does not automatically protect the vault handle.
      </DiagramText>
    </Figure>
  );
}

/**
 * Logout propagates across browser, backend, provider grant, and IdP
 * layers; already-issued stateless tokens may remain valid.
 */
export function LogoutPropagationDiagram() {
  return (
    <Figure
      title="Logout propagation across browser, backend, provider, and identity provider"
      description="Logout starts in the browser by clearing local state, then deletes the backend session or vault and clears cookies, revokes the upstream provider grant where supported, and optionally ends the IdP session through browser-mediated logout. Separately, IdP backchannel logout can revoke backend sessions server-to-server. Already-issued access tokens are not retroactively erased and expire naturally or are checked against revocation state."
      caption="Logout propagates across browser, backend, provider-grant, and IdP layers, but already-issued stateless tokens may remain valid."
      viewBox="0 0 880 408"
    >
      <DiagramText x={24} y={52} anchor="start">
        Start in the browser, then propagate →
      </DiagramText>
      <Node x={340} y={36} w={300} h={56} tone="muted" title="IdP backchannel logout" />

      <Node x={33} y={150} w={184} h={96} title="Browser" lines={['clear local state', 'tokens + handles']} />
      <Node x={243} y={150} w={184} h={96} title="Backend / vault" lines={['delete session', 'clear cookies']} />
      <Node x={453} y={150} w={184} h={96} title="Provider grant" lines={['revoke upstream', 'tokens if supported']} />
      <Node x={663} y={150} w={184} h={96} title="IdP session" lines={['end via RP-initiated', 'logout (optional)']} />
      <Badge cx={33} cy={150}>
        1
      </Badge>
      <Badge cx={243} cy={150}>
        2
      </Badge>
      <Badge cx={453} cy={150}>
        3
      </Badge>
      <Badge cx={663} cy={150}>
        4
      </Badge>

      <Arrow x1={217} y1={198} x2={243} y2={198} />
      <Arrow x1={427} y1={198} x2={453} y2={198} />
      <Arrow x1={637} y1={198} x2={663} y2={198} />

      <PathArrow d="M490 92 V118 H335 V146" dashed muted />
      <DiagramText x={502} y={112} anchor="start">
        server-to-server — bypasses the browser
      </DiagramText>

      <Arrow x1={335} y1={246} x2={335} y2={286} dashed muted />
      <DiagramText x={347} y={270} anchor="start">
        not retroactively erased
      </DiagramText>
      <Node
        x={250}
        y={290}
        w={380}
        h={88}
        tone="warn"
        title="Already-issued access token"
        lines={['expires naturally, or is checked', 'against revocation state']}
      />
    </Figure>
  );
}
