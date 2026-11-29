import { useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import {
  createAuthKey,
  startVonageVerification,
  type AuthKeyRecord,
  type AuthScope,
  type VonageChannel,
} from '../lib/authApi';
import type { BrandSummary } from '../lib/brandApi';
import { QButton } from './QButton';

interface CreateApiKeyModalProps {
  brands: BrandSummary[];
  defaultBrandId: string;
  origin: string;
  channels: VonageChannel[];
  needsStepUp: boolean;
  onCreated: (record: AuthKeyRecord) => void;
  onClose: () => void;
}

export function CreateApiKeyModal({
  brands,
  defaultBrandId,
  origin,
  channels,
  needsStepUp,
  onCreated,
  onClose,
}: CreateApiKeyModalProps) {
  const [name, setName] = useState('');
  const [brandId, setBrandId] = useState(defaultBrandId || '*');
  const [permission, setPermission] = useState<'mcp-read' | 'full-write'>('mcp-read');
  const [expiresInDays, setExpiresInDays] = useState(90);

  const [stepUpOpen, setStepUpOpen] = useState(needsStepUp);
  const [phone, setPhone] = useState('');
  const [channel, setChannel] = useState<VonageChannel>(channels[0] ?? 'sms');
  const [verifyRequestId, setVerifyRequestId] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [devHint, setDevHint] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mintedKey, setMintedKey] = useState<string | null>(null);
  const [mintedRecord, setMintedRecord] = useState<AuthKeyRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const handleSendStepUp = async () => {
    if (!phone.trim()) {
      setError('Enter your phone number to confirm via Vonage 2FA.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const started = await startVonageVerification(phone.trim(), channel);
      setVerifyRequestId(started.requestId);
      setDevHint(started.devCodeHint ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start Vonage 2FA.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const scopes: AuthScope[] = permission === 'full-write' ? ['mcp', 'read', 'write'] : ['mcp', 'read'];
    try {
      const result = await createAuthKey({
        name: name.trim() || `${brandId === '*' ? 'Workspace' : brandId} MCP Key`,
        brandId,
        scopes,
        expiresInDays,
        ...(verifyRequestId && verifyCode.trim()
          ? { verifyRequestId, verifyCode: verifyCode.trim() }
          : {}),
      });
      setMintedKey(result.key);
      setMintedRecord(result.record);
      onCreated(result.record);
    } catch (err) {
      const typed = err as Error & { code?: string };
      if (typed.code === 'step_up_required') {
        setStepUpOpen(true);
      }
      setError(typed.message || 'Failed to create API key.');
    } finally {
      setBusy(false);
    }
  };

  const scopedMcpUrl =
    mintedRecord && mintedRecord.brandId !== '*'
      ? `${origin}/mcp/${encodeURIComponent(mintedRecord.brandId)}`
      : `${origin}/mcp`;
  const claudeCmd = mintedKey
    ? `claude mcp add --transport http qontext-design ${scopedMcpUrl} --header "Authorization: Bearer ${mintedKey}"`
    : '';
  const mcpJson = mintedKey
    ? JSON.stringify(
        {
          mcpServers: {
            'qontext-design': {
              type: 'http',
              url: scopedMcpUrl,
              headers: { Authorization: `Bearer ${mintedKey}` },
            },
          },
        },
        null,
        2
      )
    : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-key-title"
      className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[500px] rounded-[12px] border border-[var(--border)] bg-[var(--popover)] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-4 right-4 w-7 h-7 rounded-[6px] inline-flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {mintedKey && mintedRecord ? (
          <div className="space-y-4">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-medium bg-[#22c55e]/15 text-[#22c55e] border border-[#22c55e]/25">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Vonage-verified key minted</span>
            </div>

            <div>
              <h2 id="create-key-title" className="text-[16px] font-semibold text-[var(--foreground)]">
                Copy your MCP API key now
              </h2>
              <p className="text-[13px] text-[var(--muted-foreground)] mt-1">
                Only the SHA-256 hash is stored in Firestore. This key will not be shown again.
              </p>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2">
              <code className="font-mono-code text-[12px] text-[var(--foreground)] break-all">
                {mintedKey}
              </code>
              <button
                type="button"
                onClick={() => copyText('raw-key', mintedKey)}
                className="w-8 h-8 rounded-[6px] shrink-0 inline-flex items-center justify-center text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
                aria-label="Copy API key"
              >
                {copiedId === 'raw-key' ? <Check className="w-4 h-4 text-[#22c55e]" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[var(--foreground)]">Claude Code CLI</span>
                <QButton variant="outline" size="sm" onClick={() => copyText('claude', claudeCmd)}>
                  {copiedId === 'claude' ? <Check className="w-3.5 h-3.5 text-[#22c55e]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'claude' ? 'Copied' : 'Copy'}</span>
                </QButton>
              </div>
              <pre className="m-0 rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] p-2.5 font-mono-code text-[11px] text-[var(--foreground)] whitespace-pre-wrap break-all">
                {claudeCmd}
              </pre>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[var(--foreground)]">Cursor / Antigravity / mcp.json</span>
                <QButton variant="outline" size="sm" onClick={() => copyText('json', mcpJson)}>
                  {copiedId === 'json' ? <Check className="w-3.5 h-3.5 text-[#22c55e]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'json' ? 'Copied' : 'Copy'}</span>
                </QButton>
              </div>
              <pre className="m-0 rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] p-2.5 font-mono-code text-[11px] text-[var(--foreground)] whitespace-pre-wrap break-all">
                {mcpJson}
              </pre>
            </div>

            <div className="flex justify-end pt-1">
              <QButton variant="primary" onClick={onClose}>
                Done
              </QButton>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <h2 id="create-key-title" className="text-[16px] font-semibold text-[var(--foreground)]">
                Create scoped MCP API key
              </h2>
              <p className="text-[13px] text-[var(--muted-foreground)] mt-1">
                Bind an API key to a single brand or all workspaces. Revoke anytime in one click.
              </p>
            </div>

            <div>
              <label htmlFor="key-name" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1">
                Key name
              </label>
              <input
                id="key-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Julius Cursor (FINN)"
                className="w-full h-9 rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-3 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="key-brand" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1">
                  Brand scope
                </label>
                <select
                  id="key-brand"
                  value={brandId}
                  onChange={(e) => setBrandId(e.target.value)}
                  className="w-full h-9 rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                >
                  <option value="*">All brands (*)</option>
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.brandName} ({b.id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="key-expiry" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1">
                  Expiry
                </label>
                <select
                  id="key-expiry"
                  value={expiresInDays}
                  onChange={(e) => setExpiresInDays(Number(e.target.value))}
                  className="w-full h-9 rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
                >
                  <option value={30}>30 days</option>
                  <option value={90}>90 days</option>
                  <option value={365}>1 year</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="key-perm" className="block text-[12.5px] font-medium text-[var(--foreground)] mb-1">
                Permissions
              </label>
              <select
                id="key-perm"
                value={permission}
                onChange={(e) => setPermission(e.target.value as 'mcp-read' | 'full-write')}
                className="w-full h-9 rounded-[8px] bg-[var(--sidebar)] border border-[var(--input)] px-2.5 text-[13px] text-[var(--foreground)] outline-none focus:border-[var(--primary)]"
              >
                <option value="mcp-read">MCP + Read + Compliance hooks (Recommended)</option>
                <option value="full-write">Full Read + Write (API &amp; Brand updates)</option>
              </select>
            </div>

            {stepUpOpen && (
              <div className="rounded-[10px] border border-[var(--primary)]/30 bg-[var(--primary)]/[0.05] p-3.5 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--foreground)]">
                  <ShieldCheck className="w-4 h-4 text-[var(--primary-text)]" />
                  <span>Vonage Verify v2 Step-Up required</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+49 170 1234567"
                    className="flex-1 h-9 rounded-[8px] bg-[var(--background)] border border-[var(--input)] px-2.5 text-[13px] text-[var(--foreground)] outline-none"
                  />
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as VonageChannel)}
                    className="h-9 rounded-[8px] bg-[var(--background)] border border-[var(--input)] px-2 text-[12.5px] text-[var(--foreground)]"
                  >
                    {channels.map((c) => (
                      <option key={c} value={c}>
                        {c.toUpperCase()}
                      </option>
                    ))}
                  </select>
                  <QButton variant="outline" size="sm" type="button" onClick={handleSendStepUp} disabled={busy}>
                    Send
                  </QButton>
                </div>
                {devHint && (
                  <p className="text-[11.5px] text-[var(--muted-foreground)]">
                    Dev mock code: <code className="font-mono-code font-semibold">{devHint}</code>
                  </p>
                )}
                {verifyRequestId && (
                  <input
                    type="text"
                    inputMode="numeric"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value)}
                    placeholder="Enter 6-digit Vonage code"
                    className="w-full h-9 rounded-[8px] bg-[var(--background)] border border-[var(--input)] px-3 font-mono-code text-[13px] text-[var(--foreground)] outline-none"
                  />
                )}
              </div>
            )}

            {error && (
              <div role="alert" className="rounded-[8px] border border-[#ef4444]/35 bg-[#ef4444]/10 px-3 py-2 text-[12.5px] text-[#ef4444]">
                {error}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <QButton variant="outline" type="button" onClick={onClose}>
                Cancel
              </QButton>
              <QButton variant="primary" type="submit" disabled={busy}>
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                <span>{busy ? 'Creating…' : 'Create key'}</span>
              </QButton>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
