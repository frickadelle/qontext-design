import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FileText,
  Frame,
  GripHorizontal,
  Info,
  Layers,
  LayoutGrid,
  MessageCircle,
  Minus,
  PenTool,
  Plus,
  RotateCcw,
  Settings,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type { CanvasNodeKind, DesignBoard, DesignCanvasNode } from '../types';
import { DesignPaletteIcon } from './Icons';
import { QButton } from './QButton';
import { VectorPreview } from './VectorPreview';

interface DesignViewProps {
  boards: DesignBoard[];
  activeBoardId: string;
  onSelectBoard: (id: string) => void;
  onCreateBoard: () => void;
  onUpdateNodes: (
    boardId: string,
    updater: (prev: DesignCanvasNode[]) => DesignCanvasNode[]
  ) => void;
  onOpenContextDoc: () => void;
  chatOpen: boolean;
  onToggleChat: () => void;
  onOpenChat: () => void;
}

const TOKEN_COLORS = [
  { name: 'Sidebar', cssVar: '--sidebar', value: '#0d0d10' },
  { name: 'Background', cssVar: '--background', value: '#111114' },
  { name: 'Popover', cssVar: '--popover', value: '#18181b' },
  { name: 'Secondary', cssVar: '--secondary', value: '#27272a' },
  { name: 'Border', cssVar: '--border', value: 'rgba(255,255,255,0.10)' },
  { name: 'Input Border', cssVar: '--input', value: 'rgba(255,255,255,0.15)' },
  { name: 'Primary', cssVar: '--primary', value: '#412bcf' },
  { name: 'Primary Text', cssVar: '--primary-text', value: '#8b96fd' },
  { name: 'Muted Text', cssVar: '--muted-foreground', value: '#9f9fa9' },
  { name: 'Status Live', cssVar: '--status-live', value: '#00d294' },
  { name: 'Warning', cssVar: '--warning', value: '#f99c00' },
  { name: 'Destructive', cssVar: '--destructive', value: '#ff6568' },
];

const TOOLBAR_ITEMS: {
  kind: CanvasNodeKind;
  label: string;
  icon: typeof Frame;
}[] = [
  { kind: 'artboard', label: 'Artboard', icon: Frame },
  { kind: 'component', label: 'Component', icon: Layers },
  { kind: 'note', label: 'Note', icon: StickyNote },
  { kind: 'context-ref', label: 'Context', icon: FileCode2 },
];

type DragInteraction =
  | {
      type: 'pan';
      startX: number;
      startY: number;
      origPanX: number;
      origPanY: number;
    }
  | {
      type: 'move';
      nodeId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
    }
  | {
      type: 'resize';
      nodeId: string;
      startX: number;
      startY: number;
      origW: number;
      origH: number;
    };

