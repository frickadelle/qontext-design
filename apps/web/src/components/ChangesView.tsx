import { useEffect, useState } from 'react';
import { Check, MessageCircle, X } from 'lucide-react';
import { decideBrandReview, fetchBrandReviews } from '../lib/brandApi';
import type { BrandReviewItem } from '../types/brandSystem';
import { EmptyChangesIllustration } from './Icons';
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
    <div className="flex-1 flex min-w-0 h-full bg-[#141415]">
      <aside className="w-[260px] shrink-0 bg-[#121213] border-r border-[rgba(237,237,237,0.08)] flex flex-col select-none">
        <div className="h-14 px-4 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between">
          <span className="text-[13px] font-medium text-[#ededed]">Human review</span>
          <span className="font-mono-code text-[12px] text-[#85858b] tabular-nums">
            {reviews.filter((r) => r.status === 'pending').length} open
          </span>
        </div>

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
      </aside>

      <div className="flex-1 flex flex-col min-w-0 bg-[#141415]">
        <div className="h-14 px-6 border-b border-[rgba(237,237,237,0.08)] flex items-center justify-between">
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
        </div>

        {!selected ? (
          <div className="m-auto text-center pb-14 select-none px-6">
            <div className="flex justify-center mb-4">
              <EmptyChangesIllustration className="w-24 h-16" />
            </div>
            <h2 className="text-[15px] font-medium text-[#ededed] mb-1">Queue is clear</h2>
            <p className="text-[13px] text-[#85858b] max-w-[42ch]">
              When an agent escalates unresolved brand drift or proposes a new rule via MCP, it lands here for approval
            </p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-8">
            <div className="max-w-[720px] space-y-6">
              <div className="space-y-2">
                <div className="font-mono-code text-[12px] text-[#85858b]">
                  {selected.kind} · {selected.treePath}
                </div>
                <h1 className="text-[20px] leading-[26px] font-medium text-[#ededed]">
                  {selected.title}
                </h1>
              </div>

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
      </div>
    </div>
  );
}
