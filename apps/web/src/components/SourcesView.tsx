import { ExternalLink, Globe, MoreVertical, Plus } from 'lucide-react';
import type { DataSourceRow } from '../types';
import { QButton } from './QButton';

interface SourcesViewProps {
  sources: DataSourceRow[];
}

function ProviderBadge({ provider }: { provider: DataSourceRow['provider'] }) {
  if (provider === 'confluence') {
    return (
      <span className="w-5 h-5 flex items-center justify-center text-[#3b82f6] font-bold text-[13px]">
        ❖
      </span>
    );
  }
  if (provider === 'slack') {
    return (
      <span className="w-5 h-5 flex items-center justify-center text-[#e01e5a] font-bold text-[14px]">
        #
      </span>
    );
  }
  return <Globe className="w-4 h-4 text-[#71717b]" />;
}

const CONNECTOR_TILES = [
  { name: 'Gong', color: '#8b5cf6', glyph: '✦' },
  { name: 'Google Drive', color: '#34d399', glyph: '▲' },
  { name: 'Notion', color: '#e4e4e7', glyph: 'N' },
  { name: 'HubSpot', color: '#f97316', glyph: '◈' },
  { name: 'SharePoint', color: '#14b8a6', glyph: 'S' },
  { name: 'Confluence', color: '#3b82f6', glyph: '❖' },
  { name: 'Zendesk', color: '#22c55e', glyph: 'Z' },
  { name: 'Slack', color: '#ec4899', glyph: '#' },
  { name: 'Website', color: '#71717b', glyph: '🌐' },
  { name: 'Linear', color: '#52525b', glyph: '◐' },
  { name: 'Salesforce', color: '#38bdf8', glyph: '☁' },
];

export function SourcesView({ sources }: SourcesViewProps) {
  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#111114]">
      <div className="max-w-[1040px] mx-auto px-12 py-14">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#fafafa]">
            Sources
          </h1>
          <QButton variant="primary">
            <Plus className="w-4 h-4" />
            <span>Connect data source</span>
          </QButton>
        </div>

        {/* Hero banner card */}
        <div className="rounded-[14px] border border-white/10 bg-[#111114] p-7 mb-7 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-[460px]">
            <h2 className="text-[16px] font-semibold text-[#fafafa] mb-2.5">
              Connect your data sources
            </h2>
            <p className="text-[14px] text-[#9f9fa9] leading-[1.6] mb-4">
              Connectors sync data from the tools your team already uses, like Google
              Drive, Notion, or Confluence, straight into your context repository.
              Connect them once, and Qontext keeps it up to date without lifting a
              finger.
            </p>
            <a
              href="#sources-docs"
              onClick={(e) => e.preventDefault()}
              className="inline-flex items-center gap-1.5 text-[14px] text-[#8b96fd] hover:underline font-medium"
            >
              <span>More about data sources</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          {/* 4x3 connector icon tile grid matching screenshot */}
          <div className="grid grid-cols-4 gap-2.5 shrink-0">
            {CONNECTOR_TILES.slice(0, 8).map((tile) => (
              <button
                key={tile.name}
                type="button"
                title={tile.name}
                className="w-[58px] h-[58px] rounded-[12px] bg-[#18181b] border border-white/10 hover:border-white/20 flex items-center justify-center text-[18px] font-semibold transition-colors cursor-pointer"
                style={{ color: tile.color }}
              >
                {tile.glyph}
              </button>
            ))}
            <div />
            {CONNECTOR_TILES.slice(8).map((tile) => (
              <button
                key={tile.name}
                type="button"
                title={tile.name}
                className="w-[58px] h-[58px] rounded-[12px] bg-[#18181b] border border-white/10 hover:border-white/20 flex items-center justify-center text-[18px] font-semibold transition-colors cursor-pointer"
                style={{ color: tile.color }}
              >
                {tile.glyph}
              </button>
            ))}
          </div>
        </div>

        {/* Sources table */}
        <div className="rounded-[14px] border border-white/10 bg-[#111114] overflow-hidden">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-white/10 text-[13px] text-[#9f9fa9]">
                <th className="py-3 pl-5 pr-2 w-10 font-normal" />
                <th className="py-3 px-3 font-normal">Name</th>
                <th className="py-3 px-3 font-normal">Syncs</th>
                <th className="py-3 px-3 font-normal">Sync status</th>
                <th className="py-3 px-3 font-normal">
                  <span className="border-b border-dotted border-white/30 pb-0.5">
                    Continuous updates
                  </span>
                </th>
                <th className="py-3 px-4 w-10 font-normal" />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07]">
              {sources.map((src) => (
                <tr
                  key={src.id}
                  className="hover:bg-white/[0.02] transition-colors text-[14px]"
                >
                  <td className="py-3.5 pl-5 pr-2">
                    <ProviderBadge provider={src.provider} />
                  </td>
                  <td className="py-3.5 px-3 font-medium text-[#fafafa]">
                    {src.name}
                  </td>
                  <td className="py-3.5 px-3">
                    <div className="text-[#fafafa]">{src.syncFrequency}</div>
                    {src.lastSync && (
                      <div className="text-[12.5px] text-[#9f9fa9] mt-0.5">
                        {src.lastSync}
                      </div>
                    )}
                  </td>
                  <td className="py-3.5 px-3">
                    {src.syncStatus === 'Sync enabled' ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-[6px] text-[12.5px] font-medium bg-[#05df72]/12 text-[#74c98e] border border-[#05df72]/20">
                        Sync enabled
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-[6px] text-[12.5px] font-medium bg-[#27272a]/70 text-[#9f9fa9] border border-white/10">
                        Not configured
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-3">
                    {src.continuousUpdates ? (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-[6px] text-[12.5px] font-medium bg-[#27272a]/70 text-[#d4d4d8] border border-white/10">
                        {src.continuousUpdates}
                      </span>
                    ) : (
                      <span className="text-[#71717b]">—</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <QButton variant="ghost" size="icon">
                      <MoreVertical className="w-4 h-4" />
                    </QButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
