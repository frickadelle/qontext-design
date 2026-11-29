import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Loader2,
  PenTool,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  ChatModelId,
  ContextNode,
  DesignBoard,
  DesignCanvasNode,
} from '../types';
import { EmptyChatIllustration } from './Icons';
import { fetchBrandProfile } from '../lib/brandApi';
import { askGemini, fetchGeminiStatus, getGeminiApiKey } from '../lib/gemini';
import {
  drawWithF13,
  F13_EXAMPLE_PROMPTS,
  F13_LANGUAGES,
  fetchF13Status,
  getStoredEspressoApiKey,
  readReferenceImageFile,
  type F13ReferenceImage,
} from '../lib/f13';
import { ChatKeyDrawer } from './ChatKeyDrawer';
import { VectorPreview } from './VectorPreview';
import { QButton } from './QButton';

interface ChatPanelProps {
  mode: 'context' | 'design';
  workspaceId: string;
  contextTree: ContextNode[];
  activeBoard?: DesignBoard;
  onClose: () => void;
  onAddGeneratedNode?: (node: Omit<DesignCanvasNode, 'id' | 'x' | 'y'>) => void;
}

function titleFromPrompt(prompt: string): string {
  const cleaned = prompt.trim().replace(/\s+/g, ' ');
  return cleaned.length > 42 ? `${cleaned.slice(0, 41)}…` : cleaned;
}

