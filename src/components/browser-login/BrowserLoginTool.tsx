import { useEffect, useRef, useState } from 'react';

import styles from './browser-login.module.css';
import {
  buildAuthorizeUrl,
  clearTransaction,
  exchangeCode,
  fetchDiscovery,
  fetchUserInfo,
  loadAndClearLogoutState,
  loadTransaction,
  randomBase64Url,
  saveLogoutState,
  saveTransaction,
  sha256Base64Url,
  verifyAndValidateIdToken,
  type DiscoveryCheck,
  type DiscoveryResult,
  type IdTokenValidation,
  type LoginMode,
  type StoredTransaction,
  type TokenResponse,
} from './oidc';

interface LoginResult {
  mode: LoginMode;
  tokens: TokenResponse;
  expiresAt: Date | null;
  validation: IdTokenValidation | null;
  validationError: string | null;
  userinfo: Record<string, unknown> | null;
  userinfoError: string | null;
  endSessionEndpoint: string | null;
}

function formatClaimValue(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return JSON.stringify(value);
}

function ChecksList({ checks }: { checks: DiscoveryCheck[] }) {
  return (
    <ul className={styles.checks}>
      {checks.map((check) => (
        <li key={check.id} className={check.ok ? styles.checkPass : styles.checkFail}>
          <span className={styles.badge}>{check.ok ? 'Pass' : 'Fail'}</span>
          <span>
            {check.label}
            {check.detail ? <span className={styles.checkDetail}> — {check.detail}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ClaimsTable({ claims }: { claims: Record<string, unknown> }) {
  const rows = Object.entries(claims);
  if (rows.length === 0) {
    return <p className={styles.muted}>No claims.</p>;
  }
  return (
    <div className={styles.tableWrap}>
      <table className={styles.claimsTable}>
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>{formatClaimValue(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TokenBox({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className={styles.tokenBox}>
      <div className={styles.tokenHeader}>
        <span>{label}</span>
        <button type="button" className={styles.smallButton} onClick={onCopy} aria-live="polite">
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <code className={styles.tokenValue}>{value}</code>
    </div>
  );
}

function cleanUrlToPath(): void {
  const url = new URL(window.location.href);
  url.search = '';
  window.history.replaceState({}, '', url.pathname + url.hash);
}

export default function BrowserLoginTool() {
  const [capability, setCapability] = useState<'checking' | 'ready' | 'unavailable'>('checking');
  const [mode, setMode] = useState<LoginMode>('oidc');
  const [issuer, setIssuer] = useState('');
  const [clientId, setClientId] = useState('');
  const [redirectUri, setRedirectUri] = useState('');
  const [scopes, setScopes] = useState('openid profile email');
  const [discovery, setDiscovery] = useState<DiscoveryResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<LoginResult | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const ready = window.isSecureContext && !!window.crypto?.subtle;
    setCapability(ready ? 'ready' : 'unavailable');
    const currentPageUrl = `${window.location.origin}${window.location.pathname}`;
    setRedirectUri(currentPageUrl);

    const params = new URLSearchParams(window.location.search);
    const stored = loadTransaction();
    if (stored) {
      setMode(stored.mode);
      setIssuer(stored.issuer);
      setClientId(stored.clientId);
      setRedirectUri(stored.redirectUri);
      setScopes(stored.scopes);
    }

    if (params.has('error')) {
      const err = params.get('error') ?? 'unknown error';
      const desc = params.get('error_description');
      cleanUrlToPath();
      clearTransaction();
      setError(`The authorization server returned an error: ${err}${desc ? ` — ${desc}` : ''}`);
      return;
    }

    if (params.has('code')) {
      const code = params.get('code') as string;
      const state = params.get('state');
      cleanUrlToPath();
      if (!stored) {
        setError(
          'Received an authorization response, but no matching sign-in transaction exists in this tab (it may have expired after 10 minutes, or this browser started the flow elsewhere). Start again from step 1.',
        );
        return;
      }
      if (!state || state !== stored.state) {
        clearTransaction();
        setError('State mismatch on the authorization response — refusing to exchange this code. Start sign-in again.');
        return;
      }
      void finishCallback(stored, code);
    } else if (params.has('state')) {
      const returnedState = params.get('state');
      const expectedLogoutState = loadAndClearLogoutState();
      cleanUrlToPath();
      clearTransaction();
      if (returnedState && expectedLogoutState === returnedState) {
        setNotice(
          'You returned from sign-out at the provider. Local demo tokens were held in memory only and are gone; the provider session was ended where it supported RP-initiated logout.',
        );
      }
    }
    // finishCallback is defined below; the ref guard makes this run once.
  }, []);

  async function finishCallback(txn: StoredTransaction, code: string): Promise<void> {
    const tokenEndpoint = txn.discovery.token_endpoint as string;
    setBusy('Exchanging the authorization code at the token endpoint…');
    let tokens: TokenResponse;
    try {
      tokens = await exchangeCode(tokenEndpoint, {
        code,
        redirectUri: txn.redirectUri,
        clientId: txn.clientId,
        codeVerifier: txn.codeVerifier,
      });
    } catch (e) {
      clearTransaction();
      setBusy(null);
      setError(e instanceof Error ? e.message : 'Token exchange failed.');
      return;
    }
    clearTransaction();

    const expiresAt = typeof tokens.expires_in === 'number' ? new Date(Date.now() + tokens.expires_in * 1000) : null;
    let validation: IdTokenValidation | null = null;
    let validationError: string | null = null;
    if (txn.mode === 'oidc' && typeof tokens.id_token === 'string') {
      setBusy('Validating the ID token against the provider JWKS…');
      try {
        validation = await verifyAndValidateIdToken(tokens.id_token, txn.discovery.jwks_uri as string, {
          issuer: txn.issuer,
          clientId: txn.clientId,
          nonce: txn.nonce,
        });
      } catch (e) {
        validationError = e instanceof Error ? e.message : 'ID-token validation could not be completed.';
      }
    }

    let userinfo: Record<string, unknown> | null = null;
    let userinfoError: string | null = null;
    if (
      txn.mode === 'oidc' &&
      typeof txn.discovery.userinfo_endpoint === 'string' &&
      typeof tokens.access_token === 'string'
    ) {
      try {
        userinfo = await fetchUserInfo(txn.discovery.userinfo_endpoint, tokens.access_token);
      } catch (e) {
        userinfoError = e instanceof Error ? e.message : 'UserInfo request failed.';
      }
    }

    setResult({
      mode: txn.mode,
      tokens,
      expiresAt,
      validation,
      validationError,
      userinfo,
      userinfoError,
      endSessionEndpoint:
        typeof txn.discovery.end_session_endpoint === 'string' ? txn.discovery.end_session_endpoint : null,
    });
    setBusy(null);
    setNotice(
      txn.mode === 'oidc'
        ? 'Sign-in complete. Tokens exist only in this page’s memory — reload or close the tab and they are gone. The provider session itself persists until it expires or you sign out below.'
        : 'Access token obtained. It exists only in this page’s memory — reload or close the tab and it is gone.',
    );
  }

  async function handleDiscover(): Promise<void> {
    setError(null);
    setNotice(null);
    setDiscovery(null);
    setResult(null);
    setBusy('Fetching discovery document…');
    try {
      const res = await fetchDiscovery(issuer, mode);
      setDiscovery(res);
      if (!res.ready) {
        setError(
          'Discovery did not advertise both required endpoints. Sign-in is not available for this configuration.',
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Discovery failed.');
    } finally {
      setBusy(null);
    }
  }

  async function handleSignIn(): Promise<void> {
    if (!discovery?.ready) return;
    setError(null);
    setBusy('Preparing PKCE and redirecting to the provider…');
    try {
      const codeVerifier = randomBase64Url(48);
      const codeChallenge = await sha256Base64Url(codeVerifier);
      const state = randomBase64Url(32);
      const nonce = mode === 'oidc' ? randomBase64Url(32) : null;
      const scopeParts = scopes
        .trim()
        .split(/\s+/)
        .filter((s) => s.length > 0);
      const effectiveScopes =
        mode === 'oidc' ? Array.from(new Set(['openid', ...scopeParts])).join(' ') : scopeParts.join(' ');
      const txn: StoredTransaction = {
        mode,
        issuer: issuer.trim(),
        clientId: clientId.trim(),
        redirectUri: redirectUri.trim(),
        scopes: effectiveScopes,
        codeVerifier,
        state,
        nonce,
        discovery: discovery.doc,
        createdAt: Date.now(),
      };
      saveTransaction(txn);
      const url = buildAuthorizeUrl(discovery.doc, {
        clientId: txn.clientId,
        redirectUri: txn.redirectUri,
        scopes: effectiveScopes,
        state,
        codeChallenge,
        nonce,
      });
      window.location.assign(url);
    } catch (e) {
      setBusy(null);
      setError(e instanceof Error ? e.message : 'Could not prepare the sign-in redirect.');
    }
  }

  function handleSignOut(): void {
    if (!result?.endSessionEndpoint) return;
    const logoutState = randomBase64Url(24);
    saveLogoutState(logoutState);
    const url = new URL(result.endSessionEndpoint);
    if (typeof result.tokens.id_token === 'string') {
      url.searchParams.set('id_token_hint', result.tokens.id_token);
    }
    url.searchParams.set(
      'post_logout_redirect_uri',
      redirectUri.trim() || `${window.location.origin}${window.location.pathname}`,
    );
    url.searchParams.set('state', logoutState);
    setResult(null);
    window.location.assign(url.toString());
  }

  function handleClearLocal(): void {
    clearTransaction();
    loadAndClearLogoutState();
    setResult(null);
    setError(null);
    setNotice(null);
    setCopied(null);
  }

  function handleModeChange(next: LoginMode): void {
    setMode(next);
    setScopes(next === 'oidc' ? 'openid profile email' : 'read:profile');
    setDiscovery(null);
    setResult(null);
    setError(null);
    setNotice(null);
  }

  async function handleCopy(kind: string, value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopied(null);
    }
  }

  const idTokenPayload = result?.validation?.payload ?? null;

  return (
    <div className={styles.tool}>
      <div className={styles.warning} role="note">
        <strong>Demonstration tool.</strong> You authenticate only at the provider you configure — never type a password
        or a client secret into this page. Tokens are kept in this tab’s memory only (never stored or sent anywhere
        except the endpoints you configure) and vanish on reload. Use only with an OP and public SPA client you control
        or trust, and never share screenshots containing tokens.
      </div>

      {capability === 'unavailable' ? (
        <div className={styles.error} role="alert">
          Web Crypto (<code>crypto.subtle</code>) is unavailable in this context. PKCE and ID-token verification require
          a secure context (HTTPS, or http://localhost). Open this page over HTTPS to use the tool.
        </div>
      ) : null}

      <section className={styles.card} aria-labelledby="bl-config">
        <h2 id="bl-config">1 · Configure the provider and client</h2>
        <p className={styles.muted}>
          Point the tool at an authorization server that supports browser public clients, and register a client at that
          server with the redirect URI below. The provider must allow this origin to call discovery, token, JWKS, and
          UserInfo endpoints (CORS) — configuration meant for single-page applications does this.
        </p>

        <div className={styles.modeRow} role="radiogroup" aria-label="Protocol mode">
          <label className={styles.modeOption}>
            <input type="radio" name="bl-mode" checked={mode === 'oidc'} onChange={() => handleModeChange('oidc')} />
            OpenID Connect (login + ID token)
          </label>
          <label className={styles.modeOption}>
            <input type="radio" name="bl-mode" checked={mode === 'oauth'} onChange={() => handleModeChange('oauth')} />
            OAuth 2.0 only (access token, no login identity)
          </label>
        </div>

        <div className={styles.field}>
          <label htmlFor="bl-issuer">Issuer identifier</label>
          <input
            id="bl-issuer"
            type="url"
            list="bl-issuer-examples"
            placeholder="https://login.example.com"
            value={issuer}
            onChange={(e) => setIssuer(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <datalist id="bl-issuer-examples">
            <option value="https://accounts.google.com" label="Google (needs your own Google client)" />
            <option
              value="https://login.microsoftonline.com/common/v2.0"
              label="Microsoft common (needs your own app registration)"
            />
            <option value="https://demo.duendesoftware.com" label="Duende demo OP (inspect its registered clients)" />
          </datalist>
          <p className={styles.hint}>Exact issuer string from discovery — no deviations, no trailing-path guessing.</p>
        </div>

        <div className={styles.field}>
          <label htmlFor="bl-client">Client ID (public SPA client)</label>
          <input
            id="bl-client"
            type="text"
            placeholder="The client_id registered at the provider for browser apps"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="bl-redirect">Redirect URI (register this exact value at the provider)</label>
          <input
            id="bl-redirect"
            type="url"
            value={redirectUri}
            onChange={(e) => setRedirectUri(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="bl-scopes">Scopes</label>
          <input
            id="bl-scopes"
            type="text"
            value={scopes}
            onChange={(e) => setScopes(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <p className={styles.hint}>
            {mode === 'oidc'
              ? 'OIDC needs openid; profile/email add standard claims at UserInfo. The provider grants a subset — the token response shows what was actually granted.'
              : 'Scope vocabulary is defined by this authorization server and API. Request the least access that demonstrates the flow.'}
          </p>
        </div>

        <div className={styles.actions}>
          <button
            type="button"
            className={styles.button}
            onClick={() => void handleDiscover()}
            disabled={capability !== 'ready' || busy !== null || issuer.trim().length === 0}
          >
            Fetch discovery
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.primaryButton}`}
            onClick={() => void handleSignIn()}
            disabled={capability !== 'ready' || busy !== null || !discovery?.ready || clientId.trim().length === 0}
          >
            Sign in — redirect to provider
          </button>
        </div>
        {busy ? (
          <p className={styles.busy} role="status">
            {busy}
          </p>
        ) : null}
      </section>

      {discovery ? (
        <section className={styles.card} aria-labelledby="bl-discovery">
          <h2 id="bl-discovery">Discovery results</h2>
          <ChecksList checks={discovery.checks} />
          {discovery.doc.authorization_endpoint ? (
            <p className={styles.muted}>
              Authorization endpoint: <code>{discovery.doc.authorization_endpoint}</code>
            </p>
          ) : null}
          {discovery.doc.token_endpoint ? (
            <p className={styles.muted}>
              Token endpoint: <code>{discovery.doc.token_endpoint}</code>
            </p>
          ) : null}
        </section>
      ) : null}

      {error ? (
        <div className={styles.error} role="alert">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className={styles.notice} role="status">
          {notice}
        </div>
      ) : null}

      {result ? (
        <>
          <section className={styles.card} aria-labelledby="bl-tokens">
            <h2 id="bl-tokens">2 · Tokens (memory only)</h2>
            <p className={styles.muted}>
              Presented to APIs as <code>Authorization: Bearer …</code>{' '}
              {result.expiresAt
                ? `Access token expires at ${result.expiresAt.toLocaleTimeString()} (${result.expiresAt.toISOString()}).`
                : 'The provider did not return expires_in.'}{' '}
              {result.tokens.scope ? (
                <>
                  Granted scope: <code>{result.tokens.scope}</code>.
                </>
              ) : null}
            </p>
            <TokenBox
              label="Access token — anyone holding it can call APIs within its scope until expiry. Treat as a secret."
              value={result.tokens.access_token}
              copied={copied === 'access'}
              onCopy={() => void handleCopy('access', result.tokens.access_token)}
            />
            {typeof result.tokens.refresh_token === 'string' ? (
              <TokenBox
                label="Refresh token — durable credential. This demonstration cannot protect it beyond this tab; never share it."
                value={result.tokens.refresh_token}
                copied={copied === 'refresh'}
                onCopy={() => void handleCopy('refresh', result.tokens.refresh_token as string)}
              />
            ) : null}
            <div className={styles.actions}>
              {result.endSessionEndpoint ? (
                <button type="button" className={styles.button} onClick={handleSignOut}>
                  Sign out (RP-initiated logout)
                </button>
              ) : null}
              <button type="button" className={styles.button} onClick={handleClearLocal}>
                Clear local demo state
              </button>
            </div>
            <p className={styles.hint}>
              Clearing local state erases the displayed tokens from this page. It does not revoke them at the provider —
              use sign-out above, or let them expire.
            </p>
          </section>

          {result.mode === 'oidc' && typeof result.tokens.id_token === 'string' ? (
            <section className={styles.card} aria-labelledby="bl-idtoken">
              <h2 id="bl-idtoken">3 · ID token validation</h2>
              {result.validation ? (
                <>
                  <p className={result.validation.valid ? styles.passText : styles.failText}>
                    {result.validation.valid
                      ? 'Validation passed: signature and all claims checks succeeded.'
                      : 'Validation FAILED at least one check — do not trust this ID token. See the checks below.'}
                  </p>
                  <ChecksList checks={result.validation.checks} />
                  <h3>Decoded claims (trusted only if validation passed)</h3>
                  <ClaimsTable claims={result.validation.payload} />
                </>
              ) : (
                <p className={styles.error} role="alert">
                  ID-token validation could not be completed: {result.validationError ?? 'unknown error'}
                </p>
              )}
              <h3>Raw ID token</h3>
              <TokenBox
                label="ID token — an authentication statement for this client only; never present it to APIs."
                value={result.tokens.id_token}
                copied={copied === 'id'}
                onCopy={() => void handleCopy('id', result.tokens.id_token as string)}
              />
            </section>
          ) : null}

          {idTokenPayload ? (
            <section className={styles.card} aria-labelledby="bl-userinfo">
              <h2 id="bl-userinfo">4 · UserInfo</h2>
              {result.userinfo ? (
                <>
                  <p className={styles.muted}>
                    UserInfo <code>sub</code>: <code>{formatClaimValue(result.userinfo.sub)}</code>
                    {typeof result.userinfo.sub === 'string' && result.userinfo.sub !== idTokenPayload.sub ? (
                      <span className={styles.failInline}>
                        {' '}
                        MISMATCH with ID token sub <code>{formatClaimValue(idTokenPayload.sub)}</code> — the responses
                        do not describe the same sign-in; reject UserInfo.
                      </span>
                    ) : (
                      ' — matches the ID token sub.'
                    )}
                  </p>
                  <ClaimsTable claims={result.userinfo} />
                </>
              ) : (
                <p className={styles.error} role="alert">
                  UserInfo could not be fetched: {result.userinfoError ?? 'no userinfo_endpoint advertised'}
                </p>
              )}
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
