import { useEffect, useMemo, useState } from 'react';

import styles from './KeyGenerator.module.css';

type AlgorithmId =
  | 'rsa-pss-2048'
  | 'rsa-pss-3072'
  | 'rsa-pss-4096'
  | 'rsa-pkcs1-2048'
  | 'ecdsa-p256'
  | 'ecdsa-p384'
  | 'ecdsa-p521'
  | 'ed25519'
  | 'ecdh-p256'
  | 'ecdh-p384'
  | 'ecdh-p521'
  | 'x25519'
  | 'rsa-oaep-2048'
  | 'rsa-oaep-3072'
  | 'rsa-oaep-4096'
  | 'aes-gcm-128'
  | 'aes-gcm-192'
  | 'aes-gcm-256'
  | 'hmac-sha-256'
  | 'hmac-sha-384'
  | 'hmac-sha-512';

type OutputKind = 'pair' | 'secret';
type Capability = 'checking' | 'ready' | 'unavailable';

interface AlgorithmOption {
  id: AlgorithmId;
  group: string;
  label: string;
  kind: OutputKind;
  note: string;
  featureDetected?: boolean;
}

interface GeneratedOutput {
  id: string;
  label: string;
  value: string;
  filename: string;
  secret: boolean;
}

const ALGORITHM_OPTIONS: AlgorithmOption[] = [
  {
    id: 'rsa-pss-2048',
    group: 'Signature key pairs',
    label: 'RSA-PSS · 2048-bit',
    kind: 'pair',
    note: 'RSA-PSS with SHA-256. Public exponent 65537.',
  },
  {
    id: 'rsa-pss-3072',
    group: 'Signature key pairs',
    label: 'RSA-PSS · 3072-bit',
    kind: 'pair',
    note: 'RSA-PSS with SHA-256 and approximately 128-bit classical security strength.',
  },
  {
    id: 'rsa-pss-4096',
    group: 'Signature key pairs',
    label: 'RSA-PSS · 4096-bit',
    kind: 'pair',
    note: 'RSA-PSS with SHA-256. Generation can take noticeably longer than smaller RSA keys.',
  },
  {
    id: 'rsa-pkcs1-2048',
    group: 'Signature key pairs',
    label: 'RSASSA-PKCS1-v1_5 · 2048-bit',
    kind: 'pair',
    note: 'Deterministic PKCS #1 v1.5 signature encoding with SHA-256; included for interoperability examples.',
  },
  {
    id: 'ecdsa-p256',
    group: 'Signature key pairs',
    label: 'ECDSA · P-256',
    kind: 'pair',
    note: 'NIST P-256 signing key pair for protocols that profile ECDSA.',
  },
  {
    id: 'ecdsa-p384',
    group: 'Signature key pairs',
    label: 'ECDSA · P-384',
    kind: 'pair',
    note: 'NIST P-384 signing key pair for protocols that profile ECDSA at a higher strength target.',
  },
  {
    id: 'ecdsa-p521',
    group: 'Signature key pairs',
    label: 'ECDSA · P-521',
    kind: 'pair',
    note: 'NIST P-521 signing key pair. Check protocol and counterparty support before selecting it.',
  },
  {
    id: 'ed25519',
    group: 'Signature key pairs',
    label: 'Ed25519',
    kind: 'pair',
    note: 'EdDSA signing key pair. Web Crypto support varies by browser; this page feature-detects it at generation time.',
    featureDetected: true,
  },
  {
    id: 'ecdh-p256',
    group: 'Key-agreement key pairs',
    label: 'ECDH · P-256',
    kind: 'pair',
    note: 'NIST P-256 key-agreement key pair. Agreement alone does not authenticate the peer.',
  },
  {
    id: 'ecdh-p384',
    group: 'Key-agreement key pairs',
    label: 'ECDH · P-384',
    kind: 'pair',
    note: 'NIST P-384 key-agreement key pair. Agreement alone does not authenticate the peer.',
  },
  {
    id: 'ecdh-p521',
    group: 'Key-agreement key pairs',
    label: 'ECDH · P-521',
    kind: 'pair',
    note: 'NIST P-521 key-agreement key pair. Agreement alone does not authenticate the peer.',
  },
  {
    id: 'x25519',
    group: 'Key-agreement key pairs',
    label: 'X25519',
    kind: 'pair',
    note: 'Curve25519 key-agreement key pair. Web Crypto support varies by browser; this page feature-detects it at generation time.',
    featureDetected: true,
  },
  {
    id: 'rsa-oaep-2048',
    group: 'Public-key encryption key pairs',
    label: 'RSA-OAEP · 2048-bit',
    kind: 'pair',
    note: 'RSA-OAEP with SHA-256 for protocol-defined protection of small key material.',
  },
  {
    id: 'rsa-oaep-3072',
    group: 'Public-key encryption key pairs',
    label: 'RSA-OAEP · 3072-bit',
    kind: 'pair',
    note: 'RSA-OAEP with SHA-256 for protocol-defined protection of small key material.',
  },
  {
    id: 'rsa-oaep-4096',
    group: 'Public-key encryption key pairs',
    label: 'RSA-OAEP · 4096-bit',
    kind: 'pair',
    note: 'RSA-OAEP with SHA-256. Generation can take noticeably longer than smaller RSA keys.',
  },
  {
    id: 'aes-gcm-128',
    group: 'Symmetric keys',
    label: 'AES-GCM · 128-bit',
    kind: 'secret',
    note: 'Symmetric AES-GCM key, exported as raw base64 for this demonstration.',
  },
  {
    id: 'aes-gcm-192',
    group: 'Symmetric keys',
    label: 'AES-GCM · 192-bit',
    kind: 'secret',
    note: 'Symmetric AES-GCM key, exported as raw base64 for this demonstration.',
  },
  {
    id: 'aes-gcm-256',
    group: 'Symmetric keys',
    label: 'AES-GCM · 256-bit',
    kind: 'secret',
    note: 'Symmetric AES-GCM key, exported as raw base64 for this demonstration.',
  },
  {
    id: 'hmac-sha-256',
    group: 'Symmetric keys',
    label: 'HMAC · SHA-256',
    kind: 'secret',
    note: 'Shared HMAC key using the browser default key length for SHA-256.',
  },
  {
    id: 'hmac-sha-384',
    group: 'Symmetric keys',
    label: 'HMAC · SHA-384',
    kind: 'secret',
    note: 'Shared HMAC key using the browser default key length for SHA-384.',
  },
  {
    id: 'hmac-sha-512',
    group: 'Symmetric keys',
    label: 'HMAC · SHA-512',
    kind: 'secret',
    note: 'Shared HMAC key using the browser default key length for SHA-512.',
  },
];

