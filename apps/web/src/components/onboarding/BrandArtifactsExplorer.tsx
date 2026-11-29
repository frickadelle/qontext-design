import type { BrandSystemProfile } from '../../types/brandSystem';
import { McpConnectCard } from './McpConnectCard';

interface BrandArtifactsExplorerProps {
  profile: BrandSystemProfile;
  onCopy: (value: string, label: string) => void;
}

export function BrandArtifactsExplorer({
  profile,
  onCopy,
}: BrandArtifactsExplorerProps) {
  return (
    <section
      id="files"
      aria-label="Connect an MCP Client"
      className="rounded-[12px] bg-[var(--card)] border border-[var(--border)] p-5"
    >
      <McpConnectCard profile={profile} onCopy={onCopy} />
    </section>
  );
}
