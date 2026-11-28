import { describe, expect, it } from 'bun:test';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets';
import { buildBrandArtifactGroups, buildDesignMd, buildDtcgTokensJson, buildMcpConfigJson } from '../src/lib/brandArtifacts';

describe('brandArtifacts (designlang-inspired accessible MDs & agent emitters)', () => {
  const profile = SAMPLE_BRAND_PROFILES['existing-brand'];

  it('builds YAML-frontmatter DESIGN.md with colors, typography, voice, and sub-systems', () => {
    const md = buildDesignMd(profile);
    expect(md.startsWith('---\n')).toBe(true);
    expect(md).toContain(`brand: "${profile.master.brandName}"`);
    expect(md).toContain('## Colors');
    expect(md).toContain('## Typography');
    expect(md).toContain('## Voice & Copy Rules');
  });

  it('emits valid W3C DTCG JSON and Streamable HTTP MCP config JSON', () => {
    const dtcg = JSON.parse(buildDtcgTokensJson(profile));
    expect(dtcg.$schema).toBe('https://tr.designtokens.org/format/');
    expect(Object.keys(dtcg.color).length).toBeGreaterThan(0);

    const mcp = JSON.parse(buildMcpConfigJson(profile, 'https://qontext-core.run.app'));
    expect(mcp.mcpServers['qontext-design'].url).toBe('https://qontext-core.run.app/mcp');
  });

  it('organizes all 4 artifact groups with non-empty copyable files', () => {
    const groups = buildBrandArtifactGroups(profile, 'https://qontext-core.run.app');
    expect(groups.map((g) => g.id)).toEqual(['spec', 'tokens', 'agents', 'prompts']);
    for (const group of groups) {
      expect(group.files.length).toBeGreaterThanOrEqual(2);
      for (const file of group.files) {
        expect(file.content.length).toBeGreaterThan(80);
      }
    }
  });
});
