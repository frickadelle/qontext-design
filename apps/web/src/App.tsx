import { Suspense, useCallback, useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Sidebar } from './components/Sidebar';
import { ContextView } from './components/ContextView';
import { ChangesView } from './components/ChangesView';
import { SourcesView } from './components/SourcesView';
import { ClientsView } from './components/ClientsView';
import { BillingView } from './components/BillingView';
import { DesignView } from './components/DesignView';
import { InsetPanel } from './components/PageShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { fetchBrandList, type BrandSummary } from './lib/brandApi';
import { fetchAuthMe, logoutSession, type AuthMeResponse } from './lib/authApi';
import { AuthContext } from './lib/authContext';
import { DEFAULT_FINN_SUMMARY, mergeAndSortBrandExtracts } from './lib/brandCatalog';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { AuthGate } from './components/AuthGate';

const AnalyticsView = lazyWithRetry(() => import('./components/AnalyticsView'), 'analytics');
const ChatPanel = lazyWithRetry(() => import('./components/ChatPanel'), 'chat');
import {
  INITIAL_API_KEYS,
  INITIAL_CONTEXT_TREE,
  INITIAL_SOURCES,
} from './data/mockWorkspace';
import type { ContextNode, NavSection } from './types';

const VALID_NAV_SECTIONS: readonly NavSection[] = [
  'design',
  'changes',
  'context',
  'analytics',
  'clients',
  'sources',
  'billing',
];

function readInitialSection(): NavSection {
  if (typeof window === 'undefined') return 'design';
  try {
    const param = new URLSearchParams(window.location.search).get('section')?.trim() as
      | NavSection
      | undefined;
    if (param && VALID_NAV_SECTIONS.includes(param)) return param;
  } catch {
    // Ignore URL errors in restricted frames.
  }
  return 'design';
}

function readInitialWorkspaceId(): string {
  if (typeof window === 'undefined') return 'finn';
  try {
    const param = new URLSearchParams(window.location.search).get('brand')?.trim();
    return param || 'finn';
  } catch {
    return 'finn';
  }
}