export function ChatPanel({
  mode,
  workspaceId,
  contextTree,
  activeBoard,
  onClose,
  onAddGeneratedNode,
}: ChatPanelProps) {
  const [model, setModel] = useState<ChatModelId>(
    mode === 'design' ? 'f13-espresso' : 'gemini-3.8-flash'
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [labels, setLabels] = useState(false);
  const [language, setLanguage] = useState('en');
  const [photo, setPhoto] = useState(false);
  const [referenceImage, setReferenceImage] = useState<F13ReferenceImage | null>(null);
  const [brandRefImages, setBrandRefImages] = useState<F13ReferenceImage[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [f13ServerConfigured, setF13ServerConfigured] = useState(false);
  const [geminiServerConfigured, setGeminiServerConfigured] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setModel(mode === 'design' ? 'f13-espresso' : 'gemini-3.8-flash');
  }, [mode]);

  useEffect(() => {
    let active = true;
    const loadBrandRefs = () => {
      void fetchBrandProfile(workspaceId).then((profile) => {
        if (!active) return;
        const refs: F13ReferenceImage[] = [];
        for (const img of profile?.images ?? []) {
          const uri = img.dataUri ?? '';
          if (!/^data:image\/(?:png|jpeg|webp);base64,/i.test(uri)) continue;
          const b64 = uri.slice(uri.indexOf(',') + 1);
          const bytes = Math.floor((b64.length * 3) / 4);
          if (bytes <= 0 || bytes > 5 * 1024 * 1024) continue;
          refs.push({
            dataUrl: uri,
            name: img.alt || `${profile?.master.brandName || 'Brand'} visual`,
            bytes,
          });
          if (refs.length >= 8) break;
        }
        setBrandRefImages(refs);
      });
    };
    loadBrandRefs();
    const onUpdated = () => loadBrandRefs();
    window.addEventListener('qontext:brand-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('qontext:brand-updated', onUpdated);
    };
  }, [workspaceId]);

  useEffect(() => {
    let active = true;
    fetchF13Status()
      .then((status) => {
        if (active) setF13ServerConfigured(status.configured);
      })
      .catch(() => {});
    fetchGeminiStatus()
      .then((status) => {
        if (active) setGeminiServerConfigured(status.configured);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [loading]);

  const geminiConfigured = geminiServerConfigured || Boolean(getGeminiApiKey());
  const espressoConfigured = f13ServerConfigured || Boolean(getStoredEspressoApiKey());
  const activeKeyConfigured =
    model === 'f13-espresso' ? espressoConfigured : geminiConfigured;

  const attachImageFile = async (file: File) => {
    setUploadError(null);
    try {
      const refImg = await readReferenceImageFile(file);
      setReferenceImage(refImg);
      if (model !== 'f13-espresso') {
        setModel('f13-espresso');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unsupported image file.');
    }
  };

  const canSend =
    !loading &&
    (model === 'f13-espresso'
      ? Boolean(input.trim() || referenceImage)
      : Boolean(input.trim()));

  const sendPrompt = async (promptText: string, refOverride?: F13ReferenceImage | null) => {
    const trimmed = promptText.trim();
    const activeRef = refOverride !== undefined ? refOverride : referenceImage;
    if (loading) return;
    if (model === 'f13-espresso' ? !trimmed && !activeRef : !trimmed) return;

    const previousMessages = messages;
    const displayText =
      trimmed || (activeRef ? `Vectorize ${activeRef.name}` : '');
    setMessages((prev) => [
      ...prev,
      {
        id: `u-${Date.now()}`,
        role: 'user',
        text: displayText,
        timestamp: 'Just now',
        model,
        referenceImage: model === 'f13-espresso' ? activeRef?.dataUrl : undefined,
      },
    ]);
    setInput('');
    setReferenceImage(null);
    setUploadError(null);
    setLoading(true);

    try {
      if (model === 'f13-espresso') {
        const result = await drawWithF13({
          prompt: trimmed || undefined,
          referenceImage: activeRef?.dataUrl,
          labels,
          language: labels ? language : undefined,
          photo,
          workspaceId,
        });

        const fallbackTitle = activeRef
          ? activeRef.name.replace(/\.[^.]+$/, '') || 'Reference SVG'
          : 'F13 SVG';
        onAddGeneratedNode?.({
          kind: 'vector',
          title: titleFromPrompt(trimmed || fallbackTitle),
          subtitle: `${activeRef ? 'Image → SVG · ' : ''}F13 Espresso · ${(result.durationMs / 1000).toFixed(1)}s`,
          tag: 'F13 SVG',
          width: 380,
          height: 290,
          svg: result.svg,
          photoDataUrl: result.photoDataUrl,
          model: result.model,
          prompt: trimmed || fallbackTitle,
        });

        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now() + 1}`,
            role: 'assistant',
            text: onAddGeneratedNode
              ? `Generated SVG with F13 Espresso (${(result.durationMs / 1000).toFixed(1)}s) and placed it on the canvas.`
              : `Generated SVG with F13 Espresso (${(result.durationMs / 1000).toFixed(1)}s).`,
            timestamp: 'Just now',
            model: 'f13-espresso',
            svg: result.svg,
            photoDataUrl: result.photoDataUrl,
            durationMs: result.durationMs,
          },
        ]);
      } else {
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
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message === 'NO_API_KEY'
          ? 'Add a Gemini API key via the key icon above (or switch to F13 Espresso for SVG generation).'
          : err instanceof Error
            ? err.message
            : 'Request failed.';
      setMessages((prev) => [
        ...prev,
        { id: `e-${Date.now() + 1}`, role: 'assistant', text: msg, timestamp: 'Just now', model },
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
          <QButton
            variant="ghost"
            size="icon"
            onClick={() => setKeyModalOpen((v) => !v)}
            title={
              activeKeyConfigured
                ? 'Model API key configured'
                : 'Configure F13 Espresso / Gemini API keys'
            }
          >
            <KeyRound
              className={`w-3.5 h-3.5 ${
                activeKeyConfigured ? 'text-[#00d294]' : 'text-[var(--muted-foreground)]'
              }`}
            />
          </QButton>
          <QButton variant="ghost" size="icon" onClick={onClose} title="Close chat">
            <X className="w-4 h-4" />
          </QButton>
        </div>
      </div>

      {/* Model switcher */}
      <div className="px-3 pb-2.5 shrink-0">
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[9px] bg-[var(--card)] border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setModel('f13-espresso')}
            className={`h-7 px-2 rounded-[7px] text-[12px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              model === 'f13-espresso'
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <PenTool className="w-3 h-3 shrink-0" />
            <span className="truncate">F13 Espresso</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                espressoConfigured ? 'bg-[#00d294]' : 'bg-[#85858b]'
              }`}
            />
          </button>
          <button
            type="button"
            onClick={() => setModel('gemini-3.8-flash')}
            className={`h-7 px-2 rounded-[7px] text-[12px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              model === 'gemini-3.8-flash'
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span className="truncate">Gemini 3.8</span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                geminiConfigured ? 'bg-[#00d294]' : 'bg-[#85858b]'
              }`}
            />
          </button>
        </div>
      </div>

      {keyModalOpen && (
        <ChatKeyDrawer
          f13ServerConfigured={f13ServerConfigured}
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
              {model === 'f13-espresso'
                ? 'Generate editable SVGs with F13'
                : mode === 'design'
                  ? 'Ask about your design'
                  : 'Ask about your context'}
            </h3>
            <p className="text-[13px] text-[var(--muted-foreground)] leading-relaxed">
              {model === 'f13-espresso'
                ? 'Describe a drawing, chart, diagram, or map — or upload/paste a PNG, JPEG, or WebP to turn it into an editable SVG.'
                : mode === 'design'
                  ? 'Generate artboards, refine components, or ground designs in your context repository.'
                  : 'Search, summarize, or update the files in your context repository.'}
            </p>
            {model === 'f13-espresso' && (
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {F13_EXAMPLE_PROMPTS.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => void sendPrompt(ex.prompt)}
                    className="px-2.5 py-1 rounded-[7px] bg-[var(--card)] hover:bg-[var(--secondary)] border border-[var(--border)] text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            )}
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
                      : m.model === 'f13-espresso'
                        ? 'F13 Espresso'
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
                {m.referenceImage && (
                  <div className="mb-2 rounded-[7px] bg-white/95 border border-[var(--border)] p-1.5 inline-flex">
                    <img
                      src={m.referenceImage}
                      alt="Reference"
                      className="max-h-24 max-w-[180px] object-contain rounded-[4px]"
                    />
                  </div>
                )}
                <div>{m.text}</div>
                {m.svg && (
                  <div className="mt-2.5">
                    <VectorPreview
                      svg={m.svg}
                      title={m.text}
                      photoDataUrl={m.photoDataUrl}
                      compact
                    />
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="rounded-[10px] px-3 py-2.5 bg-[var(--card)] border border-[var(--border)] text-[var(--muted-foreground)] mr-3 flex items-center gap-2 text-[12.5px]">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span>
                  {model === 'f13-espresso'
                    ? `Drawing SVG with F13 Espresso… ${elapsedSec}s`
                    : 'Thinking…'}
                </span>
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
        onDragOver={(e) => {
          if (model !== 'f13-espresso') return;
          e.preventDefault();
          if (!isDraggingImage) setIsDraggingImage(true);
        }}
        onDragLeave={() => setIsDraggingImage(false)}
        onDrop={(e) => {
          if (model !== 'f13-espresso') return;
          e.preventDefault();
          setIsDraggingImage(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void attachImageFile(file);
        }}
        className={`p-3 pt-2 shrink-0 space-y-2 transition-colors ${
          isDraggingImage ? 'bg-[var(--card)]/80 ring-1 ring-inset ring-[#8b96fd]/50' : ''
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void attachImageFile(file);
          }}
        />

        {model === 'f13-espresso' && (
          <div className="flex items-center gap-1.5 flex-wrap text-[11.5px]">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className={`h-6 px-2 rounded-[6px] border flex items-center gap-1 transition-colors cursor-pointer ${
                referenceImage
                  ? 'bg-[var(--secondary)] border-[var(--input)] text-[var(--foreground)]'
                  : 'bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
              title="Upload a PNG, JPEG, or WebP (max 5 MB) to draw as SVG"
            >
              <ImagePlus className="w-3 h-3" />
              <span>PNG → SVG</span>
            </button>

            <button
              type="button"
              onClick={() => setLabels((v) => !v)}
              className={`h-6 px-2 rounded-[6px] border flex items-center gap-1 transition-colors cursor-pointer ${
                labels
                  ? 'bg-[var(--secondary)] border-[var(--input)] text-[var(--foreground)]'
                  : 'bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
              title="Name each part of a drawing"
            >
              <Tag className="w-3 h-3" />
              <span>Labels</span>
            </button>

            {labels && (
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                aria-label="Label language"
                className="h-6 px-1.5 rounded-[6px] bg-[var(--card)] border border-[var(--input)] text-[var(--foreground)] text-[11.5px] outline-none cursor-pointer"
              >
                {F13_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code} className="bg-[var(--card)]">
                    {lang.label}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setPhoto((v) => !v)}
              className={`h-6 px-2 rounded-[6px] border flex items-center gap-1 transition-colors cursor-pointer ${
                photo
                  ? 'bg-[var(--secondary)] border-[var(--input)] text-[var(--foreground)]'
                  : 'bg-[var(--card)] border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
              title="Also return a matching reference PNG alongside the SVG"
            >
              <ImageIcon className="w-3 h-3" />
              <span>Photo</span>
            </button>
          </div>
        )}

        {model === 'f13-espresso' && brandRefImages.length > 0 && !referenceImage && (
          <div className="space-y-1">
            <div className="text-[10.5px] font-medium text-[var(--muted-foreground)]">
              Brand visuals · click to use as F13 reference
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {brandRefImages.map((img, i) => (
                <button
                  key={`${img.name}-${i}`}
                  type="button"
                  title={`Use "${img.name}" as F13 reference`}
                  onClick={() => {
                    setUploadError(null);
                    setReferenceImage(img);
                  }}
                  className="w-10 h-10 rounded-[7px] shrink-0 overflow-hidden border border-[var(--input)] hover:border-[var(--primary)] bg-white/95 p-0.5 transition-colors cursor-pointer"
                >
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    className="w-full h-full object-cover rounded-[5px]"
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        {model === 'f13-espresso' && referenceImage && (
          <div className="flex items-center gap-2 p-1.5 rounded-[9px] bg-[var(--card)] border border-[var(--input)]">
            <img
              src={referenceImage.dataUrl}
              alt={referenceImage.name}
              className="w-9 h-9 rounded-[5px] object-contain bg-white p-0.5 shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[12px] text-[var(--foreground)] truncate">{referenceImage.name}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">
                {(referenceImage.bytes / 1024).toFixed(0)} KB · Reference image → SVG
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReferenceImage(null)}
              title="Remove image"
              className="p-1 rounded-[6px] text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {uploadError && (
          <div className="text-[11.5px] text-[#ff6568] px-1">{uploadError}</div>
        )}

        <div className="bg-[var(--card)] border border-[var(--input)] focus-within:border-[var(--primary)] rounded-[12px] px-3.5 py-2 flex items-center gap-2 transition-colors">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              if (model !== 'f13-espresso') return;
              const file = Array.from(e.clipboardData.items)
                .find((item) => item.type.startsWith('image/'))
                ?.getAsFile();
              if (file) {
                e.preventDefault();
                void attachImageFile(file);
              }
            }}
            placeholder={
              model === 'f13-espresso'
                ? referenceImage
                  ? 'Optional name (e.g. my watering can) or press Enter…'
                  : 'Describe an SVG or drop/paste a PNG…'
                : 'Ask anything...'
            }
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
