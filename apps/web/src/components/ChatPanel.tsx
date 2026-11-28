import { useState } from 'react';
import { ArrowUp, ChevronDown, KeyRound, Loader2, X } from 'lucide-react';
import type { ChatMessage, ContextNode, DesignBoard, DesignCanvasNode } from '../types';
import { EmptyChatIllustration } from './Icons';
import {
  askGemini,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../lib/gemini';
import { QButton } from './QButton';

interface ChatPanelProps {
  mode: 'context' | 'design';
  contextTree: ContextNode[];
  activeBoard?: DesignBoard;
  onClose: () => void;
  onAddGeneratedNode?: (node: Omit<DesignCanvasNode, 'id' | 'x' | 'y'>) => void;
}

export function ChatPanel({
  mode,
  contextTree,
  activeBoard,
  onClose,
  onAddGeneratedNode,
}: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [keyDraft, setKeyDraft] = useState('');

  const keyConfigured = Boolean(getGeminiApiKey());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timestamp: 'Just now',
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const result = await askGemini({
        mode,
        prompt: trimmed,
        history: messages,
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
        },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'NO_API_KEY'
          ? 'Add a Gemini API key via the key icon above (or VITE_GEMINI_API_KEY in apps/web/.env.local) to enable live responses.'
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
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredGeminiApiKey(keyDraft);
    setKeyDraft('');
    setKeyModalOpen(false);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#111114] min-w-0">
      {/* Header matching Qontext 48px bar */}
      <div className="h-12 px-4 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setMessages([])}
          className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#fafafa] hover:text-white transition-colors cursor-pointer"
        >
          <span>{mode === 'design' ? 'Design chat' : 'New chat'}</span>
          <ChevronDown className="w-3.5 h-3.5 text-[#9f9fa9]" />
        </button>

        <div className="flex items-center gap-1">
          <QButton
            variant="ghost"
            size="icon"
            onClick={() => setKeyModalOpen((v) => !v)}
            title={
              keyConfigured
                ? hasEnvGeminiKey()
                  ? 'Gemini API connected (.env.local)'
                  : 'Gemini API key configured'
                : 'Configure Gemini API key'
            }
          >
            <KeyRound
              className={`w-3.5 h-3.5 ${
                keyConfigured ? 'text-[#00d294]' : 'text-[#9f9fa9]'
              }`}
            />
          </QButton>
          <QButton variant="ghost" size="icon" onClick={onClose} title="Close chat">
            <X className="w-4 h-4" />
          </QButton>
        </div>
      </div>

      {/* Optional Gemini key configuration drawer */}
      {keyModalOpen && (
        <form
          onSubmit={handleSaveKey}
          className="mx-3 mb-2 p-3 rounded-[10px] bg-[#18181b] border border-white/10 space-y-2"
        >
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[#fafafa]">Gemini API key</span>
            <span className="text-[#9f9fa9]">
              {hasEnvGeminiKey() ? 'Loaded from .env.local' : 'Stored locally'}
            </span>
          </div>
          <input
            type="password"
            value={keyDraft}
            onChange={(e) => setKeyDraft(e.target.value)}
            placeholder="AIza... (optional override)"
            className="w-full h-8 px-2.5 rounded-[7px] bg-[#111114] border border-white/15 text-[12.5px] text-[#fafafa] placeholder:text-[#71717b] outline-none focus:border-white/30"
          />
          <div className="flex justify-end gap-1.5">
            <QButton variant="ghost" size="sm" onClick={() => setKeyModalOpen(false)}>
              Cancel
            </QButton>
            <QButton variant="primary" size="sm" type="submit">
              Save key
            </QButton>
          </div>
        </form>
      )}

      {/* Messages or empty state */}
      <div className="flex-1 overflow-y-auto px-4 py-3 flex flex-col">
        {messages.length === 0 ? (
          <div className="m-auto text-center max-w-[250px] pb-10 select-none">
            <div className="flex justify-center mb-4">
              <EmptyChatIllustration className="w-16 h-13" />
            </div>
            <h3 className="text-[14.5px] font-semibold text-[#fafafa] mb-1.5">
              {mode === 'design' ? 'Ask about your design' : 'Ask about your context'}
            </h3>
            <p className="text-[13px] text-[#9f9fa9] leading-relaxed">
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
                    ? 'bg-[#27272a]/80 border border-white/10 text-[#fafafa] ml-6'
                    : 'bg-[#18181b] border border-white/[0.08] text-[#d4d4d8] mr-3'
                }`}
              >
                <div className="text-[11px] text-[#71717b] mb-1 font-medium">
                  {m.role === 'user'
                    ? 'You'
                    : mode === 'design'
                      ? 'Qontext Design'
                      : 'Qontext'}
                </div>
                {m.text}
              </div>
            ))}
            {loading && (
              <div className="rounded-[10px] px-3 py-2.5 bg-[#18181b] border border-white/[0.08] text-[#9f9fa9] mr-3 flex items-center gap-2 text-[13px]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Thinking…</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom composer matching Qontext */}
      <form onSubmit={handleSubmit} className="p-3 shrink-0">
        <div className="bg-[#18181b] border border-white/15 focus-within:border-white/30 rounded-[12px] px-3.5 py-2 flex items-center gap-2 transition-colors">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask anything..."
            className="flex-1 bg-transparent text-[13.5px] text-[#fafafa] placeholder:text-[#9f9fa9] outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            title="Send"
            className="w-7 h-7 rounded-full bg-[#412bcf] hover:bg-[#4b35dc] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors shadow-[inset_0_1px_0_0_rgba(255,255,255,0.15)] cursor-pointer disabled:cursor-default"
          >
            <ArrowUp className="w-4 h-4 stroke-[2.2]" />
          </button>
        </div>
      </form>
    </div>
  );
}
