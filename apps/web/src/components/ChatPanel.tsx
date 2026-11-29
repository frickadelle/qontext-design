import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  CheckCircle2,
  Loader2,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ContextNode,
  DesignBoard,
  DesignCanvasNode,
} from '../types';
import { EmptyChatIllustration } from './Icons';
import { askGemini, fetchGeminiStatus } from '../lib/gemini';
import { QButton } from './QButton';

interface ExtendedChatMessage extends ChatMessage {
  updatedFields?: string[];
}

interface ChatPanelProps {
  mode: 'context' | 'design';
  workspaceId: string;
  brandName?: string;
  contextTree: ContextNode[];
  activeBoard?: DesignBoard;
  onClose: () => void;
  onBrandUpdated?: () => void;
  onAddGeneratedNode?: (node: Omit<DesignCanvasNode, 'id' | 'x' | 'y'>) => void;
}

const SUGGESTION_PROMPTS = [
  'Make the tone of voice slightly more casual and direct',
  'Add "Start now" and "Explore" to our CTA verbs',
  'Tighten our tagline / value proposition',
];

function formatFieldLabel(field: string): string {
  const map: Record<string, string> = {
    brandName: 'Brand name',
    tagline: 'Value proposition',
    targetAudience: 'Audience',
    brandValues: 'Values',
    toneKeywords: 'Tone keywords',
    voiceRules: 'Voice rules',
    visualGuidelines: 'Visual guidelines',
    'signals.pronoun': 'Pronoun stance',
    'signals.headingCase': 'Heading case',
    'signals.ctaVerbs': 'CTA verbs',
    'signals.avoid': 'Avoid list',
    'signals.axes': 'Voice sliders',
    'signals.examples': 'Copy examples',
  };
  return map[field] ?? field;
}

export function ChatPanel({
  mode,
  workspaceId,
  brandName,
  contextTree,
  activeBoard,
  onClose,
  onBrandUpdated,
  onAddGeneratedNode,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ExtendedChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverConfigured, setServerConfigured] = useState<boolean | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    fetchGeminiStatus()
      .then((status) => {
        if (active) setServerConfigured(status.configured);
      })
      .catch(() => {
        if (active) setServerConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const canSend = !loading && Boolean(input.trim());

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (loading || !trimmed) return;

    const previousMessages = messages;
    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: 'Just now',
        model: 'gemini-3.8-flash',
      },
    ]);
    setInput('');
    setLoading(true);

    try {
      const result = await askGemini({
        mode,
        workspaceId,
        prompt: trimmed,
        history: previousMessages,
        contextTree,
        activeBoard,
      });

      if (mode === 'design' && result.generatedNode && onAddGeneratedNode) {
        onAddGeneratedNode(result.generatedNode);
      }

      if (result.brandUpdated) {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('qontext:brand-updated', { detail: { workspaceId } })
          );
        }
        onBrandUpdated?.();
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: result.reply,
          timestamp: 'Just now',
          model: 'gemini-3.8-flash',
          durationMs: result.durationMs,
          updatedFields: result.brandUpdated ? result.updatedFields : undefined,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'NO_API_KEY'
          ? 'Brand Assistant is unavailable in this local dev environment because GEMINI_API_KEY is not set on the backend.'
          : err instanceof Error
            ? err.message
            : 'Request failed. Please try again.';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now() + 1}`,
          role: 'assistant',
          text: msg,
          timestamp: 'Just now',
          model: 'gemini-3.8-flash',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="w-full bg-[var(--background)] flex flex-col h-full">
      <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[var(--primary)] shrink-0" />
          <span className="text-[14px] font-medium text-[var(--foreground)] truncate">
            Brand Assistant
          </span>
          {brandName && (
            <span className="px-1.5 py-0.5 rounded-[6px] bg-[var(--card)] border border-[var(--border)] text-[11px] text-[var(--muted-foreground)] truncate max-w-[110px]">
              {brandName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <QButton
              variant="ghost"
              size="icon"
              onClick={() => setMessages([])}
              title="New conversation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </QButton>
          )}
          <QButton variant="ghost" size="icon" onClick={onClose} title="Close Brand Assistant">
            <X className="w-4 h-4" />
          </QButton>
        </div>
      </div>

      {serverConfigured === false && (
        <div className="mx-3 mt-2.5 px-3 py-2 rounded-[8px] bg-[var(--card)] border border-[var(--border)] text-[11.5px] text-[var(--muted-foreground)]">
          Server-side <code className="font-mono-code">GEMINI_API_KEY</code> is not configured in
          this local environment.
        </div>
      )}

      {/* Messages or empty state */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-3 flex flex-col">
        {messages.length === 0 ? (
          <div className="m-auto text-center max-w-[280px] pb-4 select-none">
            <div className="flex justify-center mb-3.5">
              <EmptyChatIllustration className="w-16 h-13" />
            </div>
            <h3 className="text-[15px] font-semibold text-[var(--foreground)] mb-1.5">
              Ask or edit your brand
            </h3>
            <p className="text-[12.5px] text-[var(--muted-foreground)] leading-relaxed mb-4">
              Ask questions about {brandName || 'your brand'} or tell me to update Tone of Voice,
              CTA verbs, Do&apos;s &amp; Don&apos;ts, or Value Proposition.
            </p>
            <div className="space-y-1.5 text-left">
              {SUGGESTION_PROMPTS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => void sendPrompt(suggestion)}
                  className="w-full px-3 py-2 rounded-[9px] bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[12px] text-[var(--foreground)] text-left transition-colors cursor-pointer"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-[10px] px-3 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-[var(--secondary)]/80 border border-[var(--border)] text-[var(--foreground)] ml-6'
                    : 'bg-[var(--card)] border border-[var(--border)] text-[var(--ink-secondary)] mr-2'
                }`}
              >
                <div className="text-[11px] text-[var(--muted-foreground)] mb-1 font-medium flex items-center justify-between gap-2">
                  <span>{m.role === 'user' ? 'You' : 'Brand Assistant'}</span>
                  {m.durationMs ? (
                    <span className="font-mono-code text-[10.5px]">
                      {(m.durationMs / 1000).toFixed(1)}s
                    </span>
                  ) : null}
                </div>
                <div>{m.text}</div>
                {m.updatedFields && m.updatedFields.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[var(--border)] flex items-center gap-1.5 flex-wrap text-[11px] text-[#00a876]">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Saved: {m.updatedFields.map(formatFieldLabel).join(', ')}</span>
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="rounded-[10px] px-3 py-2.5 bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)] mr-3 flex items-center gap-2 text-[12.5px]">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>Thinking…</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt(input);
        }}
        className="p-3 pt-2 shrink-0"
      >
        <div className="bg-[var(--card)] border border-[var(--input)] focus-within:border-[var(--primary)] rounded-[12px] px-3.5 py-2 flex items-center gap-2 transition-colors">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask or tweak brand context..."
            className="flex-1 bg-transparent text-[13.5px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] outline-none"
          />
          <button
            type="submit"
            disabled={!canSend}
            title="Send"
            className="w-7 h-7 rounded-full bg-[#412bcf] hover:bg-[#4b35dc] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors shadow-[inset_0_1px_0_0_rgba(255,255,255,0.15)] cursor-pointer disabled:cursor-default"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>
      </form>
    </aside>
  );
}

export default ChatPanel;
