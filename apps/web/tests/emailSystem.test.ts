import { describe, expect, it } from 'bun:test';
import { SAMPLE_BRAND_PROFILES } from '../src/data/onboardingPresets';
import {
  auditCustomerEmail,
  buildTemplateEmailDraft,
  deriveDefaultEmailConfig,
  mergeEmailSubLayerIntoProfile,
  renderCustomerEmailHtml,
  renderReactEmailSource,
} from '../src/lib/emailSystem';

describe('emailSystem (design-system driven customer email onboarding)', () => {
  const finnProfile = SAMPLE_BRAND_PROFILES['existing-brand'];
  const starterProfile = SAMPLE_BRAND_PROFILES['intent-starter'];

  it('derives sender identity and brand accent directly from the BrandSystemProfile', () => {
    const config = deriveDefaultEmailConfig(finnProfile);
    expect(config.senderName).toBe('FINN');
    expect(config.senderEmail).toBe('hello@finn.com');
    expect(config.accentHex).toMatch(/^#[0-9A-F]{6}$/);
  });

  it('adapts customer email templates to brand pronoun stance and avoid rules', () => {
    const finnWelcome = buildTemplateEmailDraft(finnProfile, 'welcome');
    expect(finnWelcome.greeting).toContain('Hallo');
    expect(finnWelcome.subject).toContain('FINN');
    expect(finnWelcome.subject).not.toContain('!');

    const enWelcome = buildTemplateEmailDraft(starterProfile, 'welcome');
    expect(enWelcome.greeting).toContain('Hi');
    expect(enWelcome.ctaLabel.length).toBeGreaterThan(0);
  });

  it('renders table-based 600px customer HTML and React Email TSX using brand tokens', () => {
    const config = deriveDefaultEmailConfig(finnProfile);
    const draft = buildTemplateEmailDraft(finnProfile, 'confirmation');

    const html = renderCustomerEmailHtml(finnProfile, config, draft);
    expect(html).toContain('max-width:600px');
    expect(html).toContain(config.accentHex);
    expect(html).toContain(draft.headline);
    expect(html).toContain(config.senderEmail);

    const tsx = renderReactEmailSource(finnProfile, config, draft);
    expect(tsx).toContain("from '@react-email/components'");
    expect(tsx).toContain(config.accentHex);
    expect(tsx).toContain(draft.ctaLabel);
  });

  it('audits brand palette compliance, WCAG CTA contrast, and voice guardrails', () => {
    const config = deriveDefaultEmailConfig(finnProfile);
    const draft = buildTemplateEmailDraft(finnProfile, 'welcome');

    const passing = auditCustomerEmail(finnProfile, config, draft);
    expect(passing.every((c) => c.passed)).toBe(true);

    const flagged = auditCustomerEmail(
      finnProfile,
      { ...config, accentHex: '#123456' },
      { ...draft, subject: 'Great news! 🚀' }
    );
    expect(flagged.find((c) => c.id === 'palette')?.passed).toBe(false);
    expect(flagged.find((c) => c.id === 'voice')?.passed).toBe(false);
  });

  it('merges a /email Customer Emails folder, sub-layer, and asset into BrandSystemProfile', () => {
    const config = deriveDefaultEmailConfig(finnProfile);
    const draft = buildTemplateEmailDraft(finnProfile, 'welcome');

    const merged = mergeEmailSubLayerIntoProfile(finnProfile, config, draft);
    const rootChildren = merged.contextTree[0]?.children ?? [];
    expect(rootChildren.some((n) => n.path === '/email')).toBe(true);
    expect(merged.subLayers.some((s) => s.treePath === '/email')).toBe(true);
    expect(merged.assets.some((a) => a.treePath === '/email')).toBe(true);
  });
});
