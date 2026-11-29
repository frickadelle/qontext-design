import { useEffect, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  KeyRound,
  Loader2,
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
import { askGemini, fetchGeminiStatus, getGeminiApiKey } from '../lib/gemini';
import { ChatKeyDrawer } from './ChatKeyDrawer';
import { QButton } from './QButton';

interface ChatPanelProps {
  mode: 'context' | 'design';
  workspaceId: string;
  contextTree: ContextNode[];
  activeBoard?: DesignBoard;
  onClose: () => void;
  onAddGeneratedNode?: (node: Omit<DesignCanvasNode, 'id' | 'x' | 'y'>) => void;
}

export function ChatPanel({
  mode,
  workspaceId,
  contextTree,
  activeBoard,
  onClose,
  onAddGeneratedNode,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [geminiServerConfigured, setGeminiServerConfigured] = useState(false);

  useEffect(() => {
    let active = true;
    fetchGeminiStatus()
      .then((status) => {
        if (active) setGeminiServerConfigured(status.configured);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const geminiConfigured = geminiServerConfigured || Boolean(getGeminiApiKey());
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

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: result.reply,
          timestamp: 'Just now',
          model: 'gemini-3.8-flash',
          durationMs: result.durationMs,
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'NO_API_KEY'
          ? 'Add a Gemini API key via the key icon above to start chatting.'
          : err instanceof Error
            ? err.message
            : 'Request failed.';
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
    <aside className="w-[344px] shrink-0 bg-[var(--background)] border-l border-[var(--border)] flex flex-col h-full">
      <div className="h-12 px-4 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setMessages([])}
          className="flex items-center gap-1.5 text-[14px] font-medium text-[var(--foreground)] hover:text-white transition-colors cursor-pointer"
        >
          <span>{mode === 'design' ? 'Design chat' : 'New chat'}</span>
          <ChevronDown className="w-4 h-4 text-[var(--muted-foreground)]" />
        </button>

        <div className="flex items-center gap-1">
          <div className="h-6 px-2 rounded-[7px] bg-[var(--card)] border border-[var(--border)] text-[11.5px] text-[var(--muted-foreground)] flex items-center gap-1.5 mr-1">
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>Gemini 3.8</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                geminiConfigured ? 'bg-[#00d294]' : 'bg-[#85858b]'
              }`}
            />
          </div>
          <QButton
            variant="ghost"
            size="icon"
            onClick={() => setKeyModalOpen((v) => !v)}
            title={
              geminiConfigured
                ? 'Gemini API key configured'
                : 'Configure Gemini API key'
            }
          >
            <KeyRound
              className={`w-3.5 h-3.5 ${
                geminiConfigured ? 'text-[#00d294]' : 'text-[var(--muted-foreground)]'
              }`}
            />
          </QButton>
          <QButton variant="ghost" size="icon" onClick={onClose} title="Close chat">
            <X className="w-4 h-4" />
          </QButton>
        </div>
      </div>

      {keyModalOpen && (
        <ChatKeyDrawer
          geminiServerConfigured={geminiServerConfigured}
          geminiConfigured={geminiConfigured}
          onClose={() => setKeyModalOpen(false)}
        />
      )}

      {/* Messages or empty state */}
      <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col">
        {messages.length === 0 ? (
          <div className="m-auto text-center max-w-[270px] pb-6 select-none">
            <div className="flex justify-center mb-4">
              <EmptyChatIllustration className="w-16 h-13" />
            </div>
            <h3 className="text-[15px] font-semibold text-[var(--foreground)] mb-1.5">
              {mode === 'design' ? 'Ask about your design' : 'Ask about your context'}
            </h3>
            <p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">
              {mode === 'design'
                ? 'Generate artboards, refine components, or ground designs in your context repository.'
                : 'Search, summarize, or update the files in your context repository.'}
            </p>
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
                  <span>
                    {m.role === 'user'
                      ? 'You'
                      : mode === 'design'
                        ? 'Qontext Design · Gemini'
                        : 'Qontext · Gemini'}
                  </span>
                  {m.durationMs ? (
                    <span className="font-mono-code text-[10.5px]">
                      {(m.durationMs / 1000).toFixed(1)}s
                    </span>
                  ) : null}
                </div>
                <div>{m.text}</div>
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
        className="p-3 pt-2 shrink-0 space-y-2"
      >
        <div className="bg-[var(--card)] border border-[var(--input)] focus-within:border-[var(--primary)] rounded-[12px] px-3.5 py-2 flex items-center gap-2 transition-colors">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything..."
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
