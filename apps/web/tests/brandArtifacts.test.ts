import { describe, expect, it } from 'bun:test';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets';
import { buildBrandArtifactGroups, buildDesignMd, buildDtcgTokensJson, buildMcpConfigJson } from '../src/lib/brandArtifacts';
import { resolveVoiceSignals } from '../src/lib/brandExports';
import { ensureStandaloneSvg, resolveLogoForSurface } from '../src/lib/logoAsset';

describe('brandArtifacts (designlang-inspired accessible MDs & agent emitters)', () => {
  const profile = SAMPLE_BRAND_PROFILES['existing-brand'];

  it('builds YAML-frontmatter DESIGN.md with colors, typography, voice, and sub-systems', () => {
    const md = buildDesignMd(profile);
    expect(md.startsWith('---\n')).toBe(true);
    expect(md).toContain(`brand: "${profile.master.brandName}"`);
    expect(md).toContain('## Colors');
    expect(md).toContain('## Typography');
    expect(md).toContain('## Voice & Copy Rules');
    expect(md).toContain('Formal ↔ Casual: **4/5**');
    expect(md).toContain('Say:');
  });

  it('resolves calibrated voice spectrum axes and adapts Do/Don\'t copy examples', () => {
    const casual = resolveVoiceSignals(profile);
    expect(casual.axes).toHaveLength(4);
    expect(casual.examples).toHaveLength(3);
    expect(casual.examples.find((e) => e.context === 'Error')?.say).toContain('deine');

    const formalProfile = {
      ...profile,
      master: {
        ...profile.master,
        intent: {
          ...profile.master.intent,
          signals: {
            ...profile.master.intent.signals,
            pronoun: 'Sie (formal)',
            axes: casual.axes.map((a) => (a.id === 'formality' ? { ...a, value: 1 } : a)),
          },
        },
      },
    };
    const formal = resolveVoiceSignals(formalProfile);
    expect(formal.examples.find((e) => e.context === 'Error')?.say).toContain('Sie');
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

  it('resolves real extracted SVG logos with xmlns and adapts monochrome SVGs without faking plaintext', () => {
    expect(profile.logos?.onLight?.svgMarkup).toContain('<path');
    const darkResolved = resolveLogoForSurface(profile.logos, 'dark');
    const lightResolved = resolveLogoForSurface(profile.logos, 'light');
    expect(darkResolved?.src.startsWith('data:image/svg+xml')).toBe(true);
    expect(lightResolved?.src.startsWith('data:image/svg+xml')).toBe(true);

    // Single monochrome light logo automatically adapts to white-on-dark SVG
    const adapted = resolveLogoForSurface(
      {
        onLight: {
          surface: 'light',
          svgMarkup: '<svg viewBox="0 0 115 100"><path fill="#171717" d="M57.5 0 115 100H0z"/></svg>',
        },
      },
      'dark'
    );
    expect(adapted?.isAdapted).toBe(true);
    expect(adapted?.svgMarkup).toContain('xmlns="http://www.w3.org/2000/svg"');
    expect(adapted?.svgMarkup).toContain('#FFFFFF');

    // Missing logos return null (never fake plaintext)
    expect(resolveLogoForSurface(undefined, 'dark')).toBeNull();
    expect(ensureStandaloneSvg('<svg viewBox="0 0 10 10"><path d="M0 0h10"/></svg>')).toContain(
      'xmlns="http://www.w3.org/2000/svg"'
    );
  });
});
