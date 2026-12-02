/**
 * Minimal zero-dependency Google Service Account OAuth2 token generator for Cloudflare Workers.
 * Uses native Web Crypto API (`RSASSA-PKCS1-v1_5` + SHA-256) with in-isolate token caching.
 */

export interface ServiceAccountCredentials {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/datastore',
  'https://www.googleapis.com/auth/firebase.messaging',
].join(' ');

let cachedToken: { accessToken: string; expiresAtMs: number; clientEmail: string } | null = null;

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToPkcs8Bytes(pem: string): ArrayBuffer {
  const stripped = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(stripped);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

const GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const FETCH_TIMEOUT_MS = 10_000;

export function parseServiceAccountJson(raw: string): ServiceAccountCredentials {
  const parsed = JSON.parse(raw) as Partial<ServiceAccountCredentials>;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON missing project_id, client_email, or private_key.');
  }
  const tokenUri = (parsed.token_uri || GOOGLE_TOKEN_URI).trim();
  if (tokenUri !== GOOGLE_TOKEN_URI) {
    throw new Error('Unsupported OAuth2 token_uri in service account credentials.');
  }
  return {
    project_id: parsed.project_id,
    client_email: parsed.client_email,
    private_key: parsed.private_key,
    token_uri: GOOGLE_TOKEN_URI,
  };
}

export async function getGoogleAccessToken(creds: ServiceAccountCredentials): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedToken &&
    cachedToken.clientEmail === creds.client_email &&
    cachedToken.expiresAtMs - 120_000 > nowMs
  ) {
    return cachedToken.accessToken;
  }

  const iat = Math.floor(nowMs / 1000);
  const exp = iat + 3600;
  const tokenUri = GOOGLE_TOKEN_URI;

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: creds.client_email,
      scope: GOOGLE_SCOPES,
      aud: tokenUri,
      iat,
      exp,
    }),
  );

  const signingInput = `${header}.${claimSet}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToPkcs8Bytes(creds.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const sigBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(signingInput),
  );
  const assertion = `${signingInput}.${base64UrlEncode(new Uint8Array(sigBuffer))}`;

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`Google OAuth2 token request failed (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    throw new Error('Google OAuth2 response missing access_token.');
  }

  cachedToken = {
    accessToken: data.access_token,
    expiresAtMs: nowMs + (data.expires_in ?? 3600) * 1000,
    clientEmail: creds.client_email,
  };
  return data.access_token;
}
