export type VonageChannel = 'sms' | 'whatsapp' | 'silent_auth';
export type AuthScope = 'mcp' | 'read' | 'write' | 'admin';

export interface AuthPrincipalView {
  kind: 'session' | 'api_key' | 'oauth_access';
  id: string;
  name: string;
  phoneMasked: string;
  brandId: string;
  scopes: AuthScope[];
  hasFreshStepUp: boolean;
}

export interface AuthMeResponse {
  authenticated: boolean;
  enforced: boolean;
  vonageConfigured: boolean;
  channels: VonageChannel[];
  allowlistEnabled: boolean;
  oauth2Enabled: boolean;
  principal: AuthPrincipalView | null;
}

export interface AuthKeyRecord {
  id: string;
  name: string;
  maskedKey: string;
  brandId: string;
  scopes: AuthScope[];
  tokenType: 'api_key' | 'oauth_access';
  clientName?: string;
  verifiedPhoneMasked: string;
  status: 'Active' | 'Revoked' | 'Expired';
  createdAt: string;
  expiresAt?: string;
  revokedAt?: string | null;
  lastUsedAt?: string | null;
}

export interface VerifyStartResponse {
  requestId: string;
  channel: VonageChannel;
  phoneMasked: string;
  mode: 'vonage-basic' | 'vonage-jwt' | 'dev-mock';
  devCodeHint?: string;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } | string; message?: string };
  if (typeof body.error === 'object' && body.error?.message) return body.error.message;
  if (typeof body.error === 'string' && body.error) return body.error;
  if (typeof body.message === 'string' && body.message) return body.message;
  return `${fallback} (HTTP ${res.status})`;
}

export async function fetchAuthMe(): Promise<AuthMeResponse> {
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    });
    if (!res.ok) {
      return {
        authenticated: false,
        enforced: false,
        vonageConfigured: false,
        channels: ['sms', 'whatsapp'],
        allowlistEnabled: false,
        oauth2Enabled: true,
        principal: null,
      };
    }
    return (await res.json()) as AuthMeResponse;
  } catch {
    return {
      authenticated: false,
      enforced: false,
      vonageConfigured: false,
      channels: ['sms', 'whatsapp'],
      allowlistEnabled: false,
      oauth2Enabled: true,
      principal: null,
    };
  }
}

export async function startVonageVerification(
  phone: string,
  channel: VonageChannel = 'sms'
): Promise<VerifyStartResponse> {
  const res = await fetch('/api/auth/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ phone, channel }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to send Vonage code'));
  return (await res.json()) as VerifyStartResponse;
}

export async function verifyVonageCode(
  requestId: string,
  code: string
): Promise<{ ok: boolean; phoneMasked: string; hasFreshStepUp: boolean }> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ requestId, code }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Verification failed'));
  return (await res.json()) as { ok: boolean; phoneMasked: string; hasFreshStepUp: boolean };
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
}

export async function fetchAuthKeys(): Promise<AuthKeyRecord[]> {
  const res = await fetch('/api/auth/keys', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { keys?: AuthKeyRecord[] };
  return Array.isArray(data.keys) ? data.keys : [];
}

export async function createAuthKey(input: {
  name: string;
  brandId: string;
  scopes: AuthScope[];
  expiresInDays: number;
  verifyRequestId?: string;
  verifyCode?: string;
}): Promise<{ key: string; record: AuthKeyRecord }> {
  const res = await fetch('/api/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } };
    const err = new Error(body.error?.message || `Failed to create API key (${res.status})`) as Error & {
      code?: string;
    };
    err.code = body.error?.code;
    throw err;
  }
  return (await res.json()) as { key: string; record: AuthKeyRecord };
}

export async function revokeAuthKey(keyId: string): Promise<AuthKeyRecord | null> {
  const res = await fetch(`/api/auth/keys/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { record?: AuthKeyRecord };
  return data.record ?? null;
}
