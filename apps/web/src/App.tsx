import { Suspense, useEffect, useState } from 'react';
import { Sidebar } from './components/Sidebar';
import { ContextView } from './components/ContextView';
import { ChangesView } from './components/ChangesView';
import { SourcesView } from './components/SourcesView';
import { ClientsView } from './components/ClientsView';
import { BillingView } from './components/BillingView';
import { DesignView } from './components/DesignView';
import { ChatPanel } from './components/ChatPanel';
import { InsetPanel } from './components/PageShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { fetchBrandList, type BrandSummaryItem } from './lib/brandApi';
import { lazyWithRetry } from './lib/lazyWithRetry';

const AnalyticsView = lazyWithRetry(() => import('./components/AnalyticsView'), 'analytics');
import {
  INITIAL_API_KEYS,
  INITIAL_CONTEXT_TREE,
  INITIAL_SOURCES,
} from './data/mockWorkspace';
import type { ContextNode, NavSection } from './types';

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('design');
  const [workspaceId, setWorkspaceId] = useState<string>('finn');
  const [brands, setBrands] = useState<BrandSummaryItem[]>([
    {
      id: 'finn',
      brandName: 'FINN',
      tagline: 'Einfach Auto fahren',
      updatedAt: '',
      completenessScore: 86,
      sourceSummary: '',
    },
  ]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const loadBrands = () => {
      void fetchBrandList().then((items) => {
        if (!active || items.length === 0) return;
        setBrands(items);
      });
    };
    loadBrands();
    const onUpdated = () => loadBrands();
    window.addEventListener('qontext:brand-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('qontext:brand-updated', onUpdated);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e: MediaQueryListEvent) => setSidebarCollapsed(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [contextTree, setContextTree] = useState<ContextNode[]>(INITIAL_CONTEXT_TREE);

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

  const handlePublishBrandToContext = (fileName: string, content: string) => {
    setContextTree((prev) => {
      const folderId = 'folder-design-system';
      const existingFolder = prev.find((f) => f.id === folderId);
      if (!existingFolder) {
        return [
          {
            id: folderId,
            name: 'design-system',
            type: 'folder',
            children: [
              {
                id: `doc-brand-${Date.now()}`,
                name: fileName,
                type: 'file',
                updatedAt: 'Synced just now',
                content,
              },
            ],
          },
          ...prev,
        ];
      }
      return prev.map((folder) => {
        if (folder.id !== folderId) return folder;
        const children = folder.children ?? [];
        const hasFile = children.some((f) => f.name === fileName);
        return {
          ...folder,
          children: hasFile
            ? children.map((f) =>
                f.name === fileName ? { ...f, content, updatedAt: 'Synced just now' } : f
              )
            : [
                ...children,
                {
                  id: `doc-brand-${Date.now()}`,
                  name: fileName,
                  type: 'file',
                  updatedAt: 'Synced just now',
                  content,
                },
              ],
        };
      });
    });
  };

  const showChat =
    chatOpen &&
    (activeSection === 'design' || activeSection === 'context' || activeSection === 'changes');

  return (
    /* Outer Qontext #0f0f10 shell hosting the borderless sidebar + floating inset #141415 boxes */
    <div className="h-screen w-screen overflow-hidden bg-[#0f0f10] text-[#ededed] flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        workspaceId={workspaceId}
        brands={brands}
        onSelectWorkspace={setWorkspaceId}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
      />

      <main className="flex-1 flex min-w-0 h-full p-2 pl-0 gap-2 bg-[#0f0f10] overflow-hidden">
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
              workspaceId={workspaceId}
              chatOpen={chatOpen}
              onToggleChat={() => setChatOpen((o) => !o)}
            />
          )}

          {activeSection === 'sources' && <SourcesView sources={INITIAL_SOURCES} />}

          {activeSection === 'clients' && <ClientsView apiKeys={INITIAL_API_KEYS} />}

          {activeSection === 'billing' && <BillingView />}

          {activeSection === 'analytics' && (
            <ErrorBoundary resetKey={`${activeSection}:${workspaceId}`} label="Analytics">
              <Suspense
                fallback={
                  <div className="flex-1 h-full flex items-center justify-center bg-[#141415] text-[13px] text-[#85858b]">
                    Loading analytics…
                  </div>
                }
              >
                <AnalyticsView workspaceId={workspaceId} />
              </Suspense>
            </ErrorBoundary>
          )}

          {activeSection === 'design' && (
            <DesignView
              workspaceId={workspaceId}
              onPublishBrandToContext={handlePublishBrandToContext}
              onSelectWorkspace={setWorkspaceId}
              onOpenStudio={() => setChatOpen((o) => !o)}
              onOpenChanges={() => setActiveSection('changes')}
            />
          )}
        </InsetPanel>

        {/* Secondary floating inset paper surface for Chat & F13 Vector Studio */}
        {showChat && (
          <InsetPanel className="w-[356px] shrink-0">
            <ChatPanel
              mode={activeSection === 'design' ? 'design' : 'context'}
              workspaceId={workspaceId}
              contextTree={contextTree}
              onClose={() => setChatOpen(false)}
            />
          </InsetPanel>
        )}
      </main>
    </div>
  );
}

export default App;