const UNSUPPORTED_OPTIONS = [
  'Ed448 · requires an audited JS/WASM implementation',
  'X448 · requires an audited JS/WASM implementation',
  'ML-KEM · requires an audited JS/WASM implementation',
  'ML-DSA · requires an audited JS/WASM implementation',
  'SLH-DSA · requires an audited JS/WASM implementation',
];

interface GenerateParams {
  algorithm: AlgorithmIdentifier;
  extractable: boolean;
  usages: KeyUsage[];
}

function rsaParams(name: string, modulusLength: number): AlgorithmIdentifier {
  return {
    name,
    modulusLength,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  } as RsaHashedKeyGenParams;
}

function getGenerateParams(option: AlgorithmOption, allowPrivateExport: boolean): GenerateParams {
  const extractable = option.kind === 'pair' ? allowPrivateExport : true;

  switch (option.id) {
    case 'rsa-pss-2048':
      return { algorithm: rsaParams('RSA-PSS', 2048), extractable, usages: ['sign', 'verify'] };
    case 'rsa-pss-3072':
      return { algorithm: rsaParams('RSA-PSS', 3072), extractable, usages: ['sign', 'verify'] };
    case 'rsa-pss-4096':
      return { algorithm: rsaParams('RSA-PSS', 4096), extractable, usages: ['sign', 'verify'] };
    case 'rsa-pkcs1-2048':
      return {
        algorithm: rsaParams('RSASSA-PKCS1-v1_5', 2048),
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'ecdsa-p256':
      return {
        algorithm: { name: 'ECDSA', namedCurve: 'P-256' } as EcKeyGenParams,
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'ecdsa-p384':
      return {
        algorithm: { name: 'ECDSA', namedCurve: 'P-384' } as EcKeyGenParams,
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'ecdsa-p521':
      return {
        algorithm: { name: 'ECDSA', namedCurve: 'P-521' } as EcKeyGenParams,
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'ed25519':
      return {
        algorithm: { name: 'Ed25519' } as unknown as AlgorithmIdentifier,
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'ecdh-p256':
      return {
        algorithm: { name: 'ECDH', namedCurve: 'P-256' } as EcKeyGenParams,
        extractable,
        usages: ['deriveKey', 'deriveBits'],
      };
    case 'ecdh-p384':
      return {
        algorithm: { name: 'ECDH', namedCurve: 'P-384' } as EcKeyGenParams,
        extractable,
        usages: ['deriveKey', 'deriveBits'],
      };
    case 'ecdh-p521':
      return {
        algorithm: { name: 'ECDH', namedCurve: 'P-521' } as EcKeyGenParams,
        extractable,
        usages: ['deriveKey', 'deriveBits'],
      };
    case 'x25519':
      return {
        algorithm: { name: 'X25519' } as unknown as AlgorithmIdentifier,
        extractable,
        usages: ['deriveKey', 'deriveBits'],
      };
    case 'rsa-oaep-2048':
      return {
        algorithm: rsaParams('RSA-OAEP', 2048),
        extractable,
        usages: ['encrypt', 'decrypt'],
      };
    case 'rsa-oaep-3072':
      return {
        algorithm: rsaParams('RSA-OAEP', 3072),
        extractable,
        usages: ['encrypt', 'decrypt'],
      };
    case 'rsa-oaep-4096':
      return {
        algorithm: rsaParams('RSA-OAEP', 4096),
        extractable,
        usages: ['encrypt', 'decrypt'],
      };
    case 'aes-gcm-128':
      return {
        algorithm: { name: 'AES-GCM', length: 128 } as AesKeyGenParams,
        extractable,
        usages: ['encrypt', 'decrypt'],
      };
    case 'aes-gcm-192':
      return {
        algorithm: { name: 'AES-GCM', length: 192 } as AesKeyGenParams,
        extractable,
        usages: ['encrypt', 'decrypt'],
      };
    case 'aes-gcm-256':
      return {
        algorithm: { name: 'AES-GCM', length: 256 } as AesKeyGenParams,
        extractable,
        usages: ['encrypt', 'decrypt'],
      };
    case 'hmac-sha-256':
      return {
        algorithm: { name: 'HMAC', hash: 'SHA-256' } as HmacKeyGenParams,
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'hmac-sha-384':
      return {
        algorithm: { name: 'HMAC', hash: 'SHA-384' } as HmacKeyGenParams,
        extractable,
        usages: ['sign', 'verify'],
      };
    case 'hmac-sha-512':
      return {
        algorithm: { name: 'HMAC', hash: 'SHA-512' } as HmacKeyGenParams,
        extractable,
        usages: ['sign', 'verify'],
      };
  }
}

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;

  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }

  return btoa(binary);
}

function toPem(buffer: ArrayBuffer, label: string): string {
  const lines = bufferToBase64(buffer).match(/.{1,64}/g) ?? [];
  return [`-----BEGIN ${label}-----`, ...lines, `-----END ${label}-----`, ''].join('\n');
}

function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function formatError(error: unknown, option: AlgorithmOption): string {
  if (error instanceof DOMException && error.name === 'NotSupportedError') {
    return `${option.label} is not exposed by this browser through Web Crypto. Try a browser with support for this algorithm, or use a maintained native/WASM implementation outside this demo.`;
  }

  if (error instanceof DOMException && error.name === 'InvalidAccessError') {
    return `${option.label} could not be generated with the selected parameters in this browser.`;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Key generation failed in this browser.';
}

export default function KeyGenerator() {
  const [capability, setCapability] = useState<Capability>('checking');
  const [algorithmId, setAlgorithmId] = useState<AlgorithmId>('ecdsa-p256');
  const [allowPrivateExport, setAllowPrivateExport] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outputs, setOutputs] = useState<GeneratedOutput[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setCapability(window.isSecureContext && window.crypto?.subtle ? 'ready' : 'unavailable');
  }, []);

  const selected = useMemo(
    () => ALGORITHM_OPTIONS.find((option) => option.id === algorithmId) ?? ALGORITHM_OPTIONS[0],
    [algorithmId],
  );

  const groupedOptions = useMemo(() => {
    const groups = new Map<string, AlgorithmOption[]>();
    for (const option of ALGORITHM_OPTIONS) {
      const group = groups.get(option.group) ?? [];
      group.push(option);
      groups.set(option.group, group);
    }
    return Array.from(groups.entries());
  }, []);

  function handleAlgorithmChange(nextId: AlgorithmId) {
    setAlgorithmId(nextId);
    setOutputs([]);
    setStatus(null);
    setError(null);
    setCopiedId(null);
  }

  async function handleGenerate() {
    if (capability !== 'ready' || busy) {
      return;
    }

    setBusy(true);
    setOutputs([]);
    setStatus(null);
    setError(null);
    setCopiedId(null);

    try {
      const subtle = window.crypto.subtle;
      const params = getGenerateParams(selected, allowPrivateExport);
      const result = await subtle.generateKey(params.algorithm, params.extractable, params.usages);
      const generated: GeneratedOutput[] = [];

      if ('publicKey' in result && 'privateKey' in result) {
        const publicBuffer = await subtle.exportKey('spki', result.publicKey);
        generated.push({
          id: 'public',
          label: 'Public key · SPKI PEM',
          value: toPem(publicBuffer, 'PUBLIC KEY'),
          filename: `${selected.id}-public-key.pem`,
          secret: false,
        });

        if (allowPrivateExport) {
          const privateBuffer = await subtle.exportKey('pkcs8', result.privateKey);
          generated.push({
            id: 'private',
            label: 'Private key · PKCS#8 PEM',
            value: toPem(privateBuffer, 'PRIVATE KEY'),
            filename: `${selected.id}-private-key.pem`,
            secret: true,
          });
        }
      } else {
        const rawBuffer = await subtle.exportKey('raw', result);
        generated.push({
          id: 'secret',
          label: 'Secret key · raw base64',
          value: `${bufferToBase64(rawBuffer)}\n`,
          filename: `${selected.id}-secret-key.b64.txt`,
          secret: true,
        });
      }

      setOutputs(generated);
      setStatus(
        selected.kind === 'pair' && allowPrivateExport
          ? `Generated ${selected.label}. Treat the private key as secret.`
          : selected.kind === 'pair'
            ? `Generated ${selected.label}. The private key was generated as non-extractable, so only the public key is shown.`
            : `Generated ${selected.label}. Treat the secret key as secret.`,
      );
    } catch (caught) {
      setError(formatError(caught, selected));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopy(output: GeneratedOutput) {
    try {
      await navigator.clipboard.writeText(output.value);
      setCopiedId(output.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Clipboard access was unavailable. Select the text manually instead.');
    }
  }

  const generateDisabled = capability !== 'ready' || busy;

  return (
    <section className={styles.keyGenerator} aria-labelledby="browser-key-generator-title">
      <div className={styles.header}>
        <h3 id="browser-key-generator-title">Browser-local key generator</h3>
        <span className={styles.badge}>
          {capability === 'checking'
            ? 'Checking Web Crypto…'
            : capability === 'ready'
              ? 'Web Crypto available'
              : 'Web Crypto unavailable'}
        </span>
      </div>

      <p className={styles.intro}>
        Keys are generated with <code>crypto.subtle.generateKey()</code> in this browser tab. Nothing is sent to a
        server, stored in site storage, or retained after the generated output is cleared.
      </p>

      <div className={styles.warning} role="note">
        <strong>Demonstration only.</strong> Do not use exported private or secret keys from a documentation page for
        production identities, production data, or long-lived credentials. Use a reviewed key-management system or
        platform key store for real keys.
      </div>

      {capability === 'unavailable' && (
        <div className={styles.error} role="alert">
          Web Crypto requires a secure context such as HTTPS or localhost in supporting browsers. Open the deployed
          HTTPS site or run the local development server to use this form.
        </div>
      )}

      <div className={styles.controls}>
        <div className={styles.field}>
          <label htmlFor="key-generator-algorithm">Algorithm / key type</label>
          <select
            id="key-generator-algorithm"
            className={styles.select}
            value={algorithmId}
            disabled={busy}
            onChange={(event) => handleAlgorithmChange(event.target.value as AlgorithmId)}
          >
            {groupedOptions.map(([group, options]) => (
              <optgroup key={group} label={group}>
                {options.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                    {option.featureDetected ? ' · where supported' : ''}
                  </option>
                ))}
              </optgroup>
            ))}
            <optgroup label="Not native Web Crypto">
              {UNSUPPORTED_OPTIONS.map((label) => (
                <option key={label} value={label} disabled>
                  {label}
                </option>
              ))}
            </optgroup>
          </select>
          <p className={styles.note}>{selected.note}</p>
        </div>

        <fieldset className={styles.fieldset} disabled={busy || selected.kind === 'secret'}>
          <legend>Private-key export</legend>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={allowPrivateExport}
              disabled={selected.kind === 'secret'}
              onChange={(event) => setAllowPrivateExport(event.target.checked)}
            />
            <span>Allow private-key export for testing</span>
          </label>
          <p className={styles.note}>
            {selected.kind === 'secret'
              ? 'Symmetric keys are exported as raw base64 in this demo. Treat them as secrets.'
              : 'Leave this off to generate a non-extractable private key and show only the public key.'}
          </p>
        </fieldset>
      </div>

      <div className={styles.actions}>
        <button type="button" className="button button--primary" disabled={generateDisabled} onClick={handleGenerate}>
          {busy ? 'Generating…' : 'Generate key'}
        </button>
        <button
          type="button"
          className="button button--secondary"
          disabled={busy || outputs.length === 0}
          onClick={() => {
            setOutputs([]);
            setStatus(null);
            setError(null);
            setCopiedId(null);
          }}
        >
          Clear output
        </button>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {status && (
        <div className={styles.status} role="status">
          {status}
        </div>
      )}

      {outputs.length > 0 && (
        <div className={styles.outputs}>
          {outputs.map((output) => (
            <div key={output.id} className={styles.outputBlock}>
              <div className={styles.outputHeader}>
                <label htmlFor={`key-generator-${output.id}`}>{output.label}</label>
                <div className={styles.outputActions}>
                  <button
                    type="button"
                    className="button button--sm button--secondary"
                    onClick={() => handleCopy(output)}
                  >
                    {copiedId === output.id ? 'Copied' : 'Copy'}
                  </button>
                  <button
                    type="button"
                    className="button button--sm button--secondary"
                    onClick={() => downloadText(output.filename, output.value)}
                  >
                    Download
                  </button>
                </div>
              </div>
              <textarea
                id={`key-generator-${output.id}`}
                className={`${styles.textarea} ${output.secret ? styles.secretTextarea : ''}`}
                value={output.value}
                readOnly
                rows={8}
                spellCheck={false}
              />
              {output.secret && <p className={styles.secretNote}>Secret output — handle as private key material.</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
