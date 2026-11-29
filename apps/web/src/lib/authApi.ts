export type VonageChannel = 'sms' | 'whatsapp' | 'silent_auth';
export type AuthScope = 'mcp' | 'read' | 'write' | 'admin';

export interface AuthUserView {
  id: string;
  displayName: string;
  initials: string;
  phoneMasked: string;
  needsName?: boolean;
}

export interface AuthMeResponse {
  authenticated: boolean;
  enforced: boolean;
  vonageConfigured: boolean;
  channels: VonageChannel[];
  oauth2Enabled: boolean;
  user: AuthUserView | null;
  personalMcpToken: string | null;
}

export interface TeamMemberRecord {
  id: string;
  displayName: string;
  initials: string;
  phoneMasked: string;
  role: 'admin' | 'member';
  disabled: boolean;
  createdAt: string;
  lastLoginAt?: string | null;
}

export interface AuthKeyRecord {
  id: string;
  name: string;
  maskedKey: string;
  brandId: string;
  scopes: AuthScope[];
  tokenType: 'personal' | 'api_key' | 'oauth_access';
  ownerName: string;
  clientName?: string;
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
  displayName?: string;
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
    if (!res.ok) throw new Error('auth_me_failed');
    return (await res.json()) as AuthMeResponse;
  } catch {
    return {
      authenticated: false,
      enforced: false,
      vonageConfigured: false,
      channels: ['sms', 'whatsapp'],
      oauth2Enabled: true,
      user: null,
      personalMcpToken: null,
    };
  }
}

export async function startPhoneVerification(
  phone: string,
  channel: VonageChannel = 'sms',
  displayName?: string
): Promise<VerifyStartResponse> {
  const res = await fetch('/api/auth/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ phone, channel, ...(displayName?.trim() ? { displayName: displayName.trim() } : {}) }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to send code'));
  return (await res.json()) as VerifyStartResponse;
}

export async function verifyPhoneCode(
  requestId: string,
  code: string,
  displayName?: string
): Promise<{ ok: boolean; user: AuthUserView; personalMcpToken: string }> {
  const res = await fetch('/api/auth/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ requestId, code, ...(displayName?.trim() ? { displayName: displayName.trim() } : {}) }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Verification failed'));
  return (await res.json()) as { ok: boolean; user: AuthUserView; personalMcpToken: string };
}

export async function logoutSession(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
}

export async function updateMyDisplayName(displayName: string): Promise<AuthUserView> {
  const res = await fetch('/api/auth/profile', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ displayName }),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to update name'));
  const data = (await res.json()) as { user: AuthUserView };
  return data.user;
}

export async function rotatePersonalToken(): Promise<{ personalMcpToken: string; record: AuthKeyRecord }> {
  const res = await fetch('/api/auth/personal-token/rotate', {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to rotate token'));
  return (await res.json()) as { personalMcpToken: string; record: AuthKeyRecord };
}

export async function fetchTeamMembers(): Promise<TeamMemberRecord[]> {
  const res = await fetch('/api/auth/team', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  if (!res.ok) return [];
  const data = (await res.json()) as { members?: TeamMemberRecord[] };
  return Array.isArray(data.members) ? data.members : [];
}

export async function addTeamMember(input: {
  displayName: string;
  phone: string;
  role?: 'admin' | 'member';
}): Promise<TeamMemberRecord> {
  const res = await fetch('/api/auth/team', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to add member'));
  const data = (await res.json()) as { member: TeamMemberRecord };
  return data.member;
}

export async function removeTeamMember(id: string): Promise<TeamMemberRecord | null> {
  const res = await fetch(`/api/auth/team/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { member?: TeamMemberRecord };
  return data.member ?? null;
}

export async function fetchAuthKeys(): Promise<AuthKeyRecord[]> {
  const res = await fetch('/api/auth/keys', { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  if (!res.ok) return [];
  const data = (await res.json()) as { keys?: AuthKeyRecord[] };
  return Array.isArray(data.keys) ? data.keys : [];
}

export async function createScopedKey(input: {
  name: string;
  brandId: string;
  scopes: AuthScope[];
  expiresInDays: number;
}): Promise<{ key: string; record: AuthKeyRecord }> {
  const res = await fetch('/api/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await parseErrorMessage(res, 'Failed to create key'));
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
