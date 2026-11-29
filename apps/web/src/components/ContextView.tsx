import { useState } from 'react';
import {
  FileText,
  Folder,
  FolderOpen,
  Info,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Settings,
} from 'lucide-react';
import type { ContextNode } from '../types';
import { EmptyFilesIllustration, StructureTreeIcon } from './Icons';
import { EmptyState, SplitHeader, SplitMain, SplitPane, SplitSidebar } from './PageShell';
import { QButton } from './QButton';

interface ContextViewProps {
  tree: ContextNode[];
  onAddFile: (folderId: string, fileName: string) => void;
  onUpdateFile: (fileId: string, content: string) => void;
  chatOpen: boolean;
  onToggleChat: () => void;
}

export function ContextView({
  tree,
  onAddFile,
  onUpdateFile,
  chatOpen,
  onToggleChat,
}: ContextViewProps) {
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [selectedMode, setSelectedMode] = useState<'none' | 'structure' | 'file'>('none');
  const [selectedFileId, setSelectedFileId] = useState<string | null>(null);
  const [structureText, setStructureText] = useState('');
  const [dirty, setDirty] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const toggleFolder = (id: string) => {
    setExpandedFolders((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const findFile = (
    nodes: ContextNode[],
    id: string | null
  ): { file: ContextNode; parentName: string } | null => {
    if (!id) return null;
    for (const n of nodes) {
      if (n.type === 'folder' && n.children) {
        for (const c of n.children) {
          if (c.id === id) return { file: c, parentName: n.name };
        }
      }
    }
    return null;
  };

  const selectedEntry = findFile(tree, selectedFileId);

  const handleSave = () => {
    setDirty(false);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 1600);
  };

  const handleQuickNewFile = () => {
    const firstFolder = tree[0];
    if (!firstFolder) return;
    const fileName = `note-${Math.floor(Math.random() * 90 + 10)}.md`;
    onAddFile(firstFolder.id, fileName);
    setExpandedFolders((prev) => ({ ...prev, [firstFolder.id]: true }));
  };

  return (
    <SplitPane>
      <SplitSidebar>
        <SplitHeader>
          <span className="text-[13px] font-medium text-[var(--foreground)]">Context</span>
          <span className="font-mono-code text-[12px] text-[var(--muted-foreground)] tabular-nums">
            {tree.length} folders
          </span>
        </SplitHeader>

        <div className="p-2 flex-1 overflow-y-auto">
          {/* Structure row */}
          <button
            type="button"
            onClick={() => {
              setSelectedMode('structure');
              setSelectedFileId(null);
              setDirty(false);
            }}
            className={`w-full h-8 px-2.5 rounded-[8px] flex items-center justify-between text-[13px] transition-colors mb-1 cursor-pointer ${
              selectedMode === 'structure'
                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
            }`}
          >
            <span className="flex items-center gap-2">
              <StructureTreeIcon className="w-4 h-4 text-[var(--muted-foreground)]" />
              <span>Structure</span>
            </span>
            <span className="text-[12px] text-[var(--muted-foreground)]">Set up</span>
          </button>

          {/* Folders */}
          <div className="space-y-0.5">
            {tree.map((folder) => {
              const isOpen = Boolean(expandedFolders[folder.id]);
              return (
                <div key={folder.id}>
                  <button
                    type="button"
                    onClick={() => toggleFolder(folder.id)}
                    className="w-full h-8 px-2.5 rounded-[8px] flex items-center gap-2 text-[13px] text-[var(--ink-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50 transition-colors text-left cursor-pointer"
                  >
                    {isOpen ? (
                      <FolderOpen className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                    ) : (
                      <Folder className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                    )}
                    <span className="truncate">{folder.name}</span>
                  </button>

                  {isOpen && folder.children && (
                    <div className="pl-5 pr-1 py-0.5 space-y-0.5">
                      {folder.children.map((file) => {
                        const isSelected =
                          selectedMode === 'file' && selectedFileId === file.id;
                        return (
                          <button
                            key={file.id}
                            type="button"
                            onClick={() => {
                              setSelectedMode('file');
                              setSelectedFileId(file.id);
                              setDirty(false);
                            }}
                            className={`w-full h-8 px-2 rounded-[8px] flex items-center gap-2 text-[13px] transition-colors text-left cursor-pointer ${
                              isSelected
                                ? 'bg-[var(--secondary)] text-[var(--foreground)] font-medium'
                                : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)]/50'
                            }`}
                          >
                            <FileText className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                            <span className="truncate">{file.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="p-3 border-t border-[var(--border)] flex items-center gap-2">
          <QButton
            variant="outline"
            onClick={handleQuickNewFile}
            className="flex-1 justify-center"
          >
            <Plus className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
            <span className="truncate">New file or folder</span>
          </QButton>
          <QButton variant="outline" size="icon" title="Storage settings">
            <Settings className="w-4 h-4 text-[var(--ink-secondary)]" strokeWidth={1.5} />
          </QButton>
        </div>
      </SplitSidebar>

      <SplitMain>
        <SplitHeader className="px-6">
          <div className="flex items-center gap-2 min-w-0">
            {selectedMode === 'none' && (
              <span className="font-mono-code text-[12px] text-[var(--muted-foreground)]">
                Workspace files and rules
              </span>
            )}
            {selectedMode === 'structure' && (
              <>
                <span className="text-[13px] font-medium text-[var(--foreground)]">
                  Structure
                </span>
                <Info className="w-4 h-4 text-[var(--muted-foreground)]" strokeWidth={1.5} />
              </>
            )}
            {selectedMode === 'file' && selectedEntry && (
              <div className="flex items-center gap-1.5 text-[13px] truncate">
                <span className="text-[var(--muted-foreground)]">{selectedEntry.parentName}</span>
                <span className="text-[var(--muted-foreground)]">/</span>
                <span className="text-[var(--foreground)] font-medium truncate">
                  {selectedEntry.file.name}
                </span>
                {selectedEntry.file.updatedAt && (
                  <span className="ml-2 font-mono-code text-[12px] text-[var(--muted-foreground)]">
                    {selectedEntry.file.updatedAt}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(selectedMode === 'structure' || selectedMode === 'file') && (
              <>
                {savedBanner && (
                  <span className="text-[12px] text-[#4cc38a] mr-1">Saved</span>
                )}
                <QButton variant="ghost" size="icon" title="More actions">
                  <MoreHorizontal className="w-4 h-4" strokeWidth={1.5} />
                </QButton>
                <QButton
                  variant="primary"
                  disabled={!dirty}
                  onClick={handleSave}
                  shortcut={['⌘', 'S']}
                >
                  Save
                </QButton>
              </>
            )}

            <QButton
              variant="ghost"
              size="icon"
              onClick={onToggleChat}
              title="Toggle chat"
              className={chatOpen ? 'bg-[var(--secondary)] text-[var(--foreground)]' : ''}
            >
              <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
            </QButton>
          </div>
        </SplitHeader>

        {/* Body */}
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
          {selectedMode === 'none' && (
            <EmptyState
              illustration={<EmptyFilesIllustration className="w-24 h-16" />}
              title="No file selected"
              description="Select a file to view its contents"
            />
          )}

          {selectedMode === 'structure' && (
            <div className="flex-1 px-16 py-8 max-w-[820px] w-full mx-auto">
              <textarea
                value={structureText}
                onChange={(e) => {
                  setStructureText(e.target.value);
                  setDirty(true);
                }}
                placeholder="Describe how files in this folder should be organized — placement rules, naming, what goes where"
                className="w-full h-full min-h-[420px] bg-transparent text-[14px] leading-relaxed text-[var(--ink-secondary)] placeholder:text-[var(--muted-foreground)] outline-none resize-none"
              />
            </div>
          )}

          {selectedMode === 'file' && selectedEntry && (
            <div className="flex-1 px-16 py-8 max-w-[820px] w-full mx-auto">
              <textarea
                value={selectedEntry.file.content ?? ''}
                onChange={(e) => {
                  onUpdateFile(selectedEntry.file.id, e.target.value);
                  setDirty(true);
                }}
                className="w-full h-full min-h-[460px] bg-transparent text-[14px] leading-relaxed text-[var(--ink-secondary)] font-mono-code outline-none resize-none"
              />
            </div>
          )}
        </div>
      </SplitMain>
    </SplitPane>
  );
}
