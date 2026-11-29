import type { ReactNode } from 'react';
import { Copy } from 'lucide-react';
import type { BrandArtifactFile } from '../../lib/brandArtifacts';

const HEX_TOKEN_RE = /(#[0-9a-fA-F]{6}\b)/g;

/**
 * Renders text with inline color swatches immediately following any `#RRGGBB` hex code.
 */
export function renderTextWithHexSwatches(
  text: string,
  onCopy?: (value: string, label: string) => void
): ReactNode[] {
  const parts = text.split(HEX_TOKEN_RE);
  return parts.map((part, idx) => {
    if (/^#[0-9a-fA-F]{6}$/.test(part)) {
      return (
        <span key={idx} className="inline-flex items-center gap-1 align-baseline">
          <button
            type="button"
            onClick={() => onCopy?.(part.toUpperCase(), part.toUpperCase())}
            title={`Copy ${part.toUpperCase()}`}
            className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#1e1e22] px-1.5 py-[1px] font-mono-code text-[11.5px] text-[var(--foreground)] hover:bg-[#27272c] transition-colors cursor-pointer"
          >
            <span>{part}</span>
            <span
              className="w-2.5 h-2.5 rounded-[3px] border border-white/20 shrink-0"
              style={{ backgroundColor: part }}
              aria-hidden="true"
            />
          </button>
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function renderInlineMarkdown(text: string, onCopy?: (value: string, label: string) => void): ReactNode[] {
  // Split inline code (`...`) and bold (**...**) cleanly without raw punctuation noise
  const segments = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  return segments.map((seg, idx) => {
    if (seg.startsWith('`') && seg.endsWith('`')) {
      const inner = seg.slice(1, -1);
      if (/^#[0-9a-fA-F]{6}$/.test(inner)) {
        return <span key={idx}>{renderTextWithHexSwatches(inner, onCopy)}</span>;
      }
      return (
        <code
          key={idx}
          className="px-1.5 py-[1px] rounded-[4px] bg-[#1c1c20] font-mono-code text-[11.5px] text-[#e4e4e7]"
        >
          {renderTextWithHexSwatches(inner, onCopy)}
        </code>
      );
    }
    if (seg.startsWith('**') && seg.endsWith('**')) {
      return (
        <strong key={idx} className="font-medium text-[var(--foreground)]">
          {renderTextWithHexSwatches(seg.slice(2, -2), onCopy)}
        </strong>
      );
    }
    return <span key={idx}>{renderTextWithHexSwatches(seg, onCopy)}</span>;
  });
}

function ReadableCodeBlock({
  content,
  isJson,
  onCopy,
}: {
  content: string;
  isJson: boolean;
  onCopy: (value: string, label: string) => void;
}) {
  const lines = content.split('\n');
  return (
    <div className="max-h-[380px] overflow-auto bg-[#111114] px-5 py-4 font-mono-code text-[12px] leading-[20px]">
      {lines.map((line, idx) => {
        if (isJson) {
          const kv = line.match(/^(\s*)("[^"]+"):\s*(.*)$/);
          if (kv) {
            return (
              <div key={idx} className="whitespace-pre-wrap">
                <span>{kv[1]}</span>
                <span className="text-[var(--ink-secondary)]">{kv[2]}</span>
                <span className="text-[#6f6f76]">: </span>
                <span className="text-[var(--foreground)]">{renderTextWithHexSwatches(kv[3] ?? '', onCopy)}</span>
              </div>
            );
          }
        }
        const cssVar = line.match(/^(\s*)(--[a-z0-9-]+):\s*([^;]+)(;.*)?$/i);
        if (cssVar) {
          return (
            <div key={idx} className="whitespace-pre-wrap">
              <span>{cssVar[1]}</span>
              <span className="text-[var(--ink-secondary)]">{cssVar[2]}</span>
              <span className="text-[#6f6f76]">: </span>
              <span className="text-[var(--foreground)]">{renderTextWithHexSwatches(cssVar[3] ?? '', onCopy)}</span>
              <span className="text-[#6f6f76]">{cssVar[4] ?? ''}</span>
            </div>
          );
        }
        const isComment = /^\s*\/\*|\s*#/.test(line);
        return (
          <div
            key={idx}
            className={`whitespace-pre-wrap ${isComment ? 'text-[#71717a]' : 'text-[var(--prose-body)]'}`}
          >
            {renderTextWithHexSwatches(line || ' ', onCopy)}
          </div>
        );
      })}
    </div>
  );
}

function ReadableJsonView({
  content,
  onCopy,
}: {
  content: string;
  onCopy: (value: string, label: string) => void;
}) {
  let parsed: Record<string, unknown> | null = null;
  try {
    const val = JSON.parse(content);
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      parsed = val as Record<string, unknown>;
    }
  } catch {
    parsed = null;
  }

  if (!parsed) {
    return <ReadableCodeBlock content={content} isJson onCopy={onCopy} />;
  }

  // W3C DTCG tokens.json structured view
  if (parsed.color && typeof parsed.color === 'object') {
    const colorEntries = Object.entries(parsed.color as Record<string, Record<string, string>>);
    const spaceEntries =
      parsed.spacing && typeof parsed.spacing === 'object'
        ? Object.entries(parsed.spacing as Record<string, Record<string, string>>)
        : [];

    return (
      <div className="max-h-[380px] overflow-auto bg-[#111114] px-5 py-4 space-y-5">
        <div>
          <div className="text-[12px] font-medium text-[var(--ink-secondary)] mb-2">
            Color tokens ({colorEntries.length})
          </div>
          <div className="divide-y divide-[rgba(237,237,237,0.06)] rounded-[8px] border border-[var(--border)] bg-[var(--background)]">
            {colorEntries.map(([name, token]) => {
              const hex = String(token.$value ?? '');
              return (
                <div key={name} className="px-3 py-2 flex items-center justify-between gap-3 text-[12px]">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="font-mono-code text-[var(--foreground)] shrink-0">{name}</span>
                    {token.$description && (
                      <span className="text-[var(--muted-foreground)] truncate hidden sm:inline">
                        {token.$description}
                      </span>
                    )}
                  </div>
                  <div className="shrink-0">{renderTextWithHexSwatches(hex, onCopy)}</div>
                </div>
              );
            })}
          </div>
        </div>

        {spaceEntries.length > 0 && (
          <div>
            <div className="text-[12px] font-medium text-[var(--ink-secondary)] mb-2">
              Spacing &amp; radius tokens ({spaceEntries.length})
            </div>
            <div className="divide-y divide-[rgba(237,237,237,0.06)] rounded-[8px] border border-[var(--border)] bg-[var(--background)]">
              {spaceEntries.map(([name, token]) => (
                <div key={name} className="px-3 py-2 flex items-center justify-between gap-3 text-[12px]">
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span className="font-mono-code text-[var(--foreground)]">{name}</span>
                    {token.$description && (
                      <span className="text-[var(--muted-foreground)] truncate">{token.$description}</span>
                    )}
                  </div>
                  <span className="font-mono-code text-[var(--ink-secondary)] shrink-0">
                    {String(token.$value ?? '')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  // mcp.json structured connection view
  if (parsed.mcpServers && typeof parsed.mcpServers === 'object') {
    const servers = Object.entries(parsed.mcpServers as Record<string, Record<string, unknown>>);
    return (
      <div className="max-h-[380px] overflow-auto bg-[#111114] px-5 py-4 space-y-3">
        {servers.map(([serverName, cfg]) => {
          const url = String(cfg.url ?? '');
          const transport = String(cfg.type ?? 'http');
          const headers = (cfg.headers ?? {}) as Record<string, string>;
          return (
            <div
              key={serverName}
              className="rounded-[8px] border border-[var(--border)] bg-[var(--background)] divide-y divide-[rgba(237,237,237,0.06)] text-[12px]"
            >
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--muted-foreground)]">MCP server</span>
                <span className="font-mono-code text-[var(--foreground)]">{serverName}</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--muted-foreground)]">Transport</span>
                <span className="font-mono-code text-[var(--foreground)]">Streamable {transport.toUpperCase()}</span>
              </div>
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <span className="text-[var(--muted-foreground)]">Endpoint</span>
                <button
                  type="button"
                  onClick={() => onCopy(url, 'MCP URL')}
                  className="inline-flex items-center gap-1.5 font-mono-code text-[var(--foreground)] hover:text-white cursor-pointer truncate"
                >
                  <span className="truncate">{url}</span>
                  <Copy className="w-3 h-3 text-[var(--muted-foreground)] shrink-0" strokeWidth={1.5} />
                </button>
              </div>
              {Object.entries(headers).map(([k, v]) => (
                <div key={k} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--muted-foreground)]">Header · {k}</span>
                  <span className="font-mono-code text-[var(--foreground)]">{v}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    );
  }

  return <ReadableCodeBlock content={content} isJson onCopy={onCopy} />;
}

function ReadableMarkdownView({
  content,
  onCopy,
}: {
  content: string;
  onCopy: (value: string, label: string) => void;
}) {
  let body = content;
  const frontmatterRows: Array<{ key: string; value: string }> = [];

  if (body.startsWith('---\n')) {
    const endIdx = body.indexOf('\n---\n', 4);
    if (endIdx !== -1) {
      const fmBlock = body.slice(4, endIdx);
      body = body.slice(endIdx + 5).trimStart();
      for (const rawLine of fmBlock.split('\n')) {
        const m = rawLine.match(/^\s*([a-zA-Z0-9_-]+):\s*(.+)$/);
        if (m && m[2].trim()) {
          frontmatterRows.push({
            key: m[1],
            value: m[2].trim().replace(/^["']|["']$/g, ''),
          });
        }
      }
    }
  }

  const lines = body.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i++;
      }
      i++;
      const snippet = codeLines.join('\n');
      blocks.push(
        <div
          key={`code-${i}`}
          className="rounded-[8px] border border-[var(--border)] bg-[#161619] overflow-hidden"
        >
          <div className="px-3 py-1.5 border-b border-[rgba(237,237,237,0.06)] flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
            <span className="font-mono-code">{lang || 'snippet'}</span>
            <button
              type="button"
              onClick={() => onCopy(snippet, lang || 'command')}
              className="inline-flex items-center gap-1 hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <Copy className="w-3 h-3" strokeWidth={1.5} />
              <span>Copy</span>
            </button>
          </div>
          <pre className="px-3 py-2.5 font-mono-code text-[12px] leading-[18px] text-[var(--foreground)] overflow-x-auto">
            {renderTextWithHexSwatches(snippet, onCopy)}
          </pre>
        </div>
      );
      continue;
    }

    // Markdown table
    if (line.trim().startsWith('|') && (lines[i + 1] ?? '').includes('---')) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(parseRow(lines[i]!));
        i++;
      }
      blocks.push(
        <div
          key={`table-${i}`}
          className="overflow-x-auto rounded-[8px] border border-[var(--border)] bg-[var(--background)]"
        >
          <table className="w-full text-left text-[12px] border-collapse">
            <thead>
              <tr className="border-b border-[var(--border)] text-[var(--muted-foreground)]">
                {headers.map((h, hIdx) => (
                  <th key={hIdx} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[rgba(237,237,237,0.06)]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-[var(--prose-body)]">
                      {renderInlineMarkdown(cell, onCopy)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Headings
    if (line.startsWith('### ')) {
      blocks.push(
        <h4 key={`h3-${i}`} className="text-[13px] font-medium text-[var(--foreground)] pt-1">
          {renderInlineMarkdown(line.slice(4), onCopy)}
        </h4>
      );
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      blocks.push(
        <h3 key={`h2-${i}`} className="text-[14px] font-medium text-[var(--foreground)] pt-2">
          {renderInlineMarkdown(line.slice(3), onCopy)}
        </h3>
      );
      i++;
      continue;
    }
    if (line.startsWith('# ')) {
      blocks.push(
        <h2 key={`h1-${i}`} className="text-[15px] font-medium text-[var(--foreground)]">
          {renderInlineMarkdown(line.slice(2), onCopy)}
        </h2>
      );
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith('> ')) {
      blocks.push(
        <p
          key={`q-${i}`}
          className="pl-3 border-l-2 border-[var(--input)] text-[13px] text-[var(--ink-secondary)]"
        >
          {renderInlineMarkdown(line.slice(2), onCopy)}
        </p>
      );
      i++;
      continue;
    }

    // List item
    if (/^(\s*[-*]\s+|\s*\d+\.\s+)/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^(\s*[-*]\s+|\s*\d+\.\s+)/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^(\s*[-*]\s+|\s*\d+\.\s+)/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1.5 text-[12.5px] leading-[19px] text-[var(--prose-body)]">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2">
              <span className="text-[#6f6f76] mt-[1px]">·</span>
              <span className="min-w-0 flex-1">{renderInlineMarkdown(item, onCopy)}</span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Regular paragraph
    blocks.push(
      <p key={`p-${i}`} className="text-[12.5px] leading-[19px] text-[var(--ink-secondary)]">
        {renderInlineMarkdown(line, onCopy)}
      </p>
    );
    i++;
  }

  return (
    <div className="max-h-[380px] overflow-auto bg-[#111114] px-5 py-4 space-y-3">
      {frontmatterRows.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-2 border-b border-[rgba(237,237,237,0.06)]">
          {frontmatterRows.slice(0, 8).map((row) => (
            <span
              key={`${row.key}-${row.value}`}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-[#161619] border border-[var(--border)] text-[11.5px]"
            >
              <span className="text-[var(--muted-foreground)]">{row.key}</span>
              <span className="font-mono-code text-[var(--foreground)]">
                {renderTextWithHexSwatches(row.value, onCopy)}
              </span>
            </span>
          ))}
        </div>
      )}
      {blocks}
    </div>
  );
}

export function ArtifactPreviewBody({
  file,
  viewMode,
  onCopy,
}: {
  file: BrandArtifactFile;
  viewMode: 'readable' | 'raw';
  onCopy: (value: string, label: string) => void;
}) {
  const isJson = file.mimeType === 'application/json' || file.filename.endsWith('.json');
  const isMarkdown = file.mimeType === 'text/markdown';

  if (viewMode === 'raw' || (!isJson && !isMarkdown)) {
    return <ReadableCodeBlock content={file.content} isJson={isJson} onCopy={onCopy} />;
  }

  if (isJson) {
    return <ReadableJsonView content={file.content} onCopy={onCopy} />;
  }

  return <ReadableMarkdownView content={file.content} onCopy={onCopy} />;
}
