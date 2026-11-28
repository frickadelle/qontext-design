import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  FileCode2,
  FileImage,
  FileText,
  KeyRound,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { ONBOARDING_TRACKS } from '../../data/onboardingPresets';
import {
  fetchGeminiStatus,
  getGeminiApiKey,
  hasEnvGeminiKey,
  setStoredGeminiApiKey,
} from '../../lib/gemini';
import { readFileAsOnboardingAsset } from '../../lib/onboardingAgent';
import type { OnboardingTrack, UploadedOnboardingAsset } from '../../types/brandSystem';
import { QButton } from '../QButton';

interface OnboardingIntakeProps {
  track: OnboardingTrack;
  onSelectTrack: (track: OnboardingTrack) => void;
  brandName: string;
  onChangeBrandName: (val: string) => void;
  urls: string;
  onChangeUrls: (val: string) => void;
  promptNotes: string;
  onChangePromptNotes: (val: string) => void;
  uploads: UploadedOnboardingAsset[];
  onAddUploads: (items: UploadedOnboardingAsset[]) => void;
  onRemoveUpload: (id: string) => void;
  isRunning: boolean;
  error: string | null;
  onRunAgent: () => void;
  onBack: () => void;
}

export function OnboardingIntake({
  track,
  onSelectTrack,
  brandName,
  onChangeBrandName,
  urls,
  onChangeUrls,
  promptNotes,
  onChangePromptNotes,
  uploads,
  onAddUploads,
  onRemoveUpload,
  isRunning,
  error,
  onRunAgent,
  onBack,
}: OnboardingIntakeProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [serverGeminiReady, setServerGeminiReady] = useState(false);
  const [keyDraft, setKeyDraft] = useState(() => (hasEnvGeminiKey() ? '' : getGeminiApiKey()));

  useEffect(() => {
    let active = true;
    void fetchGeminiStatus().then((status) => {
      if (active && status.configured) setServerGeminiReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const envKeyPresent = hasEnvGeminiKey() || serverGeminiReady;
  const hasAnyKey = envKeyPresent || Boolean(getGeminiApiKey());
  const activeTrack = ONBOARDING_TRACKS.find((t) => t.id === track) ?? ONBOARDING_TRACKS[0];

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    const added: UploadedOnboardingAsset[] = [];
    for (const file of Array.from(fileList)) {
      try {
        added.push(await readFileAsOnboardingAsset(file));
      } catch (err) {
        setUploadError(err instanceof Error ? err.message : `Could not read ${file.name}`);
      }
    }
    if (added.length > 0) onAddUploads(added);
  };

  return (
    <div className="flex-1 overflow-y-auto px-8 py-8 bg-[#141415]">
      <div className="max-w-[640px] mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onBack}
            className="h-8 inline-flex items-center gap-2 text-[14px] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
            <span>Back</span>
          </button>

          {envKeyPresent ? (
            <span className="h-8 inline-flex items-center gap-2 text-[12px] text-[#85858b]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
              <span>Extractor and Gemini ready</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowKeyInput((v) => !v)}
              className="h-8 inline-flex items-center gap-2 text-[12px] px-3 rounded-[8px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] text-[#a1a1a6] hover:text-[#ededed] transition-colors cursor-pointer"
            >
              <KeyRound className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
              <span className={`w-1.5 h-1.5 rounded-full ${hasAnyKey ? 'bg-[#4cc38a]' : 'bg-[#e5a93c]'}`} />
              <span>{hasAnyKey ? 'Key saved' : 'Add API key'}</span>
            </button>
          )}
        </div>

        {showKeyInput && !envKeyPresent && (
          <div className="flex items-center gap-2 rounded-[12px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] p-3">
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder="Gemini API key"
              className="flex-1 h-8 px-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.12)] text-[13px] text-[#ededed] placeholder:text-[#85858b] outline-none"
            />
            <QButton
              variant="primary"
              size="sm"
              onClick={() => {
                setStoredGeminiApiKey(keyDraft);
                setShowKeyInput(false);
              }}
            >
              Save
            </QButton>
          </div>
        )}

        <header className="space-y-1">
          <h1 className="text-[24px] leading-[28px] font-medium text-[#ededed]">
            Import brand context
          </h1>
          <p className="text-[14px] text-[#a1a1a6]">
            Paste a live website URL, upload guidelines, or describe your brand intent
          </p>
        </header>

        <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px] bg-[#19191b] border border-[rgba(237,237,237,0.08)]">
          {ONBOARDING_TRACKS.map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => onSelectTrack(option.id)}
              className={`h-8 rounded-[6px] text-[13px] transition-colors cursor-pointer ${
                option.id === track
                  ? 'bg-[#232325] text-[#ededed] font-medium'
                  : 'text-[#a1a1a6] hover:text-[#ededed]'
              }`}
            >
              {option.title}
            </button>
          ))}
        </div>

        <div className="rounded-[12px] border border-[rgba(237,237,237,0.08)] bg-[#19191b] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={brandName}
              onChange={(e) => onChangeBrandName(e.target.value)}
              placeholder="Brand name"
              className="h-9 px-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.10)] text-[14px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.24)] transition-colors"
            />
            <input
              type="text"
              value={urls}
              onChange={(e) => onChangeUrls(e.target.value)}
              placeholder="Website URL (e.g. https://finn.com)"
              className="h-9 px-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.10)] text-[14px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.24)] transition-colors"
            />
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`rounded-[8px] border border-dashed py-8 px-4 text-center transition-colors cursor-pointer ${
              isDragging
                ? 'border-[rgba(237,237,237,0.35)] bg-[#232325]'
                : 'border-[rgba(237,237,237,0.12)] bg-[#141415] hover:border-[rgba(237,237,237,0.22)]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                void handleFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <Upload className="w-4 h-4 text-[#85858b] mx-auto mb-2" strokeWidth={1.5} />
            <div className="text-[14px] text-[#ededed]">{activeTrack.hint}</div>
            <div className="text-[12px] text-[#85858b] mt-1">
              PDF up to 50 MB, PNG, JPG, SVG, Markdown, CSS or JSON
            </div>
          </div>

          {uploadError && (
            <div className="text-[13px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
              {uploadError}
            </div>
          )}

          {uploads.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {uploads.map((item) => (
                <span
                  key={item.id}
                  className="h-8 inline-flex items-center gap-2 rounded-[6px] border border-[rgba(237,237,237,0.08)] bg-[#141415] px-2.5 text-[12px] text-[#ededed]"
                >
                  {item.mimeType.includes('pdf') ? (
                    <FileText className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
                  ) : item.kind === 'text' ? (
                    <FileCode2 className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
                  ) : (
                    <FileImage className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
                  )}
                  <span className="max-w-[180px] truncate">{item.name}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveUpload(item.id)}
                    className="text-[#85858b] hover:text-[#ededed] cursor-pointer"
                  >
                    <X className="w-4 h-4" strokeWidth={1.5} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <textarea
            rows={3}
            value={promptNotes}
            onChange={(e) => onChangePromptNotes(e.target.value)}
            placeholder={activeTrack.placeholder}
            className="w-full p-3 rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.10)] text-[14px] text-[#ededed] placeholder:text-[#85858b] outline-none focus:border-[rgba(237,237,237,0.24)] resize-none leading-[1.5]"
          />

          {error && (
            <div className="text-[13px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <QButton
              variant="primary"
              disabled={isRunning || (!uploads.length && !promptNotes.trim() && !urls.trim())}
              onClick={onRunAgent}
            >
              {isRunning && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />}
              <span>{isRunning ? 'Extracting' : 'Extract brand tree'}</span>
            </QButton>
          </div>
        </div>
      </div>
    </div>
  );
}
