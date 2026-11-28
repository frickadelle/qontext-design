import { useEffect, useState } from 'react';
import { Check, MessageCircle, X } from 'lucide-react';
import { decideBrandReview, fetchBrandReviews } from '../lib/brandApi';
import type { BrandReviewItem } from '../types/brandSystem';
import { EmptyChangesIllustration } from './Icons';
import { EmptyState, SplitHeader, SplitMain, SplitPane, SplitSidebar } from './PageShell';
import { QButton } from './QButton';

interface ChangesViewProps {
  workspaceId: string;
  chatOpen: boolean;
  onToggleChat: () => void;
}

export function ChangesView({ workspaceId, chatOpen, onToggleChat }: ChangesViewProps) {
  const [reviews, setReviews] = useState<BrandReviewItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchBrandReviews(workspaceId).then((items) => {
      if (!active) return;
      setReviews(items);
      if (items.length > 0) setSelectedId((prev) => prev ?? items[0].id);
    });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  const selected = reviews.find((r) => r.id === selectedId) ?? reviews[0] ?? null;

  const handleDecision = async (review: BrandReviewItem, status: 'approved' | 'rejected') => {
    setBusyId(review.id);
    const updated = await decideBrandReview(review.brandId, review.id, status);
    if (updated) {
      setReviews((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    }
    setBusyId(null);
  };

  return (
    <SplitPane>
      <SplitSidebar>
        <SplitHeader>
          <span className="text-[13px] font-medium text-[#ededed]">Human review</span>
          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
            {reviews.filter((r) => r.status === 'pending').length} open
          </span>
        </SplitHeader>

        {reviews.length === 0 ? (
          <div className="px-4 pt-10 flex flex-col items-center text-center text-[#85858b]">
            <span className="text-[13px]">No escalations or proposals</span>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {reviews.map((item) => {
              const active = selected?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-[8px] transition-colors cursor-pointer ${
                    active ? 'bg-[#232325] text-[#ededed]' : 'text-[#a1a1a6] hover:bg-[#232325]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium truncate">{item.title}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        item.status === 'approved'
                          ? 'bg-[#4cc38a]'
                          : item.status === 'rejected'
                            ? 'bg-[#85858b]'
                            : 'bg-[#e5a93c]'
                      }`}
                    />
                  </div>
                  <div className="font-mono-code text-[11px] text-[#85858b] mt-1 truncate">
                    {item.kind} · {item.treePath}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </SplitSidebar>

      <SplitMain>
        <SplitHeader className="px-6">
          <span className="font-mono-code text-[12px] text-[#85858b]">
            {selected ? `${selected.sourceAgent} · ${selected.status}` : 'Escalations from agent hooks and MCP'}
          </span>
          <QButton
            variant="ghost"
            size="icon"
            onClick={onToggleChat}
            title="Toggle chat"
            className={chatOpen ? 'bg-[#232325] text-[#ededed]' : ''}
          >
            <MessageCircle className="w-4 h-4" strokeWidth={1.5} />
          </QButton>
        </SplitHeader>

        {!selected ? (
          <EmptyState
            illustration={<EmptyChangesIllustration className="w-24 h-16" />}
            title="Queue is clear"
            description="When an agent escalates unresolved brand drift or proposes a new rule via MCP, it lands here for approval"
          />
        ) : (
          <div className="flex-1 overflow-y-auto p-8">
            <div className="max-w-[720px] space-y-6">
              <div className="space-y-2">
                <div className="flex items-center gap-2 font-mono-code text-[12px] text-[#85858b]">
                  <span>{selected.kind} · {selected.treePath}</span>
                  {typeof selected.score === 'number' && (
                    <span
                      className={`px-1.5 py-0.5 rounded-[4px] ${
                        selected.score >= 80
                          ? 'bg-[#4cc38a]/15 text-[#4cc38a]'
                          : 'bg-[#e5a93c]/15 text-[#e5a93c]'
                      }`}
                    >
                      Taste {selected.score}/100
                    </span>
                  )}
                </div>
                <h1 className="text-[20px] leading-[26px] font-medium text-[#ededed]">
                  {selected.title}
                </h1>
              </div>

              {selected.previewHtml && (
                <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-4 space-y-2">
                  <div className="text-[12px] font-medium text-[#85858b]">Rendered agent output</div>
                  <iframe
                    title={`Escalated output for ${selected.title}`}
                    sandbox=""
                    srcDoc={`<!doctype html><html><head><meta charset="utf-8" /><style>*{box-sizing:border-box}html,body{margin:0;padding:12px;background:#0f0f10;font-family:-apple-system,BlinkMacSystemFont,Inter,sans-serif}</style></head><body>${selected.previewHtml}</body></html>`}
                    className="w-full h-[260px] rounded-[8px] border border-[rgba(237,237,237,0.10)] bg-[#0f0f10]"
                  />
                </div>
              )}

              <div className="rounded-[12px] bg-[#19191b] border border-[rgba(237,237,237,0.08)] p-5 space-y-3">
                <div className="text-[12px] font-medium text-[#85858b]">Details</div>
                <pre className="whitespace-pre-wrap font-mono-code text-[12px] leading-[18px] text-[#a1a1a6]">
                  {selected.summary}
                </pre>
                {selected.proposedRule && (
                  <div className="pt-3 border-t border-[rgba(237,237,237,0.08)]">
                    <div className="text-[12px] text-[#85858b] mb-1">Proposed rule</div>
                    <div className="text-[13px] text-[#ededed]">{selected.proposedRule}</div>
                  </div>
                )}
              </div>

              {selected.status === 'pending' && (
                <div className="flex items-center gap-2">
                  <QButton
                    variant="primary"
                    size="sm"
                    disabled={busyId === selected.id}
                    onClick={() => void handleDecision(selected, 'approved')}
                  >
                    <Check className="w-4 h-4" strokeWidth={1.5} />
                    <span>Approve</span>
                  </QButton>
                  <QButton
                    variant="outline"
                    size="sm"
                    disabled={busyId === selected.id}
                    onClick={() => void handleDecision(selected, 'rejected')}
                  >
                    <X className="w-4 h-4" strokeWidth={1.5} />
                    <span>Reject</span>
                  </QButton>
                </div>
              )}
            </div>
          </div>
        )}
      </SplitMain>
    </SplitPane>
  );
}
