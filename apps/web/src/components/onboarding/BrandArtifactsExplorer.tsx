import { useMemo, useState } from 'react';
import { Copy, Download, FileCode2 } from 'lucide-react';
import {
  buildBrandArtifactGroups,
  type ArtifactGroupId,
  type BrandArtifactFile,
} from '../../lib/brandArtifacts';
import type { BrandSystemProfile } from '../../types/brandSystem';
import { QButton } from '../QButton';
import { ArtifactPreviewBody } from './ArtifactPreviewBody';

interface BrandArtifactsExplorerProps {
  profile: BrandSystemProfile;
  treePath?: string;
  onCopy: (value: string, label: string) => void;
  onPublishFile?: (filename: string, content: string) => void;
}

function downloadArtifact(file: BrandArtifactFile): void {
  const blob = new Blob([file.content], { type: `${file.mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}

export function BrandArtifactsExplorer({
  profile,
  treePath = '/',
  onCopy,
  onPublishFile,
}: BrandArtifactsExplorerProps) {
  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://qontext-core.run.app';

  const groups = useMemo(
    () => buildBrandArtifactGroups(profile, origin, treePath),
    [profile, origin, treePath]
  );

  const [activeGroupId, setActiveGroupId] = useState<ArtifactGroupId>('spec');
  const [selectedFileByGroup, setSelectedFileByGroup] = useState<Record<string, string>>({});
  const [viewMode, setViewMode] = useState<'readable' | 'raw'>('readable');

  const activeGroup = groups.find((g) => g.id === activeGroupId) ?? groups[0];
  const activeFileId = selectedFileByGroup[activeGroup.id] ?? activeGroup.files[0]?.id;
  const activeFile =
    activeGroup.files.find((f) => f.id === activeFileId) ?? activeGroup.files[0];

  const charCount = activeFile.content.length.toLocaleString('en-US');
  const supportsReadable =
    activeFile.mimeType === 'text/markdown' ||
    activeFile.mimeType === 'application/json' ||
    activeFile.filename.endsWith('.json');

  return (
    <section
      id="files"
      aria-labelledby="artifacts-explorer-heading"
      className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] overflow-hidden"
    >
      {/* Top category bar (designlang-inspired, Qontext graphite aesthetic) */}
      <div className="px-5 pt-4 pb-3 border-b border-[rgba(237,237,237,0.08)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="artifacts-explorer-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
            Accessible specs &amp; agent setup
          </h2>
          <p className="text-[12px] leading-[16px] text-[#85858b] mt-0.5">
            {activeFile.description}
          </p>
        </div>

        <div
          className="inline-flex flex-wrap bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[8px] p-[2px] gap-[2px]"
          role="tablist"
          aria-label="Artifact category"
        >
          {groups.map((group) => {
            const selected = group.id === activeGroup.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveGroupId(group.id)}
                className={`px-2.5 py-1 rounded-[6px] text-[12px] leading-[16px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                    : 'text-[#85858b] hover:text-[#ededed]'
                }`}
              >
                <span>{group.label}</span>
                <span className="font-mono-code text-[11px] text-[#85858b] tabular-nums">
                  {group.files.length}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* File sub-tabs + char count + actions */}
      <div className="px-5 py-2.5 bg-[#151517] border-b border-[rgba(237,237,237,0.08)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Files">
          {activeGroup.files.map((file) => {
            const isActive = file.id === activeFile.id;
            return (
              <button
                key={file.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() =>
                  setSelectedFileByGroup((prev) => ({ ...prev, [activeGroup.id]: file.id }))
                }
                className={`px-2.5 py-1 rounded-[6px] font-mono-code text-[12px] leading-[16px] transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#232325] text-[#ededed] border border-[rgba(237,237,237,0.14)]'
                    : 'text-[#85858b] hover:text-[#ededed] border border-transparent'
                }`}
              >
                {file.filename}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {supportsReadable && (
            <div
              className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
              role="group"
              aria-label="Preview format"
            >
              {(['readable', 'raw'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-2 py-0.5 rounded-[4px] text-[11.5px] capitalize transition-colors cursor-pointer ${
                    viewMode === m
                      ? 'bg-[#232325] text-[#ededed]'
                      : 'text-[#85858b] hover:text-[#ededed]'
                  }`}
                >
                  {m === 'readable' ? 'Formatted' : 'Raw'}
                </button>
              ))}
            </div>
          )}
          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
            {charCount} chars
          </span>
          <QButton
            variant="outline"
            size="sm"
            onClick={() => onCopy(activeFile.content, activeFile.filename)}
          >
            <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Copy</span>
          </QButton>
          <QButton
            variant="outline"
            size="sm"
            onClick={() => downloadArtifact(activeFile)}
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Download</span>
          </QButton>
          {onPublishFile && activeFile.mimeType === 'text/markdown' && (
            <QButton
              variant="primary"
              size="sm"
              onClick={() => onPublishFile(activeFile.filename, activeFile.content)}
            >
              <FileCode2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Save to context</span>
            </QButton>
          )}
        </div>
      </div>

      {/* Formatted readable view or syntax-tinted Raw view with inline hex color swatches */}
      <ArtifactPreviewBody file={activeFile} viewMode={viewMode} onCopy={onCopy} />
    </section>
  );
}
