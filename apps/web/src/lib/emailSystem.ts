import type {
  BrandSystemProfile,
  BrandSubLayer,
  BrandTreeNode,
  TaggedBrandAsset,
} from '../types/brandSystem';
import {
  contrastRatio,
  extractDisplayDomain,
  normalizeHexInput,
  pickReadableTextHex,
  resolveLogoSvgSummary,
} from '../components/onboarding/onboardingFlowUtils';
import { resolveVoiceSignals } from './brandExports';
export { buildTemplateEmailDraft, detectEmailLanguageMode, sanitizeEmailCopyForVoice } from './emailTemplates';

export type EmailLayoutPreset = 'clean-card' | 'editorial' | 'bold-header';
export type EmailSurfaceTone = 'light' | 'brand-tinted' | 'dark';
export type EmailButtonShape = 'brand' | 'sharp' | 'rounded' | 'pill';
export type EmailTemplateKind = 'welcome' | 'confirmation' | 'update' | 'reminder';

export interface EmailOnboardingConfig {
  senderName: string;
  senderEmail: string;
  replyTo: string;
  footerLegal: string;
  layout: EmailLayoutPreset;
  surfaceTone: EmailSurfaceTone;
  buttonShape: EmailButtonShape;
  headerAlignment: 'left' | 'center';
  accentHex: string;
  includeHeroImage: boolean;
  includeFooterLegal: boolean;
}

export interface EmailDetailRow {
  label: string;
  value: string;
}

export interface CustomerEmailDraft {
  templateKind: EmailTemplateKind;
  subject: string;
  preheader: string;
  eyebrow: string;
  headline: string;
  greeting: string;
  paragraphs: string[];
  details: EmailDetailRow[];
  ctaLabel: string;
  ctaUrl: string;
  footnote: string;
  generatedBy: 'design-system' | 'gemini';
}

export interface EmailComplianceCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function pickBrandPrimaryHex(profile: BrandSystemProfile): string {
  const candidate =
    profile.master.colors.find((c) => /primary|accent|action/i.test(`${c.role} ${c.name}`)) ??
    profile.master.colors[0];
  return normalizeHexInput(candidate?.hex ?? '') ?? '#0072EA';
}

export function resolveEmailButtonRadius(profile: BrandSystemProfile, shape: EmailButtonShape): string {
  if (shape === 'sharp') return '4px';
  if (shape === 'rounded') return '8px';
  if (shape === 'pill') return '999px';
  const fromConstraint = profile.constraints?.controlRadius?.min;
  if (typeof fromConstraint === 'number' && Number.isFinite(fromConstraint)) {
    return `${Math.min(24, Math.max(0, Math.round(fromConstraint)))}px`;
  }
  const fromSpacing = profile.master.spacing.find((s) => /radius/i.test(s.token))?.value;
  const parsed = fromSpacing ? parseInt(fromSpacing, 10) : NaN;
  return Number.isFinite(parsed) ? `${Math.min(24, Math.max(0, parsed))}px` : '6px';
}

export function deriveDefaultEmailConfig(profile: BrandSystemProfile): EmailOnboardingConfig {
  const brandName = profile.master.brandName || 'Brand';
  const domain = profile.sourceUrl
    ? extractDisplayDomain(profile.sourceUrl)
    : `${brandName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'brand'}.com`;
  const hasHero = Boolean(profile.images && profile.images.length > 0);
  const bgColor = profile.master.colors.find((c) => /background|canvas/i.test(`${c.role} ${c.name}`));
  const bgHex = normalizeHexInput(bgColor?.hex ?? '') ?? '#FAFAFA';
  const prefersDark = pickReadableTextHex(bgHex) === '#FFFFFF';

  return {
    senderName: brandName,
    senderEmail: `hello@${domain}`,
    replyTo: `support@${domain}`,
    footerLegal: `${brandName} · ${domain}`,
    layout: 'clean-card',
    surfaceTone: prefersDark ? 'dark' : 'light',
    buttonShape: 'brand',
    headerAlignment: 'left',
    accentHex: pickBrandPrimaryHex(profile),
    includeHeroImage: hasHero,
    includeFooterLegal: true,
  };
}