export function DesignView({
  boards,
  activeBoardId,
  onSelectBoard,
  onCreateBoard,
  onUpdateNodes,
  onOpenContextDoc,
  chatOpen,
  onToggleChat,
  onOpenChat,
}: DesignViewProps) {
  const [subMode, setSubMode] = useState<'canvas' | 'system'>('canvas');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dirty, setDirty] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragInteraction | null>(null);
  const zoomRef = useRef(zoom);
  const panRef = useRef(pan);
  const activeBoardIdRef = useRef(activeBoardId);
  const onUpdateNodesRef = useRef(onUpdateNodes);

  zoomRef.current = zoom;
  panRef.current = pan;
  activeBoardIdRef.current = activeBoardId;
  onUpdateNodesRef.current = onUpdateNodes;

  const activeBoard = boards.find((b) => b.id === activeBoardId) ?? boards[0];

  // Global window pointer listeners -> 60fps reliable drag, pan & resize
  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.type === 'pan') {
        setPan({
          x: drag.origPanX + (e.clientX - drag.startX),
          y: drag.origPanY + (e.clientY - drag.startY),
        });
      } else if (drag.type === 'move') {
        const dx = (e.clientX - drag.startX) / zoomRef.current;
        const dy = (e.clientY - drag.startY) / zoomRef.current;
        onUpdateNodesRef.current(activeBoardIdRef.current, (prev) =>
          prev.map((n) =>
            n.id === drag.nodeId
              ? { ...n, x: Math.round(drag.origX + dx), y: Math.round(drag.origY + dy) }
              : n
          )
        );
        setDirty(true);
      } else if (drag.type === 'resize') {
        const dx = (e.clientX - drag.startX) / zoomRef.current;
        const dy = (e.clientY - drag.startY) / zoomRef.current;
        onUpdateNodesRef.current(activeBoardIdRef.current, (prev) =>
          prev.map((n) =>
            n.id === drag.nodeId
              ? {
                  ...n,
                  width: Math.max(220, Math.round(drag.origW + dx)),
                  height: Math.max(120, Math.round(drag.origH + dy)),
                }
              : n
          )
        );
        setDirty(true);
      }
    };

    const handleUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, []);

  // Keyboard shortcuts: Delete selected node, Cmd+S save
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setDirty(false);
        setSavedNotice(true);
        setTimeout(() => setSavedNotice(false), 1600);
        return;
      }
      if (
        (e.key === 'Backspace' || e.key === 'Delete') &&
        selectedNodeId &&
        !editingNodeId &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        onUpdateNodesRef.current(activeBoardIdRef.current, (prev) =>
          prev.filter((n) => n.id !== selectedNodeId)
        );
        setSelectedNodeId(null);
        setDirty(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedNodeId, editingNodeId]);

  const handleCopyToken = (val: string) => {
    navigator.clipboard?.writeText(val);
    setCopiedToken(val);
    setTimeout(() => setCopiedToken(null), 1200);
  };

  const createNodeAt = (kind: CanvasNodeKind, worldX?: number, worldY?: number) => {
    const count = activeBoard.nodes.length;
    const offset = (count % 5) * 28;
    const rect = viewportRef.current?.getBoundingClientRect();
    const defaultX = rect
      ? Math.round((rect.width / 2 - 170 - pan.x) / zoom + offset)
      : 100 + offset;
    const defaultY = rect
      ? Math.round((rect.height / 2 - 105 - pan.y) / zoom + offset)
      : 90 + offset;

    const presets: Record<CanvasNodeKind, Partial<DesignCanvasNode>> = {
      artboard: {
        title: `Artboard ${count + 1}`,
        subtitle: 'Desktop · 1440px',
        tag: 'Artboard',
        width: 360,
        height: 224,
        content:
          'New frame inheriting Qontext surfaces (#111114), hairline borders (rgba(255,255,255,0.1)), and Geist typography.',
        bullets: ['Bound to /baam/brand-system.md', 'Exportable React + Tailwind'],
      },
      component: {
        title: `Component ${count + 1}`,
        subtitle: 'Interactive primitive',
        tag: 'Component',
        width: 310,
        height: 176,
        content: 'Matches Qontext button system: primary inset bevel + outline border.',
      },
      'token-set': {
        title: 'Design Tokens',
        subtitle: 'Extracted from app.qontext.ai',
        tag: 'Tokens',
        width: 290,
        height: 220,
        swatches: [
          { name: 'Sidebar', hex: '#0d0d10' },
          { name: 'Surface', hex: '#111114' },
          { name: 'Secondary', hex: '#27272a' },
          { name: 'Primary', hex: '#412bcf' },
        ],
      },
      note: {
        title: 'Design Note',
        subtitle: 'Double-click to edit',
        tag: 'Note',
        width: 280,
        height: 136,
        content: 'Capture UX decisions, feedback, or open questions directly on the canvas.',
      },
      'context-ref': {
        title: 'Context Reference',
        subtitle: '/baam/brand-system.md',
        tag: 'Context',
        contextPath: '/baam/brand-system.md',
        width: 290,
        height: 148,
        content: 'Live excerpt synced from your Qontext repository.',
      },
      vector: {
        title: 'F13 Vector Frame',
        subtitle: 'F13 Espresso · SVG',
        tag: 'F13 SVG',
        width: 380,
        height: 290,
        content: 'Generate an editable SVG using F13 Espresso in Design chat.',
      },
    };

    const spec = presets[kind];
    const newNode: DesignCanvasNode = {
      id: `node-${Date.now()}`,
      kind,
      title: spec.title ?? 'Frame',
      subtitle: spec.subtitle,
      tag: spec.tag,
      contextPath: spec.contextPath,
      content: spec.content,
      swatches: spec.swatches,
      bullets: spec.bullets,
      x: Math.round(worldX ?? defaultX),
      y: Math.round(worldY ?? defaultY),
      width: spec.width ?? 300,
      height: spec.height ?? 180,
    };

    onUpdateNodes(activeBoard.id, (prev) => [...prev, newNode]);
    setSelectedNodeId(newNode.id);
    setSubMode('canvas');
    setDirty(true);
  };

  const bringToFront = (nodeId: string) => {
    onUpdateNodes(activeBoard.id, (prev) => {
      const idx = prev.findIndex((n) => n.id === nodeId);
      if (idx === -1 || idx === prev.length - 1) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.push(item);
      return copy;
    });
  };

  const handleViewportPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-canvas-node],[data-canvas-control]')) {
      return;
    }
    setSelectedNodeId(null);
    setEditingNodeId(null);
    dragRef.current = {
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    };
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: DesignCanvasNode
  ) => {
    if ((e.target as HTMLElement).closest('button, input, textarea, [data-resize-handle]')) {
      return;
    }
    e.stopPropagation();
    setSelectedNodeId(node.id);
    bringToFront(node.id);
    dragRef.current = {
      type: 'move',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    };
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    node: DesignCanvasNode
  ) => {
    e.stopPropagation();
    setSelectedNodeId(node.id);
    dragRef.current = {
      type: 'resize',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origW: node.width,
      origH: node.height,
    };
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoom((prev) => Math.min(1.8, Math.max(0.45, +(prev * factor).toFixed(3))));
    } else {
      setPan((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    }
  };

  const handleDropOnCanvas = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const kind = e.dataTransfer.getData('application/x-qontext-node') as CanvasNodeKind;
    if (!kind) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return;
    const worldX = (e.clientX - rect.left - pan.x) / zoom - 150;
    const worldY = (e.clientY - rect.top - pan.y) / zoom - 60;
    createNodeAt(kind, worldX, worldY);
  };

  const handleDeleteNode = (nodeId: string) => {
    onUpdateNodes(activeBoard.id, (prev) => prev.filter((n) => n.id !== nodeId));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    setDirty(true);
  };

  const handleDuplicateNode = (node: DesignCanvasNode) => {
    const copy: DesignCanvasNode = {
      ...node,
      id: `node-${Date.now()}`,
      title: `${node.title} (Copy)`,
      x: node.x + 28,
      y: node.y + 28,
    };
    onUpdateNodes(activeBoard.id, (prev) => [...prev, copy]);
    setSelectedNodeId(copy.id);
    setDirty(true);
  };

  const handleEditNodeField = (
    nodeId: string,
    field: 'title' | 'content',
    value: string
  ) => {
    onUpdateNodes(activeBoard.id, (prev) =>
      prev.map((n) => (n.id === nodeId ? { ...n, [field]: value } : n))
    );
    setDirty(true);
  };

  const handleSave = () => {
    setDirty(false);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1600);
  };

  return (
    <div className="flex-1 flex min-w-0 h-full bg-[#111114]">
      {/* Left inner Design navigator (224px, monochrome twin of Context tree pane) */}
      <div className="w-[224px] shrink-0 bg-[#111114] border-r border-white/10 flex flex-col select-none">
        <div className="p-2 pt-2.5 flex-1 overflow-y-auto">
          {/* Pinned Design System row — strictly monochrome like Structure */}
          <button
            type="button"
            onClick={() => setSubMode('system')}
            className={`w-full h-8 px-2.5 rounded-[8px] flex items-center justify-between text-[14px] transition-colors mb-2 cursor-pointer ${
              subMode === 'system'
                ? 'bg-[#27272a] text-[#fafafa] font-medium'
                : 'text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <DesignPaletteIcon className="w-4 h-4 text-[#9f9fa9] shrink-0" />
              <span className="truncate">Design System</span>
            </span>
            <span className="text-[12px] text-[#71717b]">Tokens</span>
          </button>

          {/* Canvases list */}
          <div className="px-2.5 pt-1 pb-1 text-[12px] text-[#71717b]">Canvases</div>
          <div className="space-y-0.5 mb-5">
            {boards.map((board) => {
              const active = subMode === 'canvas' && board.id === activeBoard.id;
              return (
                <button
                  key={board.id}
                  type="button"
                  onClick={() => {
                    onSelectBoard(board.id);
                    setSubMode('canvas');
                    setSelectedNodeId(null);
                  }}
                  className={`w-full h-8 px-2.5 rounded-[8px] flex items-center justify-between gap-2 text-[14px] transition-colors text-left cursor-pointer ${
                    active
                      ? 'bg-[#27272a] text-[#fafafa] font-medium'
                      : 'text-[#d4d4d8] hover:text-[#fafafa] hover:bg-[#27272a]/50'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <LayoutGrid className="w-4 h-4 shrink-0 text-[#9f9fa9]" />
                    <span className="truncate">{board.name}</span>
                  </span>
                  <span className="text-[12px] text-[#71717b] tabular-nums">
                    {board.nodes.length}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Linked Qontext docs */}
          <div className="px-2.5 pb-1 text-[12px] text-[#71717b]">Linked context</div>
          <div className="space-y-0.5">
            {activeBoard.linkedContext.map((path) => (
              <button
                key={path}
                type="button"
                onClick={onOpenContextDoc}
                title="Open in Context"
                className="w-full h-7 px-2.5 rounded-[7px] flex items-center gap-2 text-[12.5px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/50 transition-colors text-left cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-[#71717b] shrink-0" />
                <span className="truncate font-mono-code text-[11.5px]">{path}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Bottom bar matching Context */}
        <div className="p-2.5 flex items-center gap-2">
          <QButton
            variant="outline"
            onClick={() => {
              onCreateBoard();
              setSubMode('canvas');
            }}
            className="flex-1 justify-center"
          >
            <Plus className="w-4 h-4 text-[#d4d4d8]" />
            <span>New canvas</span>
          </QButton>
          <QButton
            variant="outline"
            size="icon"
            onClick={() => setSubMode('system')}
            title="Design system"
          >
            <Settings className="w-4 h-4 text-[#d4d4d8]" />
          </QButton>
        </div>
      </div>

      {/* Main Design Workspace */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#111114] relative">
        {/* Top bar — only ONE purple primary CTA (Save) matching Qontext Structure */}
        <div className="h-12 px-5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-[#111114] z-10">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[14px] font-medium text-[#fafafa] truncate">
              {subMode === 'system' ? 'Design System' : activeBoard.name}
            </span>
            <Info className="w-4 h-4 text-[#9f9fa9] shrink-0" />
          </div>

          {/* Center drag-or-click creation toolbar — strictly monochrome */}
          {subMode === 'canvas' && (
            <div className="flex items-center gap-1 bg-[#18181b] border border-white/10 rounded-[9px] p-1">
              {TOOLBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.kind}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-qontext-node', item.kind);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => createNodeAt(item.kind)}
                    title={`Click or drag onto canvas to add ${item.label}`}
                    className="h-7 px-2.5 rounded-[6px] text-[13px] text-[#d4d4d8] hover:text-[#fafafa] hover:bg-[#27272a] flex items-center gap-1.5 transition-colors cursor-grab active:cursor-grabbing select-none"
                  >
                    <Icon className="w-3.5 h-3.5 text-[#9f9fa9]" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <div className="w-px h-4 bg-white/10 mx-0.5" />
              <button
                type="button"
                onClick={onOpenChat}
                title="Generate an editable SVG on this canvas with F13 Espresso"
                className="h-7 px-2.5 rounded-[6px] text-[13px] text-[#fafafa] hover:bg-[#27272a] flex items-center gap-1.5 transition-colors cursor-pointer select-none"
              >
                <PenTool className="w-3.5 h-3.5 text-[#8b96fd]" />
                <span>F13 SVG</span>
              </button>
            </div>
          )}

          {/* Right actions */}
          <div className="flex items-center gap-2 shrink-0">
            {savedNotice && (
              <span className="text-[12.5px] text-[#00d294]">Saved</span>
            )}

            <QButton
              variant="primary"
              disabled={!dirty}
              onClick={handleSave}
              shortcut={['⌘', 'S']}
            >
              Save
            </QButton>

            <QButton
              variant="ghost"
              size="icon"
              onClick={onToggleChat}
              title="Toggle Design chat"
              className={chatOpen ? 'bg-[#27272a] text-[#fafafa]' : ''}
            >
              <MessageCircle className="w-4 h-4" />
            </QButton>
          </div>
        </div>

        {/* Design System specification view — clean, monochrome, zero vibe-coded purple */}
        {subMode === 'system' ? (
          <div className="flex-1 overflow-y-auto px-12 py-12">
            <div className="max-w-[900px] mx-auto space-y-10">
              <div>
                <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#fafafa]">
                  Design System
                </h1>
                <p className="text-[14px] text-[#9f9fa9] mt-1.5 max-w-[600px]">
                  Tokens, typography, and component primitives extracted from Qontext.
                  Click any token to copy its value.
                </p>
              </div>

              {/* Color Tokens */}
              <section>
                <h2 className="text-[15px] font-semibold text-[#fafafa] mb-3.5">
                  Color tokens
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                  {TOKEN_COLORS.map((c) => (
                    <button
                      key={c.cssVar}
                      type="button"
                      onClick={() => handleCopyToken(c.value)}
                      className="rounded-[12px] border border-white/10 bg-[#111114] hover:border-white/20 p-3 text-left transition-colors group cursor-pointer"
                    >
                      <div
                        className="h-10 rounded-[7px] border border-white/10 mb-2.5"
                        style={{ backgroundColor: c.value }}
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-medium text-[#fafafa] truncate">
                          {c.name}
                        </span>
                        {copiedToken === c.value ? (
                          <Check className="w-3.5 h-3.5 text-[#00d294] shrink-0" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-[#71717b] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        )}
                      </div>
                      <div className="font-mono-code text-[11.5px] text-[#9f9fa9] truncate mt-0.5">
                        {c.value}
                      </div>
                      <div className="font-mono-code text-[11px] text-[#71717b] truncate">
                        {c.cssVar}
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {/* Typography */}
              <section className="rounded-[14px] border border-white/10 bg-[#111114] p-6">
                <h2 className="text-[15px] font-semibold text-[#fafafa] mb-4">
                  Typography
                </h2>
                <div className="divide-y divide-white/[0.07]">
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <span className="text-[24px] font-semibold tracking-[-0.025em] text-[#fafafa]">
                      Page Heading · Geist 24px
                    </span>
                    <span className="font-mono-code text-[12px] text-[#71717b]">
                      600 · -0.025em
                    </span>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <span className="text-[16px] font-semibold text-[#fafafa]">
                      Section Heading · Geist 16px
                    </span>
                    <span className="font-mono-code text-[12px] text-[#71717b]">
                      600 · normal
                    </span>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <span className="text-[14px] text-[#d4d4d8]">
                      Body & Navigation · Geist 14px
                    </span>
                    <span className="font-mono-code text-[12px] text-[#71717b]">
                      400 / 500 · 1.5
                    </span>
                  </div>
                  <div className="py-3 flex items-baseline justify-between gap-4">
                    <span className="font-mono-code text-[13px] text-[#9f9fa9]">
                      Code & Tokens · Geist Mono 13px
                    </span>
                    <span className="font-mono-code text-[12px] text-[#71717b]">
                      400 · mono
                    </span>
                  </div>
                </div>
              </section>

              {/* Button system */}
              <section className="rounded-[14px] border border-white/10 bg-[#111114] p-6">
                <h2 className="text-[15px] font-semibold text-[#fafafa] mb-1">
                  Buttons
                </h2>
                <p className="text-[13.5px] text-[#9f9fa9] mb-5">
                  32px default height, 8px radius, subtle 1px top inset highlight on primary
                  actions, and 15% white border on outline controls.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <QButton variant="primary">
                    <Plus className="w-4 h-4" />
                    <span>Connect data source</span>
                  </QButton>
                  <QButton variant="primary" shortcut={['⌘', 'S']}>
                    Save
                  </QButton>
                  <QButton variant="primary" disabled shortcut={['⌘', 'S']}>
                    Save
                  </QButton>
                  <QButton variant="outline">
                    <Plus className="w-4 h-4 text-[#d4d4d8]" />
                    <span>New file or folder</span>
                  </QButton>
                  <QButton variant="ghost">Ghost action</QButton>
                  <QButton variant="outline" size="icon" title="Settings">
                    <Settings className="w-4 h-4 text-[#d4d4d8]" />
                  </QButton>
                </div>
              </section>
            </div>
          </div>
        ) : (
          /* Interactive Pan / Zoom / Drag-and-Drop / Resize Canvas */
          <div
            ref={viewportRef}
            onPointerDown={handleViewportPointerDown}
            onWheel={handleWheel}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              if (!isDragOver) setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDropOnCanvas}
            className={`flex-1 relative overflow-hidden q-canvas-grid cursor-grab active:cursor-grabbing select-none ${
              isDragOver ? 'ring-1 ring-inset ring-white/25' : ''
            }`}
          >
            {/* World transform layer — pointer-events-none on container so background pan always works */}
            <div
              className="absolute top-0 left-0 origin-top-left pointer-events-none"
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
              }}
            >
              {activeBoard.nodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                const isEditing = editingNodeId === node.id;
                return (
                  <div
                    key={node.id}
                    data-canvas-node
                    onPointerDown={(e) => handleNodePointerDown(e, node)}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setSelectedNodeId(node.id);
                      setEditingNodeId(node.id);
                    }}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: node.width,
                      minHeight: node.height,
                    }}
                    className={`pointer-events-auto absolute rounded-[12px] bg-[#141418] border flex flex-col transition-shadow cursor-grab active:cursor-grabbing ${
                      isSelected
                        ? 'border-white/40 shadow-[0_0_0_1px_rgba(255,255,255,0.18),0_18px_36px_rgba(0,0,0,0.55)]'
                        : 'border-white/10 hover:border-white/20 shadow-[0_8px_24px_rgba(0,0,0,0.38)]'
                    }`}
                  >
                    {/* Card header */}
                    <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <GripHorizontal className="w-3.5 h-3.5 text-[#71717b] shrink-0" />
                        <div className="min-w-0 flex-1">
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={node.title}
                              onChange={(e) =>
                                handleEditNodeField(node.id, 'title', e.target.value)
                              }
                              onBlur={() => setEditingNodeId(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') {
                                  setEditingNodeId(null);
                                }
                              }}
                              className="w-full bg-[#18181b] border border-white/20 rounded px-1.5 py-0.5 text-[13px] font-semibold text-[#fafafa] outline-none"
                            />
                          ) : (
                            <div className="text-[13.5px] font-medium text-[#fafafa] truncate">
                              {node.title}
                            </div>
                          )}
                          {node.subtitle && (
                            <div className="text-[11.5px] text-[#9f9fa9] truncate">
                              {node.subtitle}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {node.tag && (
                          <span className="text-[11px] font-medium px-1.5 py-[1px] rounded-[5px] bg-[#27272a]/80 border border-white/10 text-[#9f9fa9]">
                            {node.tag}
                          </span>
                        )}
                        {isSelected && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDuplicateNode(node)}
                              title="Duplicate"
                              className="p-1 rounded-[6px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteNode(node.id)}
                              title="Delete"
                              className="p-1 rounded-[6px] text-[#9f9fa9] hover:text-[#ff6568] hover:bg-[#27272a] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Card body */}
                    <div className="p-3.5 flex-1 flex flex-col gap-2.5">
                      {node.kind === 'token-set' && node.swatches && (
                        <div className="grid grid-cols-2 gap-2">
                          {node.swatches.map((s) => (
                            <button
                              key={s.name}
                              type="button"
                              onClick={() => handleCopyToken(s.hex)}
                              className="flex items-center gap-2 p-1.5 rounded-[8px] bg-[#111114] border border-white/10 hover:border-white/20 text-left cursor-pointer"
                            >
                              <span
                                className="w-5 h-5 rounded-[5px] border border-white/15 shrink-0"
                                style={{ backgroundColor: s.hex }}
                              />
                              <span className="min-w-0">
                                <span className="block text-[12px] font-medium text-[#fafafa] truncate">
                                  {s.name}
                                </span>
                                <span className="block font-mono-code text-[10.5px] text-[#9f9fa9]">
                                  {copiedToken === s.hex ? 'Copied' : s.hex}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {node.kind === 'artboard' && (
                        <div className="rounded-[9px] bg-[#0d0d10] border border-white/10 p-3 flex-1">
                          <div className="flex items-center gap-1.5 mb-2.5">
                            <span className="w-2 h-2 rounded-full bg-white/15" />
                            <span className="w-2 h-2 rounded-full bg-white/15" />
                            <span className="w-2 h-2 rounded-full bg-white/15" />
                            <span className="ml-2 h-2 w-24 rounded bg-white/[0.07]" />
                          </div>
                          {isEditing ? (
                            <textarea
                              value={node.content ?? ''}
                              onChange={(e) =>
                                handleEditNodeField(node.id, 'content', e.target.value)
                              }
                              className="w-full min-h-[72px] bg-[#18181b] border border-white/15 rounded p-1.5 text-[12.5px] text-[#d4d4d8] outline-none resize-none"
                            />
                          ) : (
                            <p className="text-[12.5px] text-[#d4d4d8] leading-relaxed mb-2.5">
                              {node.content}
                            </p>
                          )}
                          {node.bullets && (
                            <ul className="space-y-1 text-[12px] text-[#9f9fa9]">
                              {node.bullets.map((b) => (
                                <li key={b} className="flex items-center gap-1.5">
                                  <span className="w-1 h-1 rounded-full bg-[#9f9fa9]" />
                                  <span>{b}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      {node.kind === 'component' && (
                        <div className="space-y-3">
                          <p className="text-[12.5px] text-[#9f9fa9] leading-relaxed">
                            {node.content}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="q-btn-primary inline-flex items-center h-7 px-2.5 text-[12px] font-medium">
                              Primary
                            </span>
                            <span className="q-btn-outline inline-flex items-center h-7 px-2.5 text-[12px] font-medium">
                              Outline
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-[6px] bg-[#05df72]/12 border border-[#05df72]/20 text-[#74c98e] text-[11.5px]">
                              Synced
                            </span>
                          </div>
                        </div>
                      )}

                      {node.kind === 'context-ref' && (
                        <div className="space-y-2">
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#18181b] border border-white/10 text-[#d4d4d8] font-mono-code text-[11px]">
                            <FileText className="w-3 h-3 text-[#9f9fa9]" />
                            <span>{node.contextPath ?? '/baam/brand-system.md'}</span>
                          </div>
                          <p className="text-[12.5px] text-[#d4d4d8] leading-relaxed">
                            {node.content}
                          </p>
                        </div>
                      )}

                      {node.kind === 'vector' &&
                        (node.svg ? (
                          <VectorPreview
                            svg={node.svg}
                            title={node.title}
                            photoDataUrl={node.photoDataUrl}
                          />
                        ) : (
                          <p className="text-[12.5px] text-[#9f9fa9] leading-relaxed">
                            {node.content ?? 'Open Design chat to generate a vector SVG with F13 Espresso.'}
                          </p>
                        ))}

                      {node.kind === 'note' &&
                        (isEditing ? (
                          <textarea
                            value={node.content ?? ''}
                            onChange={(e) =>
                              handleEditNodeField(node.id, 'content', e.target.value)
                            }
                            className="w-full min-h-[72px] bg-[#18181b] border border-white/15 rounded p-1.5 text-[12.5px] text-[#d4d4d8] outline-none resize-none"
                          />
                        ) : (
                          <p className="text-[12.5px] text-[#d4d4d8] leading-relaxed">
                            {node.content}
                          </p>
                        ))}
                    </div>

                    {/* Bottom-right resize handle */}
                    <div
                      data-resize-handle
                      onPointerDown={(e) => handleResizePointerDown(e, node)}
                      title="Drag to resize"
                      className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize flex items-end justify-end p-1 opacity-40 hover:opacity-100"
                    >
                      <span className="w-1.5 h-1.5 border-r border-b border-[#9f9fa9]" />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom-left zoom controls */}
            <div
              data-canvas-control
              className="absolute bottom-4 left-4 flex items-center gap-0.5 bg-[#18181b]/95 backdrop-blur border border-white/10 rounded-[9px] p-1 shadow-lg z-30"
            >
              <QButton
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.max(0.45, +(z - 0.1).toFixed(2)))}
                title="Zoom out"
              >
                <Minus className="w-3.5 h-3.5" />
              </QButton>
              <span className="px-1.5 text-[12px] tabular-nums text-[#d4d4d8] min-w-[44px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <QButton
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.min(1.8, +(z + 0.1).toFixed(2)))}
                title="Zoom in"
              >
                <Plus className="w-3.5 h-3.5" />
              </QButton>
              <div className="w-px h-4 bg-white/10 mx-0.5" />
              <QButton
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                }}
                title="Reset view"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </QButton>
            </div>

            {/* Bottom-right interaction hint */}
            <div
              data-canvas-control
              className="absolute bottom-4 right-4 px-2.5 py-1.5 rounded-[8px] bg-[#18181b]/85 border border-white/10 text-[12px] text-[#9f9fa9] pointer-events-none z-30"
            >
              Drag cards or toolbar blocks · Double-click to edit · Drag canvas to pan
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
