import {
  BookOpen,
  Cloud,
  Database,
  ExternalLink,
  FileText,
  FolderKanban,
  Globe,
  Hash,
  Headphones,
  Layers,
  LifeBuoy,
  MoreVertical,
  Plus,
  Share2,
} from 'lucide-react';
import type { DataSourceRow } from '../types';
import { QButton } from './QButton';
import { PageHeader, PageScroll, SectionCard } from './PageShell';

interface SourcesViewProps {
  sources: DataSourceRow[];
}

function ProviderBadge({ provider }: { provider: DataSourceRow['provider'] }) {
  if (provider === 'confluence') {
    return <BookOpen className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />;
  }
  if (provider === 'slack') {
    return <Hash className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />;
  }
  return <Globe className="w-4 h-4 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />;
}

const CONNECTOR_TILES = [
  { name: 'Gong', icon: Headphones },
  { name: 'Google Drive', icon: Database },
  { name: 'Notion', icon: FileText },
  { name: 'HubSpot', icon: Share2 },
  { name: 'SharePoint', icon: Layers },
  { name: 'Confluence', icon: BookOpen },
  { name: 'Zendesk', icon: LifeBuoy },
  { name: 'Slack', icon: Hash },
  { name: 'Website', icon: Globe },
  { name: 'Linear', icon: FolderKanban },
  { name: 'Salesforce', icon: Cloud },
];

export function SourcesView({ sources }: SourcesViewProps) {
  return (
    <PageScroll>
      <PageHeader
        title="Sources"
        action={
          <QButton variant="primary">
            <Plus className="w-4 h-4" strokeWidth={1.5} />
            <span>Connect data source</span>
          </QButton>
        }
      />

      {/* Hero banner card */}
      <SectionCard className="mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
        <div className="max-w-[440px]">
          <h2 className="text-[15px] font-medium text-[var(--foreground)] mb-2">
            Connect your data sources
          </h2>
          <p className="text-[14px] text-[var(--ink-secondary)] leading-[1.55] mb-4">
            Connectors sync data from the tools your team already uses, like Google
            Drive, Notion, or Confluence, straight into your context repository.
            Connect them once, and Qontext keeps it up to date automatically.
          </p>
          <a
            href="#sources-docs"
            onClick={(e) => e.preventDefault()}
            className="inline-flex items-center gap-2 text-[13px] text-[var(--primary-text)] hover:underline font-medium"
          >
            <span>More about data sources</span>
            <ExternalLink className="w-4 h-4" strokeWidth={1.5} />
          </a>
        </div>

        {/* 4x3 connector icon tile grid */}
        <div className="grid grid-cols-4 gap-2 shrink-0">
          {CONNECTOR_TILES.slice(0, 8).map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.name}
                type="button"
                title={tile.name}
                className="w-14 h-14 rounded-[10px] bg-[var(--card)] border border-[var(--border)] hover:border-[rgba(237,237,237,0.20)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.5} />
              </button>
            );
          })}
          <div />
          {CONNECTOR_TILES.slice(8).map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.name}
                type="button"
                title={tile.name}
                className="w-14 h-14 rounded-[10px] bg-[var(--card)] border border-[var(--border)] hover:border-[rgba(237,237,237,0.20)] text-[var(--ink-secondary)] hover:text-[var(--foreground)] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={1.5} />
              </button>
            );
          })}
        </div>
      </SectionCard>

      {/* Sources table */}
      <div className="rounded-[12px] border border-[var(--border)] bg-[var(--background)] overflow-hidden">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-[var(--border)] text-[12px] text-[var(--muted-foreground)]">
              <th className="py-3 pl-5 pr-2 w-10 font-normal" />
              <th className="py-3 px-3 font-normal">Name</th>
              <th className="py-3 px-3 font-normal">Syncs</th>
              <th className="py-3 px-3 font-normal">Sync status</th>
              <th className="py-3 px-3 font-normal">Continuous updates</th>
              <th className="py-3 px-4 w-10 font-normal" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[rgba(237,237,237,0.08)]">
            {sources.map((src) => (
              <tr
                key={src.id}
                className="hover:bg-[var(--card)] transition-colors text-[14px]"
              >
                <td className="py-3 pl-5 pr-2">
                  <ProviderBadge provider={src.provider} />
                </td>
                <td className="py-3 px-3 font-medium text-[var(--foreground)]">{src.name}</td>
                <td className="py-3 px-3">
                  <div className="text-[var(--foreground)]">{src.syncFrequency}</div>
                  {src.lastSync && (
                    <div className="text-[12px] text-[var(--muted-foreground)] mt-0.5 tabular-nums">
                      {src.lastSync}
                    </div>
                  )}
                </td>
                <td className="py-3 px-3">
                  {src.syncStatus === 'Sync enabled' ? (
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-[#4cc38a]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#4cc38a]" />
                      <span>Sync enabled</span>
                    </span>
                  ) : (
                    <span className="text-[12px] text-[var(--muted-foreground)]">Not configured</span>
                  )}
                </td>
                <td className="py-3 px-3">
                  {src.continuousUpdates ? (
                    <span className="font-mono-code text-[12px] text-[var(--ink-secondary)]">
                      {src.continuousUpdates}
                    </span>
                  ) : (
                    <span className="text-[var(--muted-foreground)]">—</span>
                  )}
                </td>
                <td className="py-3 px-4 text-right">
                  <QButton variant="ghost" size="icon">
                    <MoreVertical className="w-4 h-4" />
                  </QButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PageScroll>
  );
}
