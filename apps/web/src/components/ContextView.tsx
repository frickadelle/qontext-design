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
    <div className="flex-1 flex min-w-0 h-full bg-[#111114]">
      {/* Secondary File Tree Pane (exact 224px width matching screenshot) */}
      <div className="w-[224px] shrink-0 bg-[#111114] border-r border-white/10 flex flex-col select-none">
        <div className="p-2 pt-2.5 flex-1 overflow-y-auto">
          {/* Structure row */}
          <button
            type="button"
            onClick={() => {
              setSelectedMode('structure');
              setSelectedFileId(null);
              setDirty(false);
            }}
            className={`w-full h-8 px-2.5 rounded-[8px] flex items-center justify-between text-[13.5px] transition-colors mb-1 cursor-pointer ${
              selectedMode === 'structure'
                ? 'bg-[#27272a] text-[#fafafa] font-medium'
                : 'text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50'
            }`}
          >
            <span className="flex items-center gap-2">
              <StructureTreeIcon className="w-4 h-4 text-[#9f9fa9]" />
              <span>Structure</span>
            </span>
            <span className="text-[12px] text-[#71717b]">Set up</span>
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
                    className="w-full h-8 px-2.5 rounded-[8px] flex items-center gap-2 text-[13.5px] text-[#d4d4d8] hover:text-[#fafafa] hover:bg-[#27272a]/50 transition-colors text-left cursor-pointer"
                  >
                    {isOpen ? (
                      <FolderOpen className="w-4 h-4 text-[#9f9fa9] shrink-0" />
                    ) : (
                      <Folder className="w-4 h-4 text-[#9f9fa9] shrink-0" />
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
                            className={`w-full h-7 px-2 rounded-[7px] flex items-center gap-2 text-[13.5px] transition-colors text-left cursor-pointer ${
                              isSelected
                                ? 'bg-[#27272a] text-[#fafafa] font-medium'
                                : 'text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50'
                            }`}
                          >
                            <FileText className="w-3.5 h-3.5 text-[#71717b] shrink-0" />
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

        {/* Bottom action bar with exact Qontext outline buttons */}
        <div className="p-2.5 flex items-center gap-2">
          <QButton
            variant="outline"
            onClick={handleQuickNewFile}
            className="flex-1 justify-center"
          >
            <Plus className="w-4 h-4 text-[#d4d4d8]" />
            <span className="truncate">New file or folder</span>
          </QButton>
          <QButton variant="outline" size="icon" title="Storage settings">
            <Settings className="w-4 h-4 text-[#d4d4d8]" />
          </QButton>
        </div>
      </div>

      {/* Main Context Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#111114]">
        {/* Top bar */}
        <div className="h-12 px-5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {selectedMode === 'structure' && (
              <>
                <span className="text-[14px] font-medium text-[#fafafa]">
                  Structure
                </span>
                <Info className="w-4 h-4 text-[#9f9fa9]" />
              </>
            )}
            {selectedMode === 'file' && selectedEntry && (
              <div className="flex items-center gap-1.5 text-[14px] truncate">
                <span className="text-[#9f9fa9]">{selectedEntry.parentName}</span>
                <span className="text-[#71717b]">/</span>
                <span className="text-[#fafafa] font-medium truncate">
                  {selectedEntry.file.name}
                </span>
                {selectedEntry.file.updatedAt && (
                  <span className="ml-2 text-[12px] text-[#71717b]">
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
                  <span className="text-[12.5px] text-[#00d294] mr-1">Saved</span>
                )}
                <QButton variant="ghost" size="icon" title="More actions">
                  <MoreHorizontal className="w-4 h-4" />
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
              className={chatOpen ? 'bg-[#27272a] text-[#fafafa]' : ''}
            >
              <MessageCircle className="w-4 h-4" />
            </QButton>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto">
          {selectedMode === 'none' && (
            <div className="m-auto text-center pb-14 select-none">
              <div className="flex justify-center mb-4">
                <EmptyFilesIllustration className="w-24 h-16" />
              </div>
              <h2 className="text-[15px] font-semibold text-[#fafafa] mb-1">
                No file selected
              </h2>
              <p className="text-[14px] text-[#9f9fa9]">
                Select a file to view its contents.
              </p>
            </div>
          )}

          {selectedMode === 'structure' && (
            <div className="flex-1 px-16 py-8 max-w-[820px] w-full mx-auto">
              <textarea
                value={structureText}
                onChange={(e) => {
                  setStructureText(e.target.value);
                  setDirty(true);
                }}
                placeholder="Describe how files in this folder should be organized — placement rules, naming, what goes where."
                className="w-full h-full min-h-[420px] bg-transparent text-[14px] leading-relaxed text-[#d4d4d8] placeholder:text-[#52525b] outline-none resize-none"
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
                className="w-full h-full min-h-[460px] bg-transparent text-[14px] leading-relaxed text-[#d4d4d8] font-mono-code outline-none resize-none"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
