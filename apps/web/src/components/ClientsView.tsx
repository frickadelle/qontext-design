import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Copy,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { ApiKeyRow } from '../types';
import {
  addTeamMember,
  createScopedKey,
  fetchAuthKeys,
  fetchTeamMembers,
  removeTeamMember,
  revokeAuthKey,
  rotatePersonalToken,
  updateMyDisplayName,
  type AuthKeyRecord,
  type TeamMemberRecord,
} from '../lib/authApi';
import { useAuth } from '../lib/authContext';
import type { BrandSummary } from '../lib/brandApi';
import { QButton } from './QButton';
import { PageHeader, PageScroll, SectionCard } from './PageShell';

interface ClientsViewProps {
  apiKeys: ApiKeyRow[];
  workspaceId?: string;
  brands?: BrandSummary[];
}

type AccessTab = 'keys' | 'team' | 'oauth';

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ClientsView({ workspaceId = 'finn', brands = [] }: ClientsViewProps) {
  const { auth, personalMcpToken, refreshAuth } = useAuth();
  const [tab, setTab] = useState<AccessTab>('keys');
  const [keys, setKeys] = useState<AuthKeyRecord[]>([]);
  const [team, setTeam] = useState<TeamMemberRecord[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Profile name editor
  const [profileName, setProfileName] = useState(auth?.user?.displayName || '');
  const [profileSaved, setProfileSaved] = useState(false);

  // Scoped key creation
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyBrand, setNewKeyBrand] = useState(workspaceId || '*');
  const [mintedKey, setMintedKey] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);

  // Team member invite
  const [inviteName, setInviteName] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [inviteError, setInviteError] = useState<string | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location.origin
      ? window.location.origin
      : 'https://qontext-core-333429242603.europe-west3.run.app';
  const mcpUrl = `${origin}/mcp/${encodeURIComponent(workspaceId)}`;

  const loadData = useCallback(async () => {
    const [k, m] = await Promise.all([fetchAuthKeys(), fetchTeamMembers()]);
    setKeys(k);
    setTeam(m);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (auth?.user?.displayName) setProfileName(auth.user.displayName);
  }, [auth?.user?.displayName]);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleSaveName = async (e: FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    await updateMyDisplayName(profileName.trim());
    await refreshAuth();
    await loadData();
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 1800);
  };

  const handleRotatePersonal = async () => {
    await rotatePersonalToken();
    await refreshAuth();
    await loadData();
  };

  const handleCreateKey = async (e: FormEvent) => {
    e.preventDefault();
    setKeyError(null);
    try {
      const created = await createScopedKey({
        name: newKeyName.trim() || `${newKeyBrand === '*' ? 'Workspace' : newKeyBrand} MCP Key`,
        brandId: newKeyBrand,
        scopes: ['mcp', 'read'],
        expiresInDays: 90,
      });
      setMintedKey(created.key);
      setNewKeyName('');
      setKeys((prev) => [created.record, ...prev]);
    } catch (err) {
      setKeyError(err instanceof Error ? err.message : 'Failed to create key.');
    }
  };

  const handleRevokeKey = async (id: string) => {
    const updated = await revokeAuthKey(id);
    if (updated) setKeys((prev) => prev.map((k) => (k.id === id ? updated : k)));
  };

  const handleInviteMember = async (e: FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    if (!inviteName.trim() || !invitePhone.trim()) {
      setInviteError('Enter both name and international phone number.');
      return;
    }
    try {
      const member = await addTeamMember({
        displayName: inviteName.trim(),
        phone: invitePhone.trim(),
        role: 'admin',
      });
      setTeam((prev) => {
        const exists = prev.some((m) => m.id === member.id);
        return exists ? prev.map((m) => (m.id === member.id ? member : m)) : [...prev, member];
      });
      setInviteName('');
      setInvitePhone('');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Failed to add member.');
    }
  };

  const handleDisableMember = async (id: string) => {
    const updated = await removeTeamMember(id);
    if (updated) setTeam((prev) => prev.map((m) => (m.id === id ? updated : m)));
  };

  const scopedKeys = keys.filter((k) => k.tokenType !== 'oauth_access');
  const oauthKeys = keys.filter((k) => k.tokenType === 'oauth_access');

  const claudePersonalCmd = personalMcpToken
    ? `claude mcp add --transport http qontext-design ${mcpUrl} --header "Authorization: Bearer ${personalMcpToken}"`
    : `claude mcp add --transport http qontext-design ${mcpUrl}`;

  return (
    <PageScroll withSubnav>
      <div className="w-[184px] shrink-0 select-none">
        <h2 className="text-[15px] font-semibold text-[var(--foreground)] px-2.5 mb-3.5 leading-[34px]">
          Access &amp; MCP
        </h2>
        <div className="space-y-0.5">
          {(
            [
              { id: 'keys', label: 'My MCP & Keys', icon: KeyRound },
              { id: 'team', label: 'Team Access', icon: Users },
              { id: 'oauth', label: 'OAuth Clients', icon: Sparkles },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full h-8 px-2.5 rounded-[8px] flex items-center gap-2.5 text-[13.5px] transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--secondary)]/70 text-[var(--foreground)] font-medium'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/40'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-[var(--primary-text)]' : 'text-[var(--muted-foreground)]'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex-1 min-w-0">
        {tab === 'keys' && (
          <>
            <PageHeader
              title="My MCP & API Keys"
              action={
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium border ${
                    auth?.enforced
                      ? 'bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/25'
                      : 'bg-[#f59e0b]/15 text-[#f59e0b] border-[#f59e0b]/25'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{auth?.enforced ? 'Auth enforced' : 'Preview mode (Auth off)'}</span>
                </span>
              }
            />

            {auth?.user && (
              <SectionCard className="mb-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="w-10 h-10 rounded-full bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[13px] font-semibold">
                      {auth.user.initials}
                    </span>
                    <div>
                      <div className="text-[14.5px] font-semibold text-[var(--foreground)]">
                        {auth.user.displayName}
                      </div>
                      <div className="text-[12.5px] text-[var(--muted-foreground)]">
                        {auth.user.phoneMasked} · Personal MCP token is embedded automatically on Brand pages
                      </div>
                    </div>
                  </div>
                  <form onSubmit={handleSaveName} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      placeholder="Your name"
                      className="h-8 w-[170px] rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                    />
                    <QButton variant="outline" size="sm" type="submit">
                      {profileSaved ? 'Saved' : 'Update name'}
                    </QButton>
                  </form>
                </div>

                {personalMcpToken && (
                  <div className="rounded-[10px] border border-[var(--border)] bg-[var(--sidebar)] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium text-[var(--foreground)]">
                        Personal MCP Command ({workspaceId})
                      </span>
                      <div className="flex items-center gap-2">
                        <QButton variant="outline" size="sm" onClick={() => void handleRotatePersonal()}>
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Rotate token</span>
                        </QButton>
                        <QButton variant="primary" size="sm" onClick={() => copyText('personal-cmd', claudePersonalCmd)}>
                          {copiedId === 'personal-cmd' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedId === 'personal-cmd' ? 'Copied' : 'Copy Claude Code'}</span>
                        </QButton>
                      </div>
                    </div>
                    <pre className="m-0 rounded-[6px] bg-[var(--background)] border border-[var(--border)] p-2.5 font-mono-code text-[11.5px] text-[var(--foreground)] whitespace-pre-wrap break-all">
                      {claudePersonalCmd}
                    </pre>
                  </div>
                )}
              </SectionCard>
            )}

            <SectionCard className="mb-5 space-y-3">
              <h3 className="text-[14px] font-semibold text-[var(--foreground)]">
                Create brand-scoped MCP key
              </h3>
              <form onSubmit={handleCreateKey} className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  placeholder="Key name (e.g. CI Bot or FINN Cursor)"
                  className="h-9 flex-1 min-w-[200px] rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                />
                <select
                  value={newKeyBrand}
                  onChange={(e) => setNewKeyBrand(e.target.value)}
                  className="h-9 rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-2.5 text-[13px] text-[var(--foreground)] outline-none"
                >
                  <option value="*">All brands</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.brandName} ({b.id})
                    </option>
                  ))}
                </select>
                <QButton variant="primary" type="submit">
                  <Plus className="w-4 h-4" />
                  <span>Create key</span>
                </QButton>
              </form>
              {keyError && <p className="text-[12.5px] text-[#ef4444] m-0">{keyError}</p>}
              {mintedKey && (
                <div className="rounded-[8px] border border-[#22c55e]/35 bg-[#22c55e]/10 px-3 py-2.5 flex items-center justify-between gap-2">
                  <code className="font-mono-code text-[12px] text-[var(--foreground)] break-all">{mintedKey}</code>
                  <QButton variant="outline" size="sm" onClick={() => copyText('minted', mintedKey)}>
                    {copiedId === 'minted' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === 'minted' ? 'Copied' : 'Copy once'}</span>
                  </QButton>
                </div>
              )}
            </SectionCard>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[12.5px] text-[var(--muted-foreground)]">
                    <th className="py-3 px-4 font-normal">Name</th>
                    <th className="py-3 px-4 font-normal">Key</th>
                    <th className="py-3 px-4 font-normal">Owner</th>
                    <th className="py-3 px-4 font-normal">Status</th>
                    <th className="py-3 px-4 font-normal">Created</th>
                    <th className="py-3 px-4 w-10 font-normal" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {scopedKeys.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-[13px] text-[var(--muted-foreground)]">
                        No keys yet. Sign in to generate your personal MCP key automatically.
                      </td>
                    </tr>
                  ) : (
                    scopedKeys.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--secondary)]/50 text-[13.5px]">
                        <td className="py-3 px-4">
                          <div className="font-medium text-[var(--foreground)]">{row.name}</div>
                          <div className="text-[12px] text-[var(--muted-foreground)]">
                            Brand: {row.brandId === '*' ? 'All' : row.brandId} · {row.scopes.join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <code className="font-mono-code text-[12px] px-2 py-0.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)]">
                            {row.maskedKey}
                          </code>
                        </td>
                        <td className="py-3 px-4 text-[var(--foreground)]">{row.ownerName}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[12px] font-medium border ${
                              row.status === 'Active'
                                ? 'bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/25'
                                : 'bg-[#ef4444]/15 text-[#ef4444] border-[#ef4444]/25'
                            }`}
                          >
                            <Clock className="w-3 h-3" />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[var(--muted-foreground)]">{formatShortDate(row.createdAt)}</td>
                        <td className="py-3 px-4 text-right">
                          {row.status === 'Active' && (
                            <QButton
                              variant="ghost"
                              size="icon"
                              title="Revoke key"
                              onClick={() => void handleRevokeKey(row.id)}
                              className="hover:text-[#ef4444]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </QButton>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'team' && (
          <>
            <PageHeader title="Team Access" />

            <SectionCard className="mb-5 space-y-3">
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--foreground)]">
                  Authorize a teammate or judge
                </h3>
                <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">
                  Changes apply immediately in Firestore — no redeploy needed. Only listed phone numbers can receive SMS codes.
                </p>
              </div>
              <form onSubmit={handleInviteMember} className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Full name (e.g. Luca Buss)"
                  className="h-9 flex-1 min-w-[180px] rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                />
                <input
                  type="tel"
                  value={invitePhone}
                  onChange={(e) => setInvitePhone(e.target.value)}
                  placeholder="+49 1573 4819500"
                  className="h-9 flex-1 min-w-[180px] rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                />
                <QButton variant="primary" type="submit">
                  <UserPlus className="w-4 h-4" />
                  <span>Save member</span>
                </QButton>
              </form>
              {inviteError && <p className="text-[12.5px] text-[#ef4444] m-0">{inviteError}</p>}
            </SectionCard>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[12.5px] text-[var(--muted-foreground)]">
                    <th className="py-3 px-4 font-normal">Member</th>
                    <th className="py-3 px-4 font-normal">Phone</th>
                    <th className="py-3 px-4 font-normal">Status</th>
                    <th className="py-3 px-4 font-normal">Last sign-in</th>
                    <th className="py-3 px-4 w-10 font-normal" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {team.map((m) => (
                    <tr key={m.id} className="hover:bg-[var(--secondary)]/50 text-[13.5px]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-7 h-7 rounded-full bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[11px] font-semibold">
                            {m.initials}
                          </span>
                          <span className="font-medium text-[var(--foreground)]">{m.displayName}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[var(--muted-foreground)] font-mono-code text-[12.5px]">
                        {m.phoneMasked}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[12px] font-medium border ${
                            !m.disabled
                              ? 'bg-[#22c55e]/15 text-[#22c55e] border-[#22c55e]/25'
                              : 'bg-[#ef4444]/15 text-[#ef4444] border-[#ef4444]/25'
                          }`}
                        >
                          {m.disabled ? 'Blocked' : 'Authorized'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[var(--muted-foreground)]">{formatShortDate(m.lastLoginAt)}</td>
                      <td className="py-3 px-4 text-right">
                        {!m.disabled && (
                          <QButton
                            variant="ghost"
                            size="icon"
                            title="Block member"
                            onClick={() => void handleDisableMember(m.id)}
                            className="hover:text-[#ef4444]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </QButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'oauth' && (
          <>
            <PageHeader title="Connected OAuth 2.1 Clients" />
            <SectionCard className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--foreground)]">
                  Zero-config MCP OAuth 2.1 endpoint
                </h3>
                <p className="text-[13px] text-[var(--muted-foreground)] mt-0.5">
                  Point Cursor or Claude Code at this URL. If you are already signed in here, approval takes 1 click with no second SMS.
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-1.5">
                <code className="font-mono-code text-[12px] text-[var(--foreground)]">{mcpUrl}</code>
                <QButton variant="ghost" size="icon" onClick={() => copyText('oauth-url', mcpUrl)} title="Copy URL">
                  {copiedId === 'oauth-url' ? <Check className="w-3.5 h-3.5 text-[#22c55e]" /> : <Copy className="w-3.5 h-3.5" />}
                </QButton>
              </div>
            </SectionCard>

            <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--border)] text-[12.5px] text-[var(--muted-foreground)]">
                    <th className="py-3 px-4 font-normal">Client</th>
                    <th className="py-3 px-4 font-normal">Authorized by</th>
                    <th className="py-3 px-4 font-normal">Brand scope</th>
                    <th className="py-3 px-4 font-normal">Connected on</th>
                    <th className="py-3 px-4 w-10 font-normal" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {oauthKeys.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 px-4 text-center text-[13px] text-[var(--muted-foreground)]">
                        No OAuth 2.1 clients connected yet.
                      </td>
                    </tr>
                  ) : (
                    oauthKeys.map((row) => (
                      <tr key={row.id} className="hover:bg-[var(--secondary)]/50 text-[13.5px]">
                        <td className="py-3 px-4 font-medium text-[var(--foreground)]">
                          {row.clientName || row.name}
                        </td>
                        <td className="py-3 px-4 text-[var(--foreground)]">{row.ownerName}</td>
                        <td className="py-3 px-4 text-[var(--muted-foreground)]">
                          {row.brandId === '*' ? 'All brands' : row.brandId}
                        </td>
                        <td className="py-3 px-4 text-[var(--muted-foreground)]">{formatShortDate(row.createdAt)}</td>
                        <td className="py-3 px-4 text-right">
                          {row.status === 'Active' && (
                            <QButton
                              variant="ghost"
                              size="icon"
                              title="Revoke access"
                              onClick={() => void handleRevokeKey(row.id)}
                              className="hover:text-[#ef4444]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </QButton>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </PageScroll>
  );
}
