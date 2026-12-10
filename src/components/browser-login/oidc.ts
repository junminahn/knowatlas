/**
 * Browser-only OAuth 2.0 / OpenID Connect helpers for the login demo tool.
 *
 * Everything here runs in the page: PKCE generation, discovery fetches,
 * the token exchange, ID-token signature verification against the OP's
 * JWKS, and UserInfo. Transaction state (verifier/state/nonce) is kept in
 * sessionStorage only for the redirect round-trip; tokens themselves are
 * never persisted by this module.
 */

export type LoginMode = 'oidc' | 'oauth';

export interface DiscoveryCheck {
  id: string;
  label: string;
  ok: boolean;
  detail?: string;
}

export interface DiscoveryDoc {
  issuer?: string;
  authorization_endpoint?: string;
  token_endpoint?: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
  end_session_endpoint?: string;
  response_types_supported?: string[];
  grant_types_supported?: string[];
  code_challenge_methods_supported?: string[];
  [key: string]: unknown;
}

export interface TokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
  scope?: string;
  refresh_token?: string;
  id_token?: string;
  [key: string]: unknown;
}

export interface StoredTransaction {
  mode: LoginMode;
  issuer: string;
  clientId: string;
  redirectUri: string;
  scopes: string;
  codeVerifier: string;
  state: string;
  nonce: string | null;
  discovery: DiscoveryDoc;
  createdAt: number;
}

export interface ValidationCheck extends DiscoveryCheck {}

export interface IdTokenValidation {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signatureOk: boolean;
  checks: ValidationCheck[];
  valid: boolean;
}

export const TRANSACTION_KEY = 'knowatlas-browser-login:v1';
const LOGOUT_STATE_KEY = 'knowatlas-browser-login:logout-state';

function trimTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlDecodeToBytes(value: string): Uint8Array<ArrayBuffer> {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function randomBase64Url(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  window.crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function sha256Base64Url(ascii: string): Promise<string> {
  const data = new TextEncoder().encode(ascii);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export function saveTransaction(txn: StoredTransaction): void {
  try {
    window.sessionStorage.setItem(TRANSACTION_KEY, JSON.stringify(txn));
  } catch {
    // sessionStorage unavailable (private mode quirks) — the caller surfaces
    // the redirect failure; there is no fallback storage by design.
  }
}

export function loadTransaction(): StoredTransaction | null {
  try {
    const raw = window.sessionStorage.getItem(TRANSACTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTransaction;
    // Transactions are one-time and short-lived; drop anything stale.
    if (Date.now() - parsed.createdAt > 10 * 60 * 1000) {
      clearTransaction();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearTransaction(): void {
  try {
    window.sessionStorage.removeItem(TRANSACTION_KEY);
  } catch {
    // ignore
  }
}

export function saveLogoutState(state: string): void {
  try {
    window.sessionStorage.setItem(LOGOUT_STATE_KEY, state);
  } catch {
    // ignore
  }
}

export function loadAndClearLogoutState(): string | null {
  try {
    const value = window.sessionStorage.getItem(LOGOUT_STATE_KEY);
    window.sessionStorage.removeItem(LOGOUT_STATE_KEY);
    return value;
  } catch {
    return null;
  }
}

export interface DiscoveryResult {
  doc: DiscoveryDoc;
  checks: DiscoveryCheck[];
  ready: boolean;
}

export async function fetchDiscovery(issuerInput: string, mode: LoginMode): Promise<DiscoveryResult> {
  const issuer = trimTrailingSlash(issuerInput.trim());
  const wellKnown = mode === 'oidc' ? '/.well-known/openid-configuration' : '/.well-known/oauth-authorization-server';
  const url = `${issuer}${wellKnown}`;
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new Error(
      `Could not fetch ${url}. The issuer may be wrong, or the authorization server does not allow browser CORS requests to its discovery document.`,
    );
  }
  if (!response.ok) {
    throw new Error(`Discovery request failed with HTTP ${response.status} at ${url}.`);
  }
  const doc = (await response.json()) as DiscoveryDoc;
  const checks: DiscoveryCheck[] = [];

  const docIssuer = typeof doc.issuer === 'string' ? trimTrailingSlash(doc.issuer) : '';
  checks.push({
    id: 'issuer-match',
    label: 'Document issuer exactly matches the issuer you configured',
    ok: docIssuer === issuer && issuer.length > 0,
    detail: docIssuer ? `Document issuer: ${doc.issuer}` : 'No issuer in document',
  });

  checks.push({
    id: 'authorization-endpoint',
    label: 'authorization_endpoint present',
    ok: typeof doc.authorization_endpoint === 'string' && doc.authorization_endpoint.length > 0,
    detail: doc.authorization_endpoint,
  });
  checks.push({
    id: 'token-endpoint',
    label: 'token_endpoint present',
    ok: typeof doc.token_endpoint === 'string' && doc.token_endpoint.length > 0,
    detail: doc.token_endpoint,
  });

  const responseTypes = doc.response_types_supported;
  const grantTypes = doc.grant_types_supported;
  const codeSupported = Array.isArray(responseTypes)
    ? responseTypes.includes('code')
    : Array.isArray(grantTypes)
      ? grantTypes.includes('authorization_code')
      : false;
  checks.push({
    id: 'code-flow',
    label: 'Authorization code flow supported',
    ok: codeSupported,
    detail: Array.isArray(responseTypes)
      ? `response_types_supported: ${responseTypes.join(', ')}`
      : Array.isArray(grantTypes)
        ? `grant_types_supported: ${grantTypes.join(', ')}`
        : 'Not advertised in metadata',
  });

  const challengeMethods = doc.code_challenge_methods_supported;
  checks.push({
    id: 'pkce-s256',
    label: 'PKCE with S256 advertised',
    ok: Array.isArray(challengeMethods) && challengeMethods.includes('S256'),
    detail: Array.isArray(challengeMethods)
      ? `code_challenge_methods_supported: ${challengeMethods.join(', ')}`
      : 'Not advertised in metadata',
  });

  if (mode === 'oidc') {
    checks.push({
      id: 'jwks',
      label: 'jwks_uri present (ID-token signing keys)',
      ok: typeof doc.jwks_uri === 'string' && doc.jwks_uri.length > 0,
      detail: doc.jwks_uri,
    });
    checks.push({
      id: 'userinfo',
      label: 'userinfo_endpoint present',
      ok: typeof doc.userinfo_endpoint === 'string' && doc.userinfo_endpoint.length > 0,
      detail: doc.userinfo_endpoint,
    });
  }

  const ready =
    checks.find((c) => c.id === 'authorization-endpoint')?.ok === true &&
    checks.find((c) => c.id === 'token-endpoint')?.ok === true;

  return { doc, checks, ready };
}

export function buildAuthorizeUrl(
  doc: DiscoveryDoc,
  params: {
    clientId: string;
    redirectUri: string;
    scopes: string;
    state: string;
    codeChallenge: string;
    nonce: string | null;
  },
): string {
  const url = new URL(doc.authorization_endpoint as string);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  if (params.scopes.trim().length > 0) {
    url.searchParams.set('scope', params.scopes.trim());
  }
  url.searchParams.set('state', params.state);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  if (params.nonce) {
    url.searchParams.set('nonce', params.nonce);
  }
  return url.toString();
}

export async function exchangeCode(
  tokenEndpoint: string,
  params: { code: string; redirectUri: string; clientId: string; codeVerifier: string },
): Promise<TokenResponse> {
  const body = new URLSearchParams();
  body.set('grant_type', 'authorization_code');
  body.set('code', params.code);
  body.set('redirect_uri', params.redirectUri);
  body.set('client_id', params.clientId);
  body.set('code_verifier', params.codeVerifier);

  let response: Response;
  try {
    response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: body.toString(),
    });
  } catch {
    throw new Error(
      'The token request itself failed from the browser (network error or CORS). Many authorization servers only allow browser token calls for clients configured as public SPA clients with this origin allowed — a confidential/backend client will not work here.',
    );
  }

  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // fall through to HTTP-status error below
  }
  if (!response.ok || typeof json.access_token !== 'string') {
    const err = typeof json.error === 'string' ? json.error : `HTTP ${response.status}`;
    const desc = typeof json.error_description === 'string' ? `: ${json.error_description}` : '';
    throw new Error(`Token endpoint rejected the exchange (${err}${desc}).`);
  }
  return json as unknown as TokenResponse;
}

export function decodeJwt(token: string): { header: Record<string, unknown>; payload: Record<string, unknown> } {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Token is not a three-part JWT.');
  }
  const decodePart = (part: string): Record<string, unknown> => {
    const bytes = base64UrlDecodeToBytes(part);
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  };
  return { header: decodePart(parts[0]), payload: decodePart(parts[1]) };
}

type Jwk = Record<string, unknown> & { kty?: string; kid?: string; crv?: string };

async function fetchJwks(jwksUri: string): Promise<Jwk[]> {
  const response = await fetch(jwksUri, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`JWKS fetch failed with HTTP ${response.status}.`);
  }
  const doc = (await response.json()) as { keys?: Jwk[] };
  if (!Array.isArray(doc.keys)) {
    throw new Error('JWKS document contains no keys array.');
  }
  return doc.keys;
}

const HASH_BY_ALG: Record<string, string> = {
  RS256: 'SHA-256',
  RS384: 'SHA-384',
  RS512: 'SHA-512',
  PS256: 'SHA-256',
  PS384: 'SHA-384',
  PS512: 'SHA-512',
  ES256: 'SHA-256',
  ES384: 'SHA-384',
  ES512: 'SHA-512',
};

async function verifySignature(idToken: string, header: Record<string, unknown>, jwksUri: string): Promise<boolean> {
  const alg = typeof header.alg === 'string' ? header.alg : '';
  if (alg === 'none' || (!(alg in HASH_BY_ALG) && alg !== 'EdDSA')) {
    throw new Error(`Unsupported ID-token alg "${alg || '(missing)'}" — this tool never accepts "none".`);
  }
  const kid = typeof header.kid === 'string' ? header.kid : null;
  let keys = await fetchJwks(jwksUri);
  let jwk = keys.find((k) => k.kid === kid);
  if (!jwk && kid) {
    // One refetch tolerates key rotation between discovery and validation.
    keys = await fetchJwks(jwksUri);
    jwk = keys.find((k) => k.kid === kid);
  }
  if (!jwk && !kid && keys.length === 1) {
    jwk = keys[0];
  }
  if (!jwk) {
    throw new Error(`No JWKS key found for kid "${kid ?? '(none)'}" .`);
  }

  const parts = idToken.split('.');
  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlDecodeToBytes(parts[2]);

  let key: CryptoKey;
  let verifyParams: AlgorithmIdentifier | RsaPssParams | EcdsaParams;
  if (alg === 'EdDSA') {
    key = await window.crypto.subtle.importKey('jwk', jwk as JsonWebKey, 'Ed25519', false, ['verify']);
    verifyParams = 'Ed25519';
  } else if (jwk.kty === 'RSA') {
    const hash = HASH_BY_ALG[alg];
    if (alg.startsWith('PS')) {
      key = await window.crypto.subtle.importKey('jwk', jwk as JsonWebKey, { name: 'RSA-PSS', hash }, false, [
        'verify',
      ]);
      verifyParams = { name: 'RSA-PSS', saltLength: hash === 'SHA-256' ? 32 : hash === 'SHA-384' ? 48 : 64 };
    } else {
      key = await window.crypto.subtle.importKey('jwk', jwk as JsonWebKey, { name: 'RSASSA-PKCS1-v1_5', hash }, false, [
        'verify',
      ]);
      verifyParams = { name: 'RSASSA-PKCS1-v1_5' };
    }
  } else if (jwk.kty === 'EC') {
    const hash = HASH_BY_ALG[alg];
    key = await window.crypto.subtle.importKey(
      'jwk',
      jwk as JsonWebKey,
      { name: 'ECDSA', namedCurve: jwk.crv as string },
      false,
      ['verify'],
    );
    verifyParams = { name: 'ECDSA', hash };
  } else {
    throw new Error(`Unsupported JWK type "${jwk.kty ?? '(missing)'}" for alg ${alg}.`);
  }
  return window.crypto.subtle.verify(verifyParams, key, signature, signingInput);
}

export async function verifyAndValidateIdToken(
  idToken: string,
  jwksUri: string,
  expected: { issuer: string; clientId: string; nonce: string | null },
): Promise<IdTokenValidation> {
  const { header, payload } = decodeJwt(idToken);
  const checks: ValidationCheck[] = [];

  let signatureOk = false;
  let signatureDetail = '';
  try {
    signatureOk = await verifySignature(idToken, header, jwksUri);
    signatureDetail = signatureOk ? 'Signature valid against JWKS key' : 'Signature verification FAILED';
  } catch (e) {
    signatureDetail = e instanceof Error ? e.message : 'Signature verification could not be completed';
  }
  checks.push({
    id: 'signature',
    label: 'Signature verified with OP JWKS key',
    ok: signatureOk,
    detail: signatureDetail,
  });

  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  checks.push({
    id: 'iss',
    label: 'iss exactly matches configured issuer',
    ok: trimTrailingSlash(iss) === trimTrailingSlash(expected.issuer),
    detail: iss || '(missing iss)',
  });

  const audRaw = payload.aud;
  const audiences = Array.isArray(audRaw) ? audRaw.map(String) : typeof audRaw === 'string' ? [audRaw] : [];
  checks.push({
    id: 'aud',
    label: 'aud contains this client_id',
    ok: audiences.includes(expected.clientId),
    detail: audiences.join(', ') || '(missing aud)',
  });

  const azp = typeof payload.azp === 'string' ? payload.azp : null;
  if (azp !== null) {
    checks.push({
      id: 'azp',
      label: 'azp is this client_id',
      ok: azp === expected.clientId,
      detail: azp,
    });
  }

  const now = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : null;
  checks.push({
    id: 'exp',
    label: 'exp is in the future',
    ok: exp !== null && exp > now,
    detail: exp !== null ? `exp ${exp} (${new Date(exp * 1000).toISOString()})` : '(missing exp)',
  });

  const iat = typeof payload.iat === 'number' ? payload.iat : null;
  checks.push({
    id: 'iat',
    label: 'iat is recent (within 10 minutes, allowing clock skew)',
    ok: iat !== null && iat <= now + 300 && now - iat <= 600,
    detail: iat !== null ? `iat ${iat} (${new Date(iat * 1000).toISOString()})` : '(missing iat)',
  });

  if (expected.nonce) {
    checks.push({
      id: 'nonce',
      label: 'nonce matches the value sent in the request',
      ok: payload.nonce === expected.nonce,
      detail: typeof payload.nonce === 'string' ? 'present' : '(missing nonce)',
    });
  }

  return { header, payload, signatureOk, checks, valid: checks.every((c) => c.ok) };
}

export async function fetchUserInfo(userinfoEndpoint: string, accessToken: string): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetch(userinfoEndpoint, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    throw new Error('UserInfo request failed from the browser (network error or CORS).');
  }
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // handled below
  }
  if (!response.ok) {
    const desc = typeof json.error_description === 'string' ? `: ${json.error_description}` : '';
    throw new Error(`UserInfo returned HTTP ${response.status}${desc}.`);
  }
  return json;
}
