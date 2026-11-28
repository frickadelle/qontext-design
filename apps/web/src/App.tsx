import { Suspense, lazy, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { ContextView } from './components/ContextView';
import { ChangesView } from './components/ChangesView';
import { SourcesView } from './components/SourcesView';
import { ClientsView } from './components/ClientsView';
import { BillingView } from './components/BillingView';
import { DesignView } from './components/DesignView';
import { ChatPanel } from './components/ChatPanel';
import { InsetPanel } from './components/PageShell';

const AnalyticsView = lazy(() => import('./components/AnalyticsView'));
import {
  INITIAL_API_KEYS,
  INITIAL_CONTEXT_TREE,
  INITIAL_DESIGN_BOARDS,
  INITIAL_SOURCES,
} from './data/mockWorkspace';
import type { ContextNode, DesignBoard, DesignCanvasNode, NavSection } from './types';

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('design');
  const [workspaceId, setWorkspaceId] = useState<string>('finn');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);

  const [contextTree, setContextTree] = useState<ContextNode[]>(INITIAL_CONTEXT_TREE);
  const [boards, setBoards] = useState<DesignBoard[]>(INITIAL_DESIGN_BOARDS);
  const [activeBoardId, setActiveBoardId] = useState<string>(INITIAL_DESIGN_BOARDS[0].id);

  const activeBoard = boards.find((b) => b.id === activeBoardId) ?? boards[0];

  const handleAddContextFile = (folderId: string, fileName: string) => {
    setContextTree((prev) =>
      prev.map((folder) => {
        if (folder.id !== folderId) return folder;
        const newFile: ContextNode = {
          id: `doc-${Date.now()}`,
          name: fileName,
          type: 'file',
          updatedAt: 'Just now',
          content: `# ${fileName.replace(/\.md$/, '')}\n\nWrite workspace context here...\n`,
        };
        return {
          ...folder,
          children: [...(folder.children ?? []), newFile],
        };
      })
    );
  };

  const handleUpdateContextFile = (fileId: string, content: string) => {
    setContextTree((prev) =>
      prev.map((folder) => ({
        ...folder,
        children: folder.children?.map((file) =>
          file.id === fileId ? { ...file, content, updatedAt: 'Edited just now' } : file
        ),
      }))
    );
  };

  const handleCreateBoard = () => {
    const num = boards.length + 1;
    const newBoard: DesignBoard = {
      id: `board-${Date.now()}`,
      name: `Canvas ${num}`,
      description: 'Fresh design workspace canvas.',
      updatedAt: 'Created just now',
      linkedContext: ['/baam/brand-system.md'],
      nodes: [
        {
          id: `node-${Date.now()}`,
          kind: 'artboard',
          title: `Starter Frame · Canvas ${num}`,
          subtitle: 'Grounded in FINN workspace context',
          tag: 'Artboard',
          x: 72,
          y: 72,
          width: 360,
          height: 220,
          content:
            'Drag this frame, drop new blocks from the toolbar, or prompt Design Chat to generate frames.',
          bullets: ['Qontext dark theme tokens applied'],
        },
      ],
    };
    setBoards((prev) => [...prev, newBoard]);
    setActiveBoardId(newBoard.id);
  };

  const handleUpdateBoardNodes = (
    boardId: string,
    updater: (prev: DesignCanvasNode[]) => DesignCanvasNode[]
  ) => {
    setBoards((prev) =>
      prev.map((b) =>
        b.id === boardId
          ? { ...b, nodes: updater(b.nodes), updatedAt: 'Edited just now' }
          : b
      )
    );
  };

  const handleAddGeneratedNode = (spec: Omit<DesignCanvasNode, 'id' | 'x' | 'y'>) => {
    setBoards((prev) =>
      prev.map((b) => {
        if (b.id !== activeBoardId) return b;
        const offset = (b.nodes.length % 5) * 32;
        const generated: DesignCanvasNode = {
          ...spec,
          id: `node-gen-${Date.now()}`,
          x: 110 + offset,
          y: 110 + offset,
        };
        return { ...b, nodes: [...b.nodes, generated], updatedAt: 'Edited just now' };
      })
    );
  };

  const showChat =
    chatOpen &&
    (activeSection === 'context' ||
      activeSection === 'changes' ||
      activeSection === 'design');

  return (
    /* Outer Qontext #0d0d10 shell hosting the borderless sidebar + floating inset #111114 boxes */
    <div className="h-screen w-screen overflow-hidden bg-[#0d0d10] text-[#fafafa] flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        workspaceId={workspaceId}
        onSelectWorkspace={setWorkspaceId}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      <main className="flex-1 flex min-w-0 h-full p-2 pl-0 gap-2 bg-[#0d0d10] overflow-hidden">
        {/* Primary floating inset paper surface */}
        <InsetPanel className="flex-1">
          {activeSection === 'context' && (
            <ContextView
              tree={contextTree}
              onAddFile={handleAddContextFile}
              onUpdateFile={handleUpdateContextFile}
              chatOpen={chatOpen}
              onToggleChat={() => setChatOpen((o) => !o)}
            />
          )}

          {activeSection === 'changes' && (
            <ChangesView
              chatOpen={chatOpen}
              onToggleChat={() => setChatOpen((o) => !o)}
            />
          )}

          {activeSection === 'sources' && <SourcesView sources={INITIAL_SOURCES} />}

          {activeSection === 'clients' && <ClientsView apiKeys={INITIAL_API_KEYS} />}

          {activeSection === 'billing' && <BillingView />}

          {activeSection === 'analytics' && (
            <Suspense
              fallback={
                <div className="flex-1 h-full flex items-center justify-center bg-[#111114] text-[13px] text-[#9f9fa9]">
                  Loading analytics…
                </div>
              }
            >
              <AnalyticsView workspaceId={workspaceId} />
            </Suspense>
          )}

          {activeSection === 'design' && (
            <DesignView
              boards={boards}
              activeBoardId={activeBoardId}
              onSelectBoard={setActiveBoardId}
              onCreateBoard={handleCreateBoard}
              onUpdateNodes={handleUpdateBoardNodes}
              onOpenContextDoc={() => setActiveSection('context')}
              chatOpen={chatOpen}
              onToggleChat={() => setChatOpen((o) => !o)}
            />
          )}
        </InsetPanel>

        {/* Secondary floating inset paper surface for Chat */}
        {showChat && (
          <InsetPanel className="w-[356px] shrink-0">
            <ChatPanel
              mode={activeSection === 'design' ? 'design' : 'context'}
              contextTree={contextTree}
              activeBoard={activeBoard}
              onClose={() => setChatOpen(false)}
              onAddGeneratedNode={
                activeSection === 'design' ? handleAddGeneratedNode : undefined
              }
            />
          </InsetPanel>
        )}
      </main>
    </div>
  );
}

export default App;
