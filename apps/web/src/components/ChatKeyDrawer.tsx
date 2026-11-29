import { useState } from 'react';
import {
  fetchF13Status,
  getStoredEspressoApiKey,
  setStoredEspressoApiKey,
} from '../lib/f13';
import {
  fetchGeminiStatus,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../lib/gemini';
import { QButton } from './QButton';

interface ChatKeyDrawerProps {
  f13ServerConfigured: boolean;
  geminiServerConfigured: boolean;
  geminiConfigured: boolean;
  onClose: () => void;
}

export function ChatKeyDrawer({
  f13ServerConfigured,
  geminiServerConfigured,
  geminiConfigured,
  onClose,
}: ChatKeyDrawerProps) {
  const [espressoDraft, setEspressoDraft] = useState('');
  const [geminiDraft, setGeminiDraft] = useState('');
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [geminiVerifyNotice, setGeminiVerifyNotice] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyingGemini, setVerifyingGemini] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (espressoDraft.trim()) {
      setStoredEspressoApiKey(espressoDraft);
      setEspressoDraft('');
    }
    if (geminiDraft.trim()) {
      setStoredGeminiApiKey(geminiDraft);
      setGeminiDraft('');
    }
    setVerifyNotice(null);
    setGeminiVerifyNotice(null);
    onClose();
  };

  const handleVerifyF13 = async () => {
    setVerifying(true);
    setVerifyNotice(null);
    try {
      const res = await fetchF13Status({
        verify: true,
        overrideKey: espressoDraft.trim() || undefined,
      });
      setVerifyNotice(
        res.verified
          ? `Connected (${res.models?.join(', ') || 'espresso'})`
          : res.error || 'Key verification failed'
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleVerifyGemini = async () => {
    setVerifyingGemini(true);
    setGeminiVerifyNotice(null);
    try {
      const res = await fetchGeminiStatus({
        verify: true,
        overrideKey: geminiDraft.trim() || undefined,
      });
      setGeminiVerifyNotice(
        res.verified
          ? `Connected (${res.models?.join(', ') || res.model})`
          : res.error || 'Key verification failed'
      );
    } finally {
      setVerifyingGemini(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="mx-3 mb-2 p-3 rounded-[10px] bg-[var(--card)] border border-[var(--border)] space-y-3"
    >
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[var(--foreground)]">F13 Espresso key</span>
          <span className="text-[var(--muted-foreground)]">
            {f13ServerConfigured
              ? 'Server secret active'
              : getStoredEspressoApiKey()
                ? 'Stored locally (48h)'
                : 'Not set'}
          </span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="password"
            value={espressoDraft}
            onChange={(e) => setEspressoDraft(e.target.value)}
            placeholder="ESPRESSO_API_KEY (proxied via server)"
            className="flex-1 min-w-0 h-8 px-2.5 rounded-[7px] bg-[var(--background)] border border-[var(--input)] text-[12px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--primary)]"
          />
          <QButton
            variant="outline"
            size="sm"
            onClick={handleVerifyF13}
            disabled={verifying}
          >
            {verifying ? '…' : 'Test'}
          </QButton>
        </div>
        {verifyNotice && <div className="text-[11px] text-[var(--muted-foreground)]">{verifyNotice}</div>}
      </div>

      <div className="h-px bg-[var(--border)]" />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium text-[var(--foreground)]">Gemini API key</span>
          <span className="text-[var(--muted-foreground)]">
            {geminiServerConfigured
              ? 'Server secret active'
              : hasEnvGeminiKey()
                ? 'Loaded from .env.local'
                : getGeminiApiKey() || geminiConfigured
                  ? 'Stored locally'
                  : 'Not set'}
          </span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="password"
            value={geminiDraft}
            onChange={(e) => setGeminiDraft(e.target.value)}
            placeholder="AIza... (optional override)"
            className="flex-1 min-w-0 h-8 px-2.5 rounded-[7px] bg-[var(--background)] border border-[var(--input)] text-[12px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none focus:border-[var(--primary)]"
          />
          <QButton
            variant="outline"
            size="sm"
            onClick={handleVerifyGemini}
            disabled={verifyingGemini}
          >
            {verifyingGemini ? '…' : 'Test'}
          </QButton>
        </div>
        {geminiVerifyNotice && (
          <div className="text-[11px] text-[var(--muted-foreground)]">{geminiVerifyNotice}</div>
        )}
      </div>

      <div className="flex justify-end gap-1.5">
        <QButton variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </QButton>
        <QButton variant="primary" size="sm" type="submit">
          Save keys
        </QButton>
      </div>
    </form>
  );
}