export function App() {
  const [activeSection, setActiveSection] = useState<NavSection>(readInitialSection);
  const [designResetKey, setDesignResetKey] = useState(0);
  const [workspaceId, setWorkspaceId] = useState<string>(readInitialWorkspaceId);
  const [brands, setBrands] = useState<BrandSummary[]>([DEFAULT_FINN_SUMMARY]);
  const [brandsLoading, setBrandsLoading] = useState(true);
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    try {
      return localStorage.getItem('qontext-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 1024
  );
  const [chatOpen, setChatOpen] = useState(false);

  const refreshAuth = useCallback(async () => {
    const me = await fetchAuthMe();
    setAuth(me);
    setAuthLoading(false);
    return me;
  }, []);

  const loadBrands = useCallback(async () => {
    const list = await fetchBrandList();
    setBrands(mergeAndSortBrandExtracts(list));
    setBrandsLoading(false);
  }, []);

  useEffect(() => {
    void refreshAuth().then((me) => {
      if (!me.enforced || me.authenticated) {
        void loadBrands();
      } else {
        setBrandsLoading(false);
      }
    });
    if (typeof window === 'undefined') return;
    const onUpdated = () => {
      void loadBrands();
    };
    window.addEventListener('qontext:brand-updated', onUpdated);
    return () => window.removeEventListener('qontext:brand-updated', onUpdated);
  }, [refreshAuth, loadBrands]);

  const handleLogout = useCallback(async () => {
    await logoutSession();
    await refreshAuth();
  }, [refreshAuth]);

  const handleSelectSection = useCallback((nextSection: NavSection) => {
    setActiveSection((prev) => {
      if (prev === 'design' && nextSection === 'design') {
        setDesignResetKey((k) => k + 1);
      }
      return nextSection;
    });
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (nextSection === 'design') {
          url.searchParams.delete('section');
        } else {
          url.searchParams.set('section', nextSection);
          url.searchParams.delete('tab');
        }
        window.history.replaceState({}, '', `${url.pathname}${url.search}`);
      } catch {
        // Ignore history errors in restricted frames.
      }
    }
  }, []);

  const handleSelectWorkspace = useCallback((nextId: string) => {
    const cleanId = nextId.trim() || 'finn';
    setWorkspaceId(cleanId);
    if (typeof window !== 'undefined') {
      try {
        const url = new URL(window.location.href);
        if (cleanId === 'finn') {
          url.searchParams.delete('brand');
        } else {
          url.searchParams.set('brand', cleanId);
        }
        window.history.replaceState({}, '', `${url.pathname}${url.search}`);
      } catch {
        // Ignore history errors in restricted frames.
      }
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('qontext-theme', theme);
    } catch {}
  }, [theme]);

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

  const showChat = chatOpen;
  const activeBrandName = brands.find((b) => b.id === workspaceId)?.brandName;

  if (authLoading) {
    return (
      <div className="h-screen w-screen bg-[var(--sidebar)] text-[var(--muted-foreground)] flex items-center justify-center text-[13.5px]">
        Loading workspace…
      </div>
    );
  }

  if (auth?.enforced && !auth.authenticated) {
    return (
      <AuthGate
        auth={auth}
        onAuthenticated={() => {
          void refreshAuth().then(() => loadBrands());
        }}
      />
    );
  }

  return (
    <AuthContext.Provider
      value={{
        auth,
        personalMcpToken: auth?.personalMcpToken ?? null,
        refreshAuth,
        logout: handleLogout,
      }}
    >
      {/* Outer Qontext shell hosting the borderless sidebar + floating inset paper boxes */}
      <div className="h-screen w-screen overflow-hidden bg-[var(--sidebar)] text-[var(--foreground)] flex">
        <Sidebar
          activeSection={activeSection}
          onSelectSection={handleSelectSection}
          workspaceId={workspaceId}
          onSelectWorkspace={handleSelectWorkspace}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          userName={auth?.user?.displayName ?? null}
          userInitials={auth?.user?.initials ?? null}
          userSubtitle={auth?.user?.phoneMasked ?? null}
          onLogout={handleLogout}
        />

      <main className="flex-1 flex min-w-0 h-full p-2 pl-0 gap-2 bg-[var(--sidebar)] overflow-hidden">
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

          {activeSection === 'clients' && (
            <ClientsView apiKeys={INITIAL_API_KEYS} workspaceId={workspaceId} brands={brands} />
          )}

          {activeSection === 'billing' && <BillingView />}

          {activeSection === 'analytics' && (
            <ErrorBoundary resetKey={`${activeSection}:${workspaceId}`} label="Analytics">
              <Suspense
                fallback={
                  <div className="flex-1 h-full flex items-center justify-center bg-[var(--background)] text-[13px] text-[var(--muted-foreground)]">
                    Loading analytics…
                  </div>
                }
              >
                <AnalyticsView
                  workspaceId={workspaceId}
                  brandName={brands.find((b) => b.id === workspaceId)?.brandName}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {activeSection === 'design' && (
            <DesignView
              workspaceId={workspaceId}
              brands={brands}
              brandsLoading={brandsLoading}
              resetSignal={designResetKey}
              onSelectWorkspace={handleSelectWorkspace}
              onPublishBrandToContext={handlePublishBrandToContext}
            />
          )}
        </InsetPanel>

        {/* Secondary floating inset paper surface for Brand Assistant Chat */}
        {showChat && (
          <InsetPanel className="w-[356px] shrink-0">
            <ErrorBoundary resetKey={`chat:${workspaceId}`} label="Brand Assistant">
              <Suspense
                fallback={
                  <div className="flex-1 h-full flex items-center justify-center bg-[var(--background)] text-[13px] text-[var(--muted-foreground)]">
                    Loading Brand Assistant…
                  </div>
                }
              >
                <ChatPanel
                  mode="context"
                  workspaceId={workspaceId}
                  brandName={activeBrandName}
                  contextTree={contextTree}
                  onClose={() => setChatOpen(false)}
                  onBrandUpdated={() => void loadBrands()}
                />
              </Suspense>
            </ErrorBoundary>
          </InsetPanel>
        )}
      </main>

      {!chatOpen && (
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          aria-label="Open Brand Assistant"
          className="fixed bottom-5 right-5 z-40 h-10 px-3.5 rounded-full bg-[#412bcf] hover:bg-[#4b35dc] text-white text-[13px] font-medium flex items-center gap-2 shadow-lg shadow-black/25 transition-colors cursor-pointer"
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Brand Assistant</span>
        </button>
      )}
    </div>
    </AuthContext.Provider>
  );
}

export default App;