export function renderCustomerEmailHtml(
  profile: BrandSystemProfile,
  config: EmailOnboardingConfig,
  draft: CustomerEmailDraft,
  options: { darkModePreview?: boolean } = {}
): string {
  const { master } = profile;
  const accentHex = normalizeHexInput(config.accentHex) ?? pickBrandPrimaryHex(profile);
  const buttonTextHex = pickReadableTextHex(accentHex);
  const buttonRadius = resolveEmailButtonRadius(profile, config.buttonShape);
  const headingFont = master.typography[0]?.family ?? 'Inter';
  const bodyFont = master.typography.find((t) => /body/i.test(t.role))?.family ?? headingFont;
  const fontStack = `'${bodyFont}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
  const headingStack = `'${headingFont}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;

  const isDark = options.darkModePreview || config.surfaceTone === 'dark';
  const outerBg = isDark
    ? '#0F0F11'
    : config.surfaceTone === 'brand-tinted'
      ? '#F2F4F8'
      : '#F5F5F7';
  const cardBg = isDark ? '#18181B' : '#FFFFFF';
  const borderHex = isDark ? '#27272A' : '#E5E7EB';
  const textPrimary = isDark ? '#F4F4F5' : '#111114';
  const textMuted = isDark ? '#A1A1AA' : '#52525B';
  const detailBg = isDark ? '#121215' : '#F8F9FA';

  const domain = extractDisplayDomain(profile.sourceUrl || master.brandName || 'brand');
  const logoSummary = resolveLogoSvgSummary(profile, domain, false);
  const headerIsBrand = config.layout === 'bold-header';
  const headerBg = headerIsBrand ? accentHex : cardBg;
  const headerText = headerIsBrand ? buttonTextHex : textPrimary;
  const headerNeedsLightLogo = pickReadableTextHex(headerBg) === '#FFFFFF';
  const logoSrc = headerNeedsLightLogo ? logoSummary.darkSrc : logoSummary.lightSrc;

  const heroImage = config.includeHeroImage ? profile.images?.[0] : undefined;
  const heroSrc = heroImage?.dataUri || heroImage?.url || '';
  const align = config.headerAlignment;

  const detailsRows = draft.details
    .map(
      (row, idx) => `
      <tr>
        <td style="padding:10px 14px;font-size:13px;color:${textMuted};border-top:${idx === 0 ? 'none' : `1px solid ${borderHex}`};">${escapeHtml(row.label)}</td>
        <td align="right" style="padding:10px 14px;font-size:13px;font-weight:600;color:${textPrimary};border-top:${idx === 0 ? 'none' : `1px solid ${borderHex}`};">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  const topAccentStrip =
    config.layout === 'editorial'
      ? `<tr><td style="height:4px;background:${accentHex};font-size:0;line-height:0;">&nbsp;</td></tr>`
      : '';
  const cardRadius = config.layout === 'editorial' ? '0px' : '12px';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="${isDark ? 'dark' : 'light'}" />
  <title>${escapeHtml(draft.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${outerBg};font-family:${fontStack};-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(draft.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${outerBg};padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background-color:${cardBg};border:1px solid ${borderHex};border-radius:${cardRadius};overflow:hidden;">
          ${topAccentStrip}
          <tr>
            <td align="${align}" style="padding:24px 32px;background-color:${headerBg};border-bottom:1px solid ${headerIsBrand ? 'rgba(255,255,255,0.12)' : borderHex};">
              <img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(master.brandName)}" height="24" style="display:inline-block;height:24px;max-width:160px;width:auto;border:0;" />
              ${
                headerIsBrand
                  ? `<div style="margin-top:16px;font-family:${headingStack};font-size:22px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:${headerText};">${escapeHtml(draft.headline)}</div>`
                  : ''
              }
            </td>
          </tr>
          ${
            heroSrc
              ? `<tr><td style="padding:0;background-color:${detailBg};border-bottom:1px solid ${borderHex};"><img src="${escapeHtml(heroSrc)}" alt="${escapeHtml(heroImage?.alt || master.brandName)}" width="600" style="display:block;width:100%;max-height:220px;object-fit:cover;border:0;" /></td></tr>`
              : ''
          }
          <tr>
            <td style="padding:28px 32px 24px;">
              ${draft.eyebrow ? `<div style="font-size:11px;line-height:16px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;color:${accentHex};margin-bottom:8px;">${escapeHtml(draft.eyebrow)}</div>` : ''}
              ${!headerIsBrand ? `<h1 style="margin:0 0 14px;font-family:${headingStack};font-size:24px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:${textPrimary};">${escapeHtml(draft.headline)}</h1>` : ''}
              <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:${textPrimary};">${escapeHtml(draft.greeting)}</p>
              ${draft.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${textMuted};">${escapeHtml(p)}</p>`).join('')}
              ${draft.details.length > 0 ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 22px;background-color:${detailBg};border:1px solid ${borderHex};border-radius:8px;">${detailsRows}</table>` : ''}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px;">
                <tr>
                  <td align="center" style="border-radius:${buttonRadius};background-color:${accentHex};">
                    <a href="${escapeHtml(draft.ctaUrl)}" target="_blank" rel="noreferrer" style="display:inline-block;padding:12px 22px;font-family:${fontStack};font-size:14px;font-weight:600;line-height:1;color:${buttonTextHex};text-decoration:none;border-radius:${buttonRadius};">${escapeHtml(draft.ctaLabel)}</a>
                  </td>
                </tr>
              </table>
              ${draft.footnote ? `<p style="margin:0;font-size:13px;line-height:1.55;color:${textMuted};">${escapeHtml(draft.footnote)}</p>` : ''}
            </td>
          </tr>
          ${
            config.includeFooterLegal
              ? `<tr><td style="padding:18px 32px;background-color:${detailBg};border-top:1px solid ${borderHex};font-size:12px;line-height:1.5;color:${textMuted};"><div>${escapeHtml(config.footerLegal)}</div><div style="margin-top:4px;">Sent by ${escapeHtml(config.senderName)} (${escapeHtml(config.senderEmail)}) · <a href="${escapeHtml(draft.ctaUrl)}" style="color:${textMuted};text-decoration:underline;">Manage preferences</a></div></td></tr>`
              : ''
          }
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderReactEmailSource(
  profile: BrandSystemProfile,
  config: EmailOnboardingConfig,
  draft: CustomerEmailDraft
): string {
  const accentHex = normalizeHexInput(config.accentHex) ?? pickBrandPrimaryHex(profile);
  const buttonTextHex = pickReadableTextHex(accentHex);
  const buttonRadius = resolveEmailButtonRadius(profile, config.buttonShape);
  const componentName = `${(profile.master.brandName || 'Brand').replace(/[^a-zA-Z0-9]/g, '') || 'Brand'}CustomerEmail`;
  const headingFont = profile.master.typography[0]?.family ?? 'Inter';

  return `import { Body, Button, Container, Head, Heading, Hr, Html, Preview, Section, Text } from '@react-email/components';

export function ${componentName}() {
  return (
    <Html>
      <Head />
      <Preview>${draft.preheader}</Preview>
      <Body style={{ backgroundColor: '${config.surfaceTone === 'dark' ? '#0F0F11' : '#F5F5F7'}', fontFamily: "'${headingFont}', -apple-system, sans-serif", padding: '28px 12px' }}>
        <Container style={{ maxWidth: '600px', backgroundColor: '${config.surfaceTone === 'dark' ? '#18181B' : '#FFFFFF'}', borderRadius: '${config.layout === 'editorial' ? '0px' : '12px'}', padding: '32px' }}>
          <Text style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: '${accentHex}' }}>
            ${draft.eyebrow}
          </Text>
          <Heading as="h1" style={{ fontSize: '24px', lineHeight: '1.25', letterSpacing: '-0.02em', color: '${config.surfaceTone === 'dark' ? '#F4F4F5' : '#111114'}' }}>
            ${draft.headline}
          </Heading>
          <Text style={{ fontSize: '15px', lineHeight: '1.6' }}>${draft.greeting}</Text>
          ${draft.paragraphs.map((p) => `<Text style={{ fontSize: '15px', lineHeight: '1.6', color: '#52525B' }}>${p}</Text>`).join('\n          ')}
          <Section style={{ marginTop: '20px', marginBottom: '20px' }}>
            <Button href="${draft.ctaUrl}" style={{ backgroundColor: '${accentHex}', color: '${buttonTextHex}', borderRadius: '${buttonRadius}', padding: '12px 22px', fontSize: '14px', fontWeight: 600 }}>
              ${draft.ctaLabel}
            </Button>
          </Section>
          <Hr style={{ borderColor: '#E5E7EB', margin: '24px 0 16px' }} />
          <Text style={{ fontSize: '12px', color: '#71717A' }}>${config.footerLegal} · ${config.senderEmail}</Text>
        </Container>
      </Body>
    </Html>
  );
}
`;
}

export function auditCustomerEmail(
  profile: BrandSystemProfile,
  config: EmailOnboardingConfig,
  draft: CustomerEmailDraft
): EmailComplianceCheck[] {
  const accentHex = normalizeHexInput(config.accentHex) ?? pickBrandPrimaryHex(profile);
  const approvedHexes = profile.master.colors
    .map((c) => normalizeHexInput(c.hex))
    .filter((h): h is string => Boolean(h));
  const paletteMatch = approvedHexes.length === 0 || approvedHexes.includes(accentHex);

  const btnText = pickReadableTextHex(accentHex);
  const ratio = contrastRatio(accentHex, btnText);
  const contrastPass = ratio >= 4.5;

  const signals = resolveVoiceSignals(profile);
  const avoidLower = signals.avoid.join(' ').toLowerCase();
  const fullCopy = `${draft.subject} ${draft.headline} ${draft.paragraphs.join(' ')} ${draft.ctaLabel}`;
  const hasForbiddenEmoji = avoidLower.includes('emoji') && /\p{Extended_Pictographic}/u.test(fullCopy);
  const hasForbiddenExclamation = avoidLower.includes('exclamation') && fullCopy.includes('!');
  const voicePass = !hasForbiddenEmoji && !hasForbiddenExclamation;
  const subjectOk = draft.subject.trim().length > 0 && draft.subject.trim().length <= 68;

  return [
    { id: 'palette', label: 'Brand hex', passed: paletteMatch, detail: paletteMatch ? `${accentHex} in palette` : `${accentHex} off-palette` },
    { id: 'contrast', label: 'CTA WCAG AA', passed: contrastPass, detail: `${ratio}:1 (${btnText})` },
    {
      id: 'voice',
      label: 'Voice rules',
      passed: voicePass,
      detail: voicePass ? signals.pronoun : hasForbiddenEmoji ? 'Remove emoji' : 'Avoid exclamation marks',
    },
    { id: 'subject', label: 'Subject length', passed: subjectOk, detail: `${draft.subject.trim().length} / 68 chars` },
  ];
}

export function mergeEmailSubLayerIntoProfile(
  profile: BrandSystemProfile,
  config: EmailOnboardingConfig,
  draft: CustomerEmailDraft
): BrandSystemProfile {
  const emailNode: BrandTreeNode = {
    id: 'node-customer-email',
    label: 'Customer Emails',
    path: '/email',
    kind: 'domain',
    contextHint: `${config.senderEmail} · 600px HTML & React Email`,
  };

  const hasEmailNode = (nodes: BrandTreeNode[]): boolean =>
    nodes.some((n) => n.path === '/email' || (n.children ? hasEmailNode(n.children) : false));

  const nextTree: BrandTreeNode[] = hasEmailNode(profile.contextTree)
    ? profile.contextTree
    : profile.contextTree.map((root, idx) =>
        idx === 0 ? { ...root, children: [...(root.children ?? []), emailNode] } : root
      );

  const buttonRadius = resolveEmailButtonRadius(profile, config.buttonShape);
  const nextSubLayer: BrandSubLayer = {
    id: 'sub-customer-email',
    name: 'Customer Emails',
    treePath: '/email',
    contextHint: `Sender: ${config.senderName} <${config.senderEmail}>`,
    goal: 'Keep transactional, onboarding, and lifecycle customer emails visually faithful to the brand design system.',
    formats: ['600px Table HTML', 'React Email TSX', 'Mobile 375px'],
    inheritedFromMaster: ['Brand SVG logo', 'Approved palette hexes', 'Voice & pronoun rules'],
    overrides: [
      { property: 'Container width', masterValue: 'Responsive fluid', layerValue: '600px centered', reason: 'Reliable rendering across Gmail, Apple Mail, and Outlook.' },
      { property: 'Layout & surface', masterValue: 'Web surface', layerValue: `${config.layout} · ${config.surfaceTone}`, reason: 'Confirmed in Email Onboarding Studio.' },
      { property: 'Primary CTA', masterValue: pickBrandPrimaryHex(profile), layerValue: `${config.accentHex} · radius ${buttonRadius}`, reason: 'High-contrast inline-styled email button.' },
    ],
    rules: [
      `Always use table-based inline CSS (max-width 600px) or @react-email/components matching ${config.layout}.`,
      `Send customer emails from ${config.senderName} <${config.senderEmail}> and include legal footer + preference link.`,
      `Keep email subject lines under 68 characters and match brand voice (${resolveVoiceSignals(profile).pronoun}).`,
    ],
  };

  const emailAsset: TaggedBrandAsset = {
    id: 'asset-customer-email-template',
    title: `Customer Email Template (${config.layout})`,
    category: 'layout',
    treePath: '/email',
    contextLabel: 'Customer Emails · Transactional & Onboarding',
    format: '600px HTML / React Email',
    tags: ['email', 'onboarding', 'transactional', 'html', 'react-email'],
    description: `Confirmed ${profile.master.brandName} customer email system (${config.layout}, ${config.surfaceTone}, accent ${config.accentHex}, CTA radius ${buttonRadius}).`,
    specCode: renderReactEmailSource(profile, config, draft),
    sourceFile: 'email-onboarding-studio',
    swatches: [config.accentHex],
  };

  return {
    ...profile,
    updatedAt: 'Updated email design system',
    contextTree: nextTree,
    subLayers: [...profile.subLayers.filter((s) => s.treePath !== '/email' && s.id !== 'sub-customer-email'), nextSubLayer],
    assets: [...profile.assets.filter((a) => a.id !== emailAsset.id), emailAsset],
  };
}
