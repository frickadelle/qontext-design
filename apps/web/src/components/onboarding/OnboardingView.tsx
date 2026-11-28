import { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  CornerDownLeft,
  Folder,
  FolderOpen,
  Loader2,
  Plus,
} from 'lucide-react';
import { SAMPLE_BRAND_PROFILES } from '../../data/onboardingPresets';
import {
  refineBrandProfileWithGemini,
  runOnboardingExtraction,
} from '../../lib/onboardingAgent';
import {
  flattenTreeNodes,
  searchBrandRag,
  serializeBrandToMarkdown,
  serializeBrandToVertexRagJsonl,
} from '../../lib/onboardingRag';
import type {
  BrandSystemProfile,
  BrandTreeNode,
  OnboardingTrack,
  UploadedOnboardingAsset,
} from '../../types/brandSystem';
import { QButton } from '../QButton';
import { OnboardingIntake } from './OnboardingIntake';

interface OnboardingViewProps {
  onPublishToContext: (fileName: string, markdown: string) => void;
}

export default function OnboardingView({ onPublishToContext }: OnboardingViewProps) {
  const [mode, setMode] = useState<'hub' | 'import'>('hub');
  const [profile, setProfile] = useState<BrandSystemProfile>(
    SAMPLE_BRAND_PROFILES['existing-brand']
  );
  const [selectedPath, setSelectedPath] = useState<string>('/');
  const [logoMode, setLogoMode] = useState<'dark' | 'light'>('dark');
  const [statusText, setStatusText] = useState<string | null>(null);
  const [openCodeId, setOpenCodeId] = useState<string | null>(null);

  // Import state
  const [track, setTrack] = useState<OnboardingTrack>('existing-brand');
  const [brandName, setBrandName] = useState('');
  const [urls, setUrls] = useState('');
  const [promptNotes, setPromptNotes] = useState('');
  const [uploads, setUploads] = useState<UploadedOnboardingAsset[]>([]);

  // Agent state
  const [isRunning, setIsRunning] = useState(false);
  const [isRefining, setIsRefining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refineDraft, setRefineDraft] = useState('');

  const { master, subLayers } = profile;
  const flatNodes = useMemo(() => flattenTreeNodes(profile.contextTree), [profile.contextTree]);
  const selectedNode = flatNodes.find((n) => n.path === selectedPath) ?? flatNodes[0];
  const isRoot = selectedNode.path === '/';

  const activeSub = useMemo(() => {
    if (isRoot) return undefined;
    return subLayers.find(
      (s) => s.treePath === selectedNode.path || selectedNode.path.startsWith(`${s.treePath}/`)
    );
  }, [isRoot, subLayers, selectedNode.path]);

  const scopedAssets = useMemo(
    () =>
      searchBrandRag(profile, {
        query: '',
        treePath: selectedNode.path,
        category: 'all',
      }),
    [profile, selectedNode.path]
  );

  const activeGap = useMemo(
    () =>
      master.gaps.find((g) =>
        isRoot
          ? g.targetPath === '/'
          : g.targetPath === selectedNode.path || selectedNode.path.startsWith(`${g.targetPath}/`)
      ),
    [master.gaps, isRoot, selectedNode.path]
  );

  const flashStatus = (msg: string) => {
    setStatusText(msg);
    setTimeout(() => setStatusText(null), 1600);
  };

  const copyText = (value: string, label: string) => {
    navigator.clipboard?.writeText(value);
    flashStatus(`Copied ${label}`);
  };

  const handleRunImport = async () => {
    setError(null);
    setIsRunning(true);
    try {
      const extracted = await runOnboardingExtraction({
        track,
        brandName,
        urls,
        intentNotes: promptNotes,
        discovery: { touchpoints: [], missingSurfaces: '' },
        uploads,
      });
      setProfile(extracted);
      setSelectedPath('/');
      setMode('hub');
      flashStatus(`Imported ${extracted.master.brandName}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected Gemini error';
      setError(
        msg === 'NO_API_KEY'
          ? 'No Gemini API key found. Add a key above or set VITE_GEMINI_API_KEY'
          : msg
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleRefine = async (instruction: string) => {
    if (!instruction.trim() || isRefining) return;
    setError(null);
    setIsRefining(true);
    try {
      const updated = await refineBrandProfileWithGemini(profile, instruction);
      setProfile(updated);
      setRefineDraft('');
      flashStatus('Updated');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update design system');
    } finally {
      setIsRefining(false);
    }
  };

  const handleSyncToContext = () => {
    const slug =
      master.brandName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'brand';
    onPublishToContext(`${slug}-brand-dna.md`, serializeBrandToMarkdown(profile));
    flashStatus(`Synced /design-system/${slug}-brand-dna.md`);
  };

  if (mode === 'import') {
    return (
      <OnboardingIntake
        track={track}
        onSelectTrack={setTrack}
        brandName={brandName}
        onChangeBrandName={setBrandName}
        urls={urls}
        onChangeUrls={setUrls}
        promptNotes={promptNotes}
        onChangePromptNotes={setPromptNotes}
        uploads={uploads}
        onAddUploads={(items) => setUploads((prev) => [...prev, ...items])}
        onRemoveUpload={(id) => setUploads((prev) => prev.filter((item) => item.id !== id))}
        isRunning={isRunning}
        error={error}
        onRunAgent={() => void handleRunImport()}
        onBack={() => setMode('hub')}
      />
    );
  }

  const brandSlug = master.brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'brand';
  const primaryDisplayFont = master.typography[0]?.family ?? 'Geist';
  const primaryBodyFont =
    master.typography.find((t) => t.role.toLowerCase().includes('body'))?.family ?? 'Inter';
  const typeScaleLine = master.typography
    .slice(0, 4)
    .map((t) => t.size.replace('px', ''))
    .reverse()
    .join(' / ');

  const renderFolderTree = (nodes: BrandTreeNode[]) =>
    nodes.map((node) => {
      const active = selectedPath === node.path;
      const hasGap = master.gaps.some((g) => g.targetPath === node.path && node.path !== '/');
      const Icon = active ? FolderOpen : Folder;
      return (
        <div key={node.id}>
          <button
            type="button"
            onClick={() => setSelectedPath(node.path)}
            className={`w-full h-8 px-2 rounded-[8px] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/30 ${
              active
                ? 'bg-[#232325] text-[#ededed] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]'
                : 'text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#232325]/50'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <Icon className="w-4 h-4 text-[#85858b] shrink-0" strokeWidth={1.5} />
              <span className="text-[14px] truncate">{node.label}</span>
            </span>
            {hasGap && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] shrink-0"
                title="Missing rules detected"
              />
            )}
          </button>
          {node.children && node.children.length > 0 && (
            <div className="ml-3 pl-2 mt-1 space-y-1 border-l border-[rgba(237,237,237,0.08)]">
              {renderFolderTree(node.children)}
            </div>
          )}
        </div>
      );
    });

  return (
    <div className="flex-1 flex min-w-0 h-full bg-[#141415]">
      {/* Left: Folder-based Brand Context Tree — strict 240px, 4px grid, aligned 16px icons */}
      <aside className="w-[240px] shrink-0 bg-[#121213] border-r border-[rgba(237,237,237,0.08)] flex flex-col p-4 gap-6 select-none">
        <div className="flex items-baseline justify-between px-2">
          <span className="text-[12px] leading-[16px] text-[#85858b]">Folders</span>
          <span className="font-mono-code text-[12px] leading-[16px] text-[#85858b] tabular-nums">
            {flatNodes.length}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto space-y-1" aria-label="Brand folders">
          {renderFolderTree(profile.contextTree)}
        </nav>

        <div className="pt-4 border-t border-[rgba(237,237,237,0.08)] space-y-1">
          <QButton
            variant="outline"
            className="w-full justify-center"
            onClick={() => setMode('import')}
          >
            <Plus className="w-4 h-4 text-[#a1a1a6]" strokeWidth={1.5} />
            <span>Import brand</span>
          </QButton>
          <button
            type="button"
            onClick={() => copyText(serializeBrandToVertexRagJsonl(profile), 'RAG JSONL')}
            className="w-full h-8 px-2 rounded-[8px] text-[13px] text-[#a1a1a6] hover:text-[#ededed] hover:bg-[#232325]/60 flex items-center justify-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8b96fd]/55"
          >
            <Copy className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
            <span>Copy RAG JSONL</span>
          </button>
        </div>
      </aside>

      {/* Right: Meta-design system (on root) OR Folder overrides & assets (on sub-folder) */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto px-8 lg:px-10 pt-8 pb-12">
          <div className="max-w-[1040px] mx-auto">
            {/* Page header */}
            <header className="flex flex-wrap items-baseline justify-between gap-4 pb-6 mb-8 border-b border-[rgba(237,237,237,0.08)]">
              <div className="flex items-baseline gap-3 flex-wrap">
                <h1 className="text-[24px] leading-[28px] font-medium text-[#ededed]">
                  {isRoot ? 'Meta-design system' : selectedNode.label}
                </h1>
                <span className="font-mono-code text-[12px] leading-[16px] text-[#85858b]">
                  {statusText ?? (isRoot ? `/design-system/${brandSlug}-brand-dna.md` : selectedNode.path)}
                </span>
              </div>

              <QButton variant="primary" size="sm" onClick={handleSyncToContext}>
                {statusText?.startsWith('Synced') && <Check className="w-4 h-4" strokeWidth={1.5} />}
                <span>Sync to Context</span>
              </QButton>
            </header>

            {error && (
              <div className="mb-6 text-[13px] text-[#e5484d] border border-[#e5484d]/30 rounded-[8px] px-4 py-3">
                {error}
              </div>
            )}

            {/* ROOT: Exact unslopped Meta-Design System Bento from proposal HTML */}
            {isRoot ? (
              <div className="space-y-8">
                <section aria-labelledby="meta-heading">
                  <div className="flex items-baseline justify-between gap-4 mb-3">
                    <h2 id="meta-heading" className="text-[14px] leading-[20px] font-medium text-[#ededed]">
                      Base tokens
                    </h2>
                    <span className="text-[12px] leading-[16px] text-[#85858b]">
                      Inherited by all folders in {master.brandName}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-[240px_1.45fr_1fr] gap-4">
                    {/* Logos */}
                    <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4">
                      <div className="flex items-center justify-between h-6">
                        <span className="text-[13px] font-medium text-[#a1a1a6]">Logos</span>
                        <div
                          className="inline-flex bg-[#141415] border border-[rgba(237,237,237,0.08)] rounded-[6px] p-[2px] gap-[2px]"
                          role="group"
                          aria-label="Logo surface"
                        >
                          {(['dark', 'light'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setLogoMode(m)}
                              className={`px-2 py-1 rounded-[4px] text-[12px] leading-[16px] capitalize transition-colors cursor-pointer ${
                                logoMode === m
                                  ? 'bg-[#232325] text-[#ededed]'
                                  : 'text-[#85858b] hover:text-[#ededed]'
                              }`}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div
                        className={`h-[120px] rounded-[8px] border border-[rgba(237,237,237,0.08)] flex items-center justify-center text-[28px] font-semibold tracking-[-0.02em] transition-colors select-none ${
                          logoMode === 'dark'
                            ? 'bg-[#0f0f10] text-[#ededed]'
                            : 'bg-[#fafafa] text-[#1a1a1a]'
                        }`}
                      >
                        {master.brandName}.
                      </div>

                      <div className="flex items-center justify-between font-mono-code text-[12px] leading-[16px] text-[#85858b]">
                        <span>{logoMode === 'dark' ? `${brandSlug}-white.svg` : `${brandSlug}-black.svg`}</span>
                        <span>SVG</span>
                      </div>
                    </div>

                    {/* Colors */}
                    <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4">
                      <div className="flex items-center justify-between h-6">
                        <span className="text-[13px] font-medium text-[#a1a1a6]">Colors</span>
                        <span className="font-mono-code text-[12px] text-[#85858b]">Click to copy</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {master.colors.slice(0, 6).map((c) => (
                          <button
                            key={`${c.name}-${c.hex}`}
                            type="button"
                            onClick={() => copyText(c.hex, c.hex)}
                            className="flex items-center gap-3 px-3 py-2 rounded-[8px] border border-[rgba(237,237,237,0.08)] bg-[#141415] hover:bg-[#232325] hover:border-[rgba(237,237,237,0.16)] text-left transition-colors cursor-pointer"
                          >
                            <span
                              className="w-6 h-6 rounded-[6px] shrink-0 border border-white/15"
                              style={{ backgroundColor: c.hex }}
                            />
                            <span className="min-w-0">
                              <span className="block text-[13px] leading-[16px] font-medium text-[#ededed] truncate">
                                {c.name}
                              </span>
                              <span className="block font-mono-code text-[12px] leading-[16px] text-[#85858b] mt-[2px]">
                                {c.hex}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Typography */}
                    <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 flex flex-col gap-4">
                      <div className="flex items-center justify-between h-6">
                        <span className="text-[13px] font-medium text-[#a1a1a6]">Typography</span>
                        <span className="font-mono-code text-[12px] text-[#85858b]">{primaryDisplayFont}</span>
                      </div>

                      <div className="text-[40px] leading-[44px] font-medium tracking-[-0.02em] text-[#ededed]">
                        Aa Bb
                      </div>

                      <div className="flex flex-col border-t border-[rgba(237,237,237,0.08)] pt-2">
                        <div className="h-8 flex items-center justify-between text-[13px]">
                          <span className="text-[#a1a1a6]">Heading</span>
                          <span className="font-mono-code text-[12px] text-[#85858b]">{primaryDisplayFont}</span>
                        </div>
                        <div className="h-8 flex items-center justify-between text-[13px]">
                          <span className="text-[#a1a1a6]">Body</span>
                          <span className="font-mono-code text-[12px] text-[#85858b]">{primaryBodyFont}</span>
                        </div>
                        <div className="h-8 flex items-center justify-between text-[13px]">
                          <span className="text-[#a1a1a6]">Scale</span>
                          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">{typeScaleLine} px</span>
                        </div>
                        <div className="h-8 flex items-center justify-between text-[13px]">
                          <span className="text-[#a1a1a6]">Radius</span>
                          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
                            {master.spacing[master.spacing.length - 1]?.value ?? '4 px'} · 4 px grid
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Voice & global rules */}
                <section className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-3">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className="text-[14px] font-medium text-[#ededed]">Voice and global rules</h2>
                    <span className="text-[12px] text-[#85858b]">
                      {master.intent.brandValues.join(' · ')}
                    </span>
                  </div>
                  <div className="divide-y divide-[rgba(237,237,237,0.08)]">
                    {master.intent.voiceRules.map((rule, i) => (
                      <div key={i} className="py-3 text-[13px] leading-[20px] text-[#a1a1a6]">
                        {rule}
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            ) : (
              /* SUB-FOLDER VIEW: Clean 3-column Override Panel + Scoped Assets */
              <div className="space-y-6">
                {activeSub && (
                  <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-5">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div>
                        <div className="text-[12px] leading-[16px] font-medium text-[#85858b] mb-2">
                          Overrides
                        </div>
                        {activeSub.overrides.map((ov, idx) => (
                          <div
                            key={idx}
                            className="min-h-8 py-1.5 flex items-center justify-between gap-3 border-b border-[rgba(237,237,237,0.08)] last:border-b-0 text-[13px]"
                          >
                            <span className="text-[#a1a1a6] truncate">{ov.property}</span>
                            <span className="font-mono-code text-[12px] text-[#ededed] text-right">
                              {ov.layerValue}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div>
                        <div className="text-[12px] leading-[16px] font-medium text-[#85858b] mb-2">
                          Context and formats
                        </div>
                        <div className="h-8 flex items-center justify-between gap-3 border-b border-[rgba(237,237,237,0.08)] text-[13px]">
                          <span className="text-[#a1a1a6]">Location</span>
                          <span className="font-mono-code text-[12px] text-[#ededed] truncate">
                            {activeSub.contextHint}
                          </span>
                        </div>
                        <div className="h-8 flex items-center justify-between gap-3 border-b border-[rgba(237,237,237,0.08)] text-[13px]">
                          <span className="text-[#a1a1a6]">Formats</span>
                          <span className="font-mono-code text-[12px] text-[#ededed] truncate">
                            {activeSub.formats?.join(' · ') ?? 'Responsive'}
                          </span>
                        </div>
                        <div className="h-8 flex items-center justify-between gap-3 text-[13px]">
                          <span className="text-[#a1a1a6]">Goal</span>
                          <span className="text-[12px] text-[#ededed] truncate max-w-[180px]">
                            {activeSub.goal}
                          </span>
                        </div>
                      </div>

                      <div>
                        <div className="text-[12px] leading-[16px] font-medium text-[#85858b] mb-2">
                          Inheritance
                        </div>
                        <div className="h-8 flex items-center justify-between gap-3 border-b border-[rgba(237,237,237,0.08)] text-[13px]">
                          <span className="text-[#a1a1a6]">Parent</span>
                          <span className="font-mono-code text-[12px] text-[#ededed]">
                            Meta-design system
                          </span>
                        </div>
                        <div className="h-8 flex items-center justify-between gap-3 border-b border-[rgba(237,237,237,0.08)] text-[13px]">
                          <span className="text-[#a1a1a6]">Inherited</span>
                          <span className="font-mono-code text-[12px] text-[#ededed] truncate max-w-[170px]">
                            {activeSub.inheritedFromMaster.join(' · ')}
                          </span>
                        </div>
                        <div className="h-8 flex items-center justify-between gap-3 text-[13px]">
                          <span className="text-[#a1a1a6]">Key rule</span>
                          <span className="text-[12px] text-[#ededed] truncate max-w-[170px]">
                            {activeSub.rules[0] ?? 'Follows Master DNA'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {activeGap && (
                      <div className="pt-4 border-t border-[rgba(237,237,237,0.08)] flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 text-[13px] min-w-0">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#e5a93c] shrink-0" />
                          <span className="text-[#ededed]">{activeGap.title}</span>
                        </div>
                        <QButton
                          variant="outline"
                          size="sm"
                          disabled={isRefining}
                          onClick={() =>
                            void handleRefine(
                              `Resolve gap "${activeGap.title}" at "${activeGap.targetPath}": ${activeGap.suggestion}. Add concrete overrides and one asset, then remove this gap.`
                            )
                          }
                        >
                          {isRefining && <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />}
                          <span>Derive rules</span>
                        </QButton>
                      </div>
                    )}
                  </div>
                )}

                {/* Scoped assets for this folder */}
                <section className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <h2 className="text-[14px] font-medium text-[#ededed]">Assets and rules</h2>
                    <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
                      {scopedAssets.length}
                    </span>
                  </div>
                  <div className="divide-y divide-[rgba(237,237,237,0.08)]">
                    {scopedAssets.map(({ asset, inheritedFromRoot }) => {
                      const codeOpen = openCodeId === asset.id;
                      return (
                        <div key={asset.id} className="py-3 space-y-2">
                          <div className="flex items-center justify-between gap-3 flex-wrap">
                            <div className="flex items-baseline gap-2.5">
                              <span className="text-[13px] font-medium text-[#ededed]">
                                {asset.title}
                              </span>
                              <span className="font-mono-code text-[12px] text-[#85858b]">
                                {asset.category}
                                {inheritedFromRoot ? ' · inherited' : ''}
                              </span>
                            </div>
                            {asset.specCode && (
                              <div className="flex items-center gap-1">
                                <QButton
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setOpenCodeId(codeOpen ? null : asset.id)}
                                >
                                  <Code2 className="w-4 h-4" strokeWidth={1.5} />
                                  <span>{codeOpen ? 'Hide' : 'Code'}</span>
                                </QButton>
                                <QButton
                                  variant="outline"
                                  size="sm"
                                  onClick={() => copyText(asset.specCode ?? '', asset.title)}
                                >
                                  <Copy className="w-4 h-4" strokeWidth={1.5} />
                                </QButton>
                              </div>
                            )}
                          </div>
                          <p className="text-[13px] leading-[20px] text-[#a1a1a6] max-w-[75ch]">
                            {asset.description}
                          </p>
                          {codeOpen && asset.specCode && (
                            <pre className="rounded-[8px] bg-[#141415] border border-[rgba(237,237,237,0.08)] p-3 text-[12px] font-mono-code text-[#cad5e2] overflow-x-auto">
                              {asset.specCode}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            )}
          </div>
        </div>

        {/* Quiet bottom refinement bar — aligned with max-w-[1040px] content column */}
        <div className="border-t border-[rgba(237,237,237,0.08)] bg-[#141415] px-8 lg:px-10 shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleRefine(refineDraft);
            }}
            className="h-14 max-w-[1040px] mx-auto flex items-center gap-3"
          >
            <input
              type="text"
              value={refineDraft}
              onChange={(e) => setRefineDraft(e.target.value)}
              placeholder={`Update ${master.brandName} rules or add a folder`}
              className="flex-1 bg-transparent text-[14px] text-[#ededed] placeholder:text-[#85858b] outline-none"
            />
            <QButton
              variant="outline"
              size="sm"
              type="submit"
              disabled={isRefining || !refineDraft.trim()}
              shortcut={['↵']}
            >
              {isRefining ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <CornerDownLeft className="w-4 h-4 text-[#85858b]" strokeWidth={1.5} />
              )}
              <span>Apply</span>
            </QButton>
          </form>
        </div>
      </div>
    </div>
  );
}
