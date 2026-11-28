import { ChevronDown, ListFilter, MessageCircle } from 'lucide-react';
import { EmptyChangesIllustration } from './Icons';
import { QButton } from './QButton';

interface ChangesViewProps {
  chatOpen: boolean;
  onToggleChat: () => void;
}

export function ChangesView({ chatOpen, onToggleChat }: ChangesViewProps) {
  return (
    <div className="flex-1 flex min-w-0 h-full bg-[#111114]">
      {/* Left list pane */}
      <div className="w-[224px] shrink-0 bg-[#111114] border-r border-white/10 flex flex-col select-none">
        <div className="h-12 px-3.5 border-b border-white/10 flex items-center justify-between">
          <button
            type="button"
            className="flex items-center gap-1.5 text-[13.5px] font-medium text-[#fafafa] hover:text-white cursor-pointer"
          >
            <span>To review</span>
            <ChevronDown className="w-3.5 h-3.5 text-[#9f9fa9]" />
          </button>
          <QButton variant="ghost" size="icon" title="Filter changes">
            <ListFilter className="w-4 h-4" />
          </QButton>
        </div>

        <div className="px-4 pt-10 flex flex-col items-center text-center text-[#9f9fa9]">
          <svg
            viewBox="0 0 40 32"
            fill="none"
            className="w-10 h-8 mb-2.5 text-white/20"
            stroke="currentColor"
            strokeWidth="1.35"
          >
            <rect x="4" y="4" width="16" height="22" rx="2.5" />
            <path d="M12 10v6M9 13h6M9 19h6" />
            <circle cx="26" cy="18" r="8" fill="#111114" />
            <path d="M26 14v4l2.5 1.5" />
          </svg>
          <span className="text-[13.5px]">No changes to review</span>
        </div>
      </div>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#111114]">
        <div className="h-12 px-5 flex items-center justify-end">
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

        <div className="m-auto text-center pb-14 select-none">
          <div className="flex justify-center mb-4">
            <EmptyChangesIllustration className="w-24 h-16" />
          </div>
          <h2 className="text-[15px] font-semibold text-[#fafafa] mb-1">
            No change selected
          </h2>
          <p className="text-[14px] text-[#9f9fa9]">
            Select a change from the list to review it.
          </p>
        </div>
      </div>
    </div>
  );
}
