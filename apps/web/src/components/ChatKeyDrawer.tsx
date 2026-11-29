import { useState } from 'react';
import {
  fetchGeminiStatus,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../lib/gemini';
import { QButton } from './QButton';

interface ChatKeyDrawerProps {
  geminiServerConfigured: boolean;
  geminiConfigured: boolean;
  onClose: () => void;
}

export function ChatKeyDrawer({
  geminiServerConfigured,
  geminiConfigured,
  onClose,
}: ChatKeyDrawerProps) {
  const [geminiDraft, setGeminiDraft] = useState('');
  const [geminiVerifyNotice, setGeminiVerifyNotice] = useState<string | null>(null);
  const [verifyingGemini, setVerifyingGemini] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (geminiDraft.trim()) {
      setStoredGeminiApiKey(geminiDraft);
      setGeminiDraft('');
    }
    setGeminiVerifyNotice(null);
    onClose();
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
          Save key
        </QButton>
      </div>
    </form>
  );
}
