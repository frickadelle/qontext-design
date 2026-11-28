import { useState } from 'react';
import {
  AtSign,
  Check,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  ListFilter,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ApiKeyRow } from '../types';
import { QButton } from './QButton';

interface ClientsViewProps {
  apiKeys: ApiKeyRow[];
}

type ClientTab = 'api-keys' | 'mcp-clients' | 'qontext-tag';

const CURL_SNIPPET = `curl \\
  --request POST \\
  --url https://api.qontext.ai/v1/search/hybrid \\
  --header 'Content-Type: application/json' \\
  --header 'Authorization: Bearer <api-key>' \\
  --data '{
    "query": "What is the status of project X?",
    "mode": "files",
    "limit": 5
  }'`;

export function ClientsView({ apiKeys }: ClientsViewProps) {
  const [subTab, setSubTab] = useState<ClientTab>('api-keys');
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const filteredKeys = apiKeys.filter((k) =>
    k.name.toLowerCase().includes(search.toLowerCase())
  );

  const copyCurl = () => {
    navigator.clipboard?.writeText(CURL_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#111114]">
      <div className="max-w-[1140px] mx-auto px-12 py-14 flex gap-12">
        {/* Inner sub-navigation matching screenshot */}
        <div className="w-[196px] shrink-0 select-none">
          <h2 className="text-[16px] font-semibold text-[#fafafa] px-2.5 mb-3.5">
            Clients
          </h2>
          <div className="space-y-0.5">
            {(
              [
                { id: 'api-keys', label: 'API Keys', icon: KeyRound },
                { id: 'mcp-clients', label: 'MCP Clients', icon: Sparkles },
                { id: 'qontext-tag', label: 'Qontext Tag', icon: AtSign },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = subTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSubTab(item.id)}
                  className={`w-full h-9 px-2.5 rounded-[8px] flex items-center gap-2.5 text-[14px] transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#27272a]/70 text-[#fafafa] font-medium'
                      : 'text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a]/40'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 ${active ? 'text-[#8b96fd]' : 'text-[#9f9fa9]'}`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main right pane */}
        <div className="flex-1 min-w-0">
          {subTab === 'api-keys' && (
            <>
              <div className="flex items-center justify-between mb-6">
                <h1 className="text-[24px] font-semibold tracking-[-0.025em] text-[#fafafa]">
                  API Keys
                </h1>
                <QButton variant="primary">
                  <Plus className="w-4 h-4" />
                  <span>Create API key</span>
                </QButton>
              </div>

              {/* Hero info + cURL card */}
              <div className="rounded-[14px] border border-white/10 bg-[#111114] p-7 mb-7 grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
                <div>
                  <h2 className="text-[16px] font-semibold text-[#fafafa] mb-2.5">
                    Create an API key to connect Qontext to your tool.
                  </h2>
                  <p className="text-[14px] text-[#9f9fa9] leading-[1.6] mb-4">
                    API keys let your AI tools, like Claude Code, Codex, or any AI
                    application, reach the right context repository. Connect the tools
                    your team already uses, and Qontext serves each one exactly the
                    context it&apos;s allowed to see.
                  </p>
                  <a
                    href="#api-docs"
                    onClick={(e) => e.preventDefault()}
                    className="inline-flex items-center gap-1.5 text-[14px] text-[#8b96fd] hover:underline font-medium"
                  >
                    <span>More about API keys in Qontext</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>

                {/* Code box using Qontext exact syntax variables */}
                <div className="relative rounded-[12px] bg-[#0d0d10] border border-white/10 p-4 font-mono-code text-[12px] leading-[1.65] overflow-x-auto">
                  <button
                    type="button"
                    onClick={copyCurl}
                    title="Copy cURL snippet"
                    className="absolute top-3 right-3 p-1.5 rounded-[7px] text-[#9f9fa9] hover:text-[#fafafa] hover:bg-[#27272a] transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-[#00d294]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <pre className="m-0 text-[#cad5e2] whitespace-pre">
                    <span className="text-[#fafafa]">curl \</span>
                    {'\n'}
                    {'  --request POST \\\n'}
                    {'  --url https://api.qontext.ai/v1/search/hybrid \\\n'}
                    {'  --header '}
                    <span className="text-[#00d294]">
                      &apos;Content-Type: application/json&apos;
                    </span>
                    {' \\\n  --header '}
                    <span className="text-[#00d294]">
                      &apos;Authorization: Bearer &lt;api-key&gt;&apos;
                    </span>
                    {' \\\n  --data '}
                    <span className="text-[#00d294]">
                      {`'{
    "query": "What is the status of project X?",
    "mode": "files",
    "limit": 5
  }'`}
                    </span>
                  </pre>
                </div>
              </div>

              {/* Search + filter */}
              <div className="flex items-center gap-2 mb-3">
                <div className="w-[280px] h-8 rounded-[8px] bg-white/[0.03] border border-white/15 px-3 flex items-center gap-2 focus-within:border-white/30">
                  <Search className="w-3.5 h-3.5 text-[#9f9fa9]" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search API keys"
                    className="bg-transparent text-[13.5px] text-[#fafafa] placeholder:text-[#9f9fa9] outline-none flex-1"
                  />
                </div>
                <QButton variant="outline" size="icon" title="Filter API keys">
                  <ListFilter className="w-4 h-4 text-[#d4d4d8]" />
                </QButton>
              </div>

              {/* Table */}
              <div className="rounded-[14px] border border-white/10 bg-[#111114] overflow-hidden">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-white/10 text-[13px] text-[#9f9fa9]">
                      <th className="py-3 px-4 font-normal">Name</th>
                      <th className="py-3 px-4 font-normal">API Key</th>
                      <th className="py-3 px-4 font-normal">Status</th>
                      <th className="py-3 px-4 font-normal">Created</th>
                      <th className="py-3 px-4 font-normal">Expiry</th>
                      <th className="py-3 px-4 w-10 font-normal" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.07]">
                    {filteredKeys.map((row) => (
                      <tr key={row.id} className="hover:bg-white/[0.02] text-[14px]">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#fafafa]">{row.name}</div>
                          <div className="text-[12.5px] text-[#9f9fa9]">
                            {row.subtitle}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <code className="font-mono-code text-[12.5px] px-2 py-1 rounded-[6px] bg-[#18181b] border border-white/10 text-[#d4d4d8]">
                            {row.maskedKey}
                          </code>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[12.5px] font-medium bg-[#f99c00]/15 text-[#f99c00] border border-[#f99c00]/25">
                            <Clock className="w-3 h-3" />
                            {row.status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-[#fafafa]">{row.createdBy}</div>
                          <div className="text-[12.5px] text-[#9f9fa9]">
                            {row.createdAt}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#9f9fa9]">{row.expiry}</td>
                        <td className="py-3.5 px-4 text-right">
                          <QButton
                            variant="ghost"
                            size="icon"
                            title="Delete key"
                            className="hover:text-[#ff6568]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </QButton>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {subTab !== 'api-keys' && (
            <div className="rounded-[14px] border border-white/10 bg-[#111114] p-8">
              <h1 className="text-[20px] font-semibold text-[#fafafa] mb-2">
                {subTab === 'mcp-clients' ? 'MCP Clients' : 'Qontext Tag'}
              </h1>
              <p className="text-[14px] text-[#9f9fa9] max-w-[540px] leading-relaxed">
                {subTab === 'mcp-clients'
                  ? 'Connect Claude Desktop, Cursor, or custom MCP agents directly to your FINN Qontext workspace over Streamable HTTP.'
                  : 'Embed Qontext Tag into internal web apps to surface live context cards and design guidelines inline.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
