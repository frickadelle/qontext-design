import type { BrandSystemProfile, OnboardingTrack } from '../types/brandSystem';

export interface OnboardingTrackOption {
  id: OnboardingTrack;
  title: string;
  hint: string;
  placeholder: string;
}

export const ONBOARDING_TRACKS: OnboardingTrackOption[] = [
  {
    id: 'existing-brand',
    title: 'Brand PDF / URL',
    hint: 'Upload your brand book or paste a URL',
    placeholder:
      'Optional: Tell the agent which channels/repos you have (e.g. Customer Portal, Internal Tooling, Instagram, TV) and what is missing in your PDF...',
  },
  {
    id: 'scattered-assets',
    title: 'Loose Assets',
    hint: 'Drop a logo, screenshots, CSS or notes',
    placeholder:
      'Optional: Tell the agent what patterns to cluster (buttons, fonts, colors) and which channels you need...',
  },
  {
    id: 'intent-starter',
    title: 'From Intent',
    hint: 'No Canva/logo generator — start from audience & tone',
    placeholder:
      'Describe your target audience, tone rules (e.g. no emojis, informal Du), and repos/channels...',
  },
];

/**
 * Real FINN Brand Book 2025 extraction produced by Gemini 3.8 Flash from
 * FINN_Brand_Book_2025.pdf (112 pages + visual spreads p.24, 25, 41, 44, 67, 76).
 */
export const SAMPLE_BRAND_PROFILES: Record<OnboardingTrack, BrandSystemProfile> = {
  'existing-brand': {
    id: 'finn',
    updatedAt: 'Extracted from FINN_Brand_Book_2025.pdf + finn.com',
    track: 'existing-brand',
    sourceSummary: 'FINN_Brand_Book_2025.pdf · finn.com extracted SVG',
    sourceUrl: 'https://www.finn.com/de-DE',
    logos: {
      onLight: {
        surface: 'light',
        sourceUrl: 'https://www.finn.com/de-DE',
        svgMarkup:
          '<svg xmlns="http://www.w3.org/2000/svg" width="75" height="26" viewBox="0 0 75 26" aria-label="Auto Abo von FINN" role="img"><g clip-path="url(#FINN-black_svg__a)"><path fill="#191919" fill-rule="evenodd" d="M0 26V0h16.604v6.245H6.319v4.617h7.941v6.245H6.32V26zM26.454 0h-6.32v26h6.32zm17.949 13.19V0h6.319v26h-5.073l-9.355-14.17V26h-6.31V0h5.785zm24.278 0V0H75v26h-5.083l-9.345-14.17V26h-6.32V0h5.795z" clip-rule="evenodd"></path></g><defs><clipPath id="FINN-black_svg__a"><path fill="#fff" d="M0 0h75v26H0z"></path></clipPath></defs></svg>',
      },
      onDark: {
        surface: 'dark',
        sourceUrl: 'https://www.finn.com/de-DE',
        svgMarkup:
          '<svg xmlns="http://www.w3.org/2000/svg" width="75" height="26" viewBox="0 0 75 26" aria-label="Auto Abo von FINN" role="img"><g clip-path="url(#FINN-white_svg__a)"><path fill="#FFFFFF" fill-rule="evenodd" d="M0 26V0h16.604v6.245H6.319v4.617h7.941v6.245H6.32V26zM26.454 0h-6.32v26h6.32zm17.949 13.19V0h6.319v26h-5.073l-9.355-14.17V26h-6.31V0h5.785zm24.278 0V0H75v26h-5.083l-9.345-14.17V26h-6.32V0h5.795z" clip-rule="evenodd"></path></g><defs><clipPath id="FINN-white_svg__a"><path fill="#fff" d="M0 0h75v26H0z"></path></clipPath></defs></svg>',
      },
    },
    contextTree: [
      {
        id: 'node-root',
        label: 'FINN',
        path: '/',
        kind: 'root',
        contextHint: 'Meta-design system inherited everywhere',
        children: [
          {
            id: 'node-portal',
            label: 'Customer Portal',
            path: '/portal',
            kind: 'domain',
            contextHint: 'Next.js frontend repo',
            children: [
              {
                id: 'node-portal-checkout',
                label: 'Landing & 5-Min Checkout',
                path: '/portal/checkout',
                kind: 'surface',
                contextHint: 'Conversion flows',
              },
            ],
          },
          {
            id: 'node-internal',
            label: 'Internal Tooling',
            path: '/internal-tooling',
            kind: 'domain',
            contextHint: 'Sally · BAAM · Fleet Ops',
          },
          {
            id: 'node-social',
            label: 'Social Media',
            path: '/social',
            kind: 'domain',
            contextHint: 'Instagram (1:1 · 9:16 · 16:9) · LinkedIn',
          },
          {
            id: 'node-film',
            label: 'Brand Film & TV',
            path: '/brand-film-tv',
            kind: 'domain',
            contextHint: 'TV / CTV · 16:9 Broadcast',
          },
        ],
      },
    ],
    master: {
      brandName: 'FINN',
      tagline: 'Einfach Auto fahren — Alles Inklusive. Außer Tanken.',
      completenessScore: 86,
      intent: {
        targetAudience:
          'Adult drivers aged 25–55 seeking flexible 6–12 month all-inclusive car subscriptions without ownership hassles.',
        brandValues: ['Freedom', 'Simplicity', 'Trust'],
        toneKeywords: ['Casual yet serious', 'Customer-centric', 'Progressive', 'Approachable'],
        signals: {
          pronoun: 'Du (informal, approachable)',
          headingCase: 'Sentence case',
          ctaVerbs: ['Entdecken', 'Konfigurieren', 'Abonnieren', 'Vergleichen', 'Losfahren'],
          avoid: ['Emojis', 'Exclamation marks', 'Auto-leasing jargon'],
          axes: [
            { id: 'formality', left: 'Formal', right: 'Casual', value: 4 },
            { id: 'warmth', left: 'Matter-of-fact', right: 'Friendly', value: 4 },
            { id: 'seriousness', left: 'Playful', right: 'Serious', value: 4 },
            { id: 'directness', left: 'Expressive', right: 'Direct', value: 5 },
          ],
        },
        voiceRules: [
          'Core claim: "Einfach Auto fahren" + subhead "Alles Inklusive. Außer Tanken."',
          'Strictly NO emojis anywhere in UI or brand communication (use Google Material Icons filled).',
          'Human-first, transparent, zero jargon — "Emma Watson" persona mix (Explorer + Everyman + Competence).',
          'Logotype clearspace: 0.5y height · min 60px digital / 25mm print · #1A1A1A or #FFFFFF only.',
        ],
      },
      colors: [
        { name: 'FINN Black', role: '--finn-black', hex: '#1A1A1A', usage: 'Primary text, headers & logo' },
        { name: 'FINN White', role: '--finn-white', hex: '#FAFAFA', usage: 'Main portal & print canvas' },
        { name: 'Pure White', role: '--surface-card', hex: '#FFFFFF', usage: 'Cards & inverted text' },
        { name: 'Trusted Blue', role: '--action-primary', hex: '#0072EA', usage: 'Primary CTAs & links' },
        { name: 'Blue Pressed', role: '--action-pressed', hex: '#0167D4', usage: 'Active button state' },
        { name: 'Available Green', role: '--status-ok', hex: '#26BC58', usage: 'Available cars & success' },
        { name: 'Status Orange', role: '--status-warn', hex: '#E88F3D', usage: 'Reservations & attention' },
        { name: 'New Red', role: '--status-error', hex: '#E71D3F', usage: 'Errors & urgent alerts' },
      ],
      typography: [
        { role: 'Hero Headline', family: "Suisse Int'l", weight: 'Semibold', size: '48px', lineHeight: '1.1', sample: 'Einfach Auto fahren.' },
        { role: 'Section Heading', family: "Suisse Int'l", weight: 'Book', size: '32px', lineHeight: '1.2', sample: 'Rundum-Sorglos Autofahren' },
        { role: 'Subtitle / Action', family: 'Inter', weight: 'Medium', size: '20px', lineHeight: '1.3', sample: 'Alles inklusive. Außer Tanken.' },
        { role: 'Body Regular', family: 'Inter', weight: 'Regular', size: '16px', lineHeight: '1.5', sample: 'Life-changingly simple car subscriptions delivered to your door.' },
        { role: 'UI Micro / Filter', family: 'Inter', weight: 'Medium', size: '12px', lineHeight: '1.2', sample: 'FILTER OPTIONS · 12 MONATE' },
      ],
      spacing: [
        { token: '--space-xs', value: '4px', usage: 'Tight control gaps' },
        { token: '--space-sm', value: '8px', usage: 'Default element rhythm' },
        { token: '--space-md', value: '16px', usage: 'Card & section spacing' },
        { token: '--space-lg', value: '24px', usage: 'Layout containers' },
        { token: '--radius-ui', value: '2–4px', usage: 'Subtle crisp UI corners (p.67)' },
      ],
      gaps: [
        {
          id: 'gap-internal-tooling',
          title: 'Internal Tooling density rules missing in Brand PDF (Sally / BAAM)',
          severity: 'high',
          targetPath: '/internal-tooling',
          suggestion: 'Formalize compact 28–32px controls, 36px max table rows, and subtle #E9EAEC borders.',
        },
        {
          id: 'gap-tv-endcard',
          title: 'Broadcast TV endcard duration & sonic trigger not specified',
          severity: 'medium',
          targetPath: '/brand-film-tv',
          suggestion: 'Define 2.5s–3s end-slate lockup, legal disclaimer positioning, and sonic cue.',
        },
      ],
    },
    subLayers: [
      {
        id: 'sub-portal',
        name: 'Customer Portal',
        treePath: '/portal',
        contextHint: 'Next.js web portal frontend',
        goal: 'Effortless 5-minute subscription checkout with high visual clarity',
        formats: ['Responsive Web', 'Mobile Web'],
        inheritedFromMaster: ["Suisse Int'l & Inter", 'Trusted Blue #0072EA', 'No-shadow policy'],
        overrides: [
          { property: 'CTA Button Height', masterValue: '40px default', layerValue: '48px prominent', reason: 'Conversion ergonomics on landing & checkout' },
          { property: 'Elevation Shadows', masterValue: 'Flat 0px', layerValue: '8% opacity Y=2px blur 15px (modals only)', reason: 'Prohibited on cards/buttons; only floating overlays (p.62–65)' },
        ],
        rules: [
          'Primary CTAs strictly use Trusted Blue (#0072EA) with 2–4px border radius.',
          'Never use heavy drop shadows on static cards or vehicle tiles.',
        ],
      },
      {
        id: 'sub-internal',
        name: 'Internal Tooling (Sally / BAAM)',
        treePath: '/internal-tooling',
        contextHint: 'Derived Gap · Sally & BAAM ops',
        goal: 'High information throughput (35+ actions/screen) without visual fatigue',
        formats: ['Desktop 1440px+ Dense Tables'],
        inheritedFromMaster: ['Inter typography', 'Functional status colors (#26BC58, #E88F3D, #E71D3F)', 'Flat borders'],
        overrides: [
          { property: 'Button & Row Height', masterValue: '48px portal CTA', layerValue: '28–32px controls · ≤36px rows', reason: 'Fit multi-record fleet operations without giant buttons' },
          { property: 'Headings Font', masterValue: "Suisse Int'l display", layerValue: 'Inter Medium / SemiBold', reason: 'Compact tabular legibility in operational grids' },
        ],
        rules: [
          'Use hairline borders instead of heavily padded marketing cards.',
          'Keep badges compact (12px Inter, 2px radius) with muted semantic tints.',
        ],
      },
      {
        id: 'sub-social',
        name: 'Social Media (Instagram & LinkedIn)',
        treePath: '/social',
        contextHint: 'Instagram · LinkedIn Creative',
        goal: 'Human-first driving storytelling with harmonized car-matched backgrounds',
        formats: ['Square 1:1', 'Vertical 9:16', 'Landscape 16:9'],
        inheritedFromMaster: ["FINN logotype clearspace 0.5y", "Suisse Int'l headlines", 'Warm daylight grading'],
        overrides: [
          { property: 'Card Background', masterValue: '#FAFAFA / #1A1A1A', layerValue: 'HSB sampled from car photo (±10% brightness)', reason: 'Chromatic harmony between vehicle and frame (p.28–38)' },
        ],
        rules: [
          'Minimum 20% human presence or relatable hand/interaction visible in car shots.',
          'Always show the official FINN dummy license plate on featured vehicles.',
        ],
      },
      {
        id: 'sub-tv',
        name: 'Brand Film & TV Commercials',
        treePath: '/brand-film-tv',
        contextHint: 'TV / CTV Broadcast',
        goal: 'Warm, authentic everyday European life — zero luxury-car clichés',
        formats: ['16:9 4K Broadcast (20s / 30s)', '9:16 Digital Cutdowns'],
        inheritedFromMaster: ['Claim "Einfach Auto fahren"', 'Emma Watson persona warmth', 'Natural daylight'],
        overrides: [
          { property: 'Color Grading', masterValue: 'Neutral sRGB', layerValue: 'Warm yellow highlights · greenish shadows · fine 35mm grain', reason: 'Approachable human warmth on TV screens (p.60)' },
        ],
        rules: [
          'Shoot in golden-hour or soft morning light; avoid harsh midday glare.',
          'Zero aggressive driving maneuvers or loud discount-dealer voiceovers.',
        ],
      },
    ],
    assets: [
      {
        id: 'asset-portal-cta',
        title: 'Portal Primary Conversion Button',
        category: 'component',
        treePath: '/portal/checkout',
        contextLabel: 'Customer Portal · Checkout',
        format: 'Responsive Web',
        tags: ['button', 'cta', 'portal', 'checkout', 'trusted-blue', 'react', 'html'],
        description:
          'Primary 48px conversion button for FINN Customer Portal funnels. Uses Trusted Blue (#0072EA, pressed #0167D4), crisp 2–4px border radius, flat styling with zero drop shadow.',
        specCode: `<button class="inline-flex h-12 items-center justify-center rounded-[4px] bg-[#0072EA] px-6 text-[15px] font-medium text-white hover:bg-[#0167D4] transition-colors">\n  Auto konfigurieren\n</button>`,
        sourceFile: 'FINN_Brand_Book_2025.pdf · p.25, 44, 67',
        detectedPattern: 'Trusted Blue CTA + 2–4px radius + flat border rule across UI & corner guidelines',
      },
      {
        id: 'asset-portal-shadow',
        title: 'Overlay-Only Subtle Elevation Shadow',
        category: 'token',
        treePath: '/portal',
        contextLabel: 'Customer Portal',
        format: 'CSS Token',
        tags: ['shadow', 'elevation', 'modal', 'dropdown', 'portal', 'css'],
        description:
          'Strict shadow rule: prohibited on static cards, containers, or buttons. Allowed ONLY on floating modals and dropdowns using 8% black opacity, Y=2px, 15px blur.',
        specCode: `/* Allowed ONLY for floating modals & dropdowns (p.62–65) */\n.finn-overlay-shadow {\n  box-shadow: 0 2px 15px rgba(26, 26, 26, 0.08);\n}`,
        sourceFile: 'FINN_Brand_Book_2025.pdf · p.62–65',
        detectedPattern: 'Explicit prohibition of standard drop shadows with single overlay exception',
      },
      {
        id: 'asset-ops-pill',
        title: 'Compact Internal Ops Button & Status Pill',
        category: 'component',
        treePath: '/internal-tooling',
        contextLabel: 'Internal Tooling (Sally / BAAM)',
        format: 'Desktop Dense',
        tags: ['internal-tooling', 'sally', 'baam', 'button', 'badge', 'compact', 'table'],
        description:
          'Compact 28px action control & 12px Inter status pill derived for Sally/BAAM ops grids. Uses FINN functional colors (#26BC58 Available, #E88F3D Pending, #E71D3F Error) with 2px radius.',
        specCode: `<div class="inline-flex items-center gap-2">\n  <span class="inline-flex h-5 items-center rounded-[2px] bg-[#26BC58]/15 px-1.5 text-[12px] font-medium text-[#26BC58]">Available</span>\n  <button class="inline-flex h-7 items-center rounded-[4px] bg-[#0072EA] px-2.5 text-[12.5px] font-medium text-white hover:bg-[#0167D4]">Approve swap</button>\n</div>`,
        sourceFile: 'Derived from FINN Functional Colors · p.25',
        detectedPattern: 'Derived density override (48px → 28px) inheriting FINN functional palette',
      },
      {
        id: 'asset-social-colormatch',
        title: 'HSB Color-Matched Social Ad Frame',
        category: 'layout',
        treePath: '/social',
        contextLabel: 'Social Media · Instagram & LinkedIn',
        format: '1:1 · 9:16 · 16:9',
        tags: ['social', 'instagram', 'linkedin', 'color-match', 'hsb', 'ad', 'layout'],
        description:
          'Social creative frame where background color is sampled from the featured car/scene and shifted ±10% HSB brightness for visual harmony. Requires ≥20% human presence and FINN dummy license plate.',
        sourceFile: 'FINN_Brand_Book_2025.pdf · p.28–38, 76',
        detectedPattern: 'HSB ±10% car-sampled backdrop system across online ad layouts',
      },
      {
        id: 'asset-tv-grading',
        title: 'TV Commercial Look & Feel · Grading & Light',
        category: 'motion',
        treePath: '/brand-film-tv',
        contextLabel: 'Brand Film & TV',
        format: '16:9 Broadcast',
        tags: ['tv', 'commercial', 'fernsehwerbung', 'film', 'grading', 'daylight', '35mm'],
        description:
          'Cinematic look & feel for FINN TV spots: warm natural golden-hour or soft morning light, warm yellow highlights with subtle greenish shadow roll-off and fine 35mm grain. Everyday relatable human moments; zero aggressive driving.',
        sourceFile: 'FINN_Brand_Book_2025.pdf · p.46–60',
        detectedPattern: 'Shared human-first warmth & film grading rules across photography & broadcast',
      },
      {
        id: 'asset-global-icons',
        title: 'Material Icons Only · Zero Emojis Rule',
        category: 'voice-rule',
        treePath: '/',
        contextLabel: 'FINN Master DNA (Global)',
        tags: ['icons', 'material-icons', 'no-emojis', 'voice', 'styling', 'global'],
        description:
          'Standardize all UI and brand icons on Google Material Design Icons (filled variant). Emojis are strictly banned across all digital interfaces, emails, and campaigns.',
        sourceFile: 'FINN_Brand_Book_2025.pdf · p.69',
        detectedPattern: 'Explicit zero-emoji policy paired with Google Material Icons filled spec',
      },
    ],
  },
  'scattered-assets': {
    id: 'preset-scattered',
    updatedAt: 'Sample · Clustered from 4 loose files',
    track: 'scattered-assets',
    sourceSummary: 'logo-chatgpt.png · landing.png · pricing.png · notes.md',
    contextTree: [
      {
        id: 'sc-root',
        label: 'Veloce · Master DNA',
        path: '/',
        kind: 'root',
        contextHint: 'Synthesized from 4 uploads',
        children: [
          { id: 'sc-web', label: 'Marketing Website', path: '/web', kind: 'domain', contextHint: 'Repo: veloce-site' },
          { id: 'sc-app', label: 'Product App', path: '/app', kind: 'domain', contextHint: 'Repo: veloce-app' },
        ],
      },
    ],
    master: {
      brandName: 'Veloce',
      tagline: 'Clustered from loose logo, screenshots & notes into one clean system',
      completenessScore: 68,
      intent: {
        targetAudience: 'Early-adopter B2B teams',
        brandValues: ['Fast', 'Clean', 'Minimalist'],
        toneKeywords: ['Crisp', 'Direct'],
        voiceRules: ['Keep headlines 3–6 words in sentence case.'],
      },
      colors: [
        { name: 'Obsidian', role: '--bg', hex: '#0F1115', usage: 'Dark canvas' },
        { name: 'Cobalt', role: '--primary', hex: '#3B82F6', usage: 'Primary buttons' },
        { name: 'Mint', role: '--accent', hex: '#10B981', usage: 'Status badges' },
      ],
      typography: [
        { role: 'Heading', family: 'Plus Jakarta Sans', weight: '600', size: '28px', lineHeight: '1.2', sample: 'Ship without friction.' },
        { role: 'Body', family: 'Inter', weight: '400', size: '14px', lineHeight: '1.5', sample: 'Clean product copy.' },
      ],
      spacing: [{ token: '--radius-btn', value: '10px', usage: 'Normalized from 8px/14px' }],
      gaps: [
        {
          id: 'gap-sc-1',
          title: 'Conflicting button radii in uploads (8px vs 14px)',
          severity: 'high',
          targetPath: '/web',
          suggestion: 'Standardize interactive controls to 10px radius.',
        },
      ],
    },
    subLayers: [
      {
        id: 'sub-sc-web',
        name: 'Marketing Website',
        treePath: '/web',
        contextHint: 'Repo: veloce-site',
        goal: 'Unified SaaS conversion pages',
        inheritedFromMaster: ['Obsidian', 'Cobalt', 'Plus Jakarta Sans'],
        overrides: [{ property: 'Button Radius', masterValue: '8px / 14px', layerValue: '10px unified', reason: 'Resolved conflict across screenshots' }],
        rules: ['Use Cobalt exclusively for primary actions.'],
      },
    ],
    assets: [
      {
        id: 'asset-sc-btn',
        title: 'Normalized Primary Button',
        category: 'component',
        treePath: '/web',
        contextLabel: 'Marketing Website',
        tags: ['button', 'web', 'normalized'],
        description: 'Clustered from 3 buttons across uploaded screenshots with unified 10px radius.',
        specCode: `<button class="h-10 rounded-[10px] bg-[#3B82F6] px-4 text-sm font-medium text-white">Start free trial</button>`,
      },
    ],
  },
  'intent-starter': {
    id: 'preset-intent',
    updatedAt: 'Sample · Derived from brief',
    track: 'intent-starter',
    sourceSummary: 'Audience & Tone Brief (No blank Canva editor)',
    contextTree: [
      {
        id: 'in-root',
        label: 'Northstar · Master DNA',
        path: '/',
        kind: 'root',
        contextHint: 'Engineering-first intent',
        children: [
          { id: 'in-app', label: 'Web App & Docs', path: '/app', kind: 'domain', contextHint: 'Repo: northstar-web' },
        ],
      },
    ],
    master: {
      brandName: 'Northstar',
      tagline: 'Intent-first developer brand baseline',
      completenessScore: 58,
      intent: {
        targetAudience: 'Engineering leads who value precision',
        brandValues: ['Precision', 'Zero clutter'],
        toneKeywords: ['Technical', 'Understated'],
        voiceRules: ['Zero hype adjectives and zero exclamation marks.'],
      },
      colors: [
        { name: 'Graphite', role: '--bg', hex: '#111114', usage: 'Primary dark surface' },
        { name: 'Violet', role: '--primary', hex: '#412BCF', usage: 'Primary focused CTA' },
      ],
      typography: [
        { role: 'Heading', family: 'Geist', weight: '600', size: '36px', lineHeight: '1.15', sample: 'Deterministic brand enforcement.' },
        { role: 'Subheading', family: 'Geist', weight: '500', size: '22px', lineHeight: '1.3', sample: 'Structured tokens for every surface.' },
        { role: 'Body', family: 'Inter', weight: '400', size: '16px', lineHeight: '1.5', sample: 'Clean product copy across apps and docs.' },
        { role: 'Caption', family: 'Inter', weight: '500', size: '13px', lineHeight: '1.4', sample: 'UI labels and metadata' },
      ],
      spacing: [{ token: '--radius', value: '8px', usage: 'Buttons & inputs' }],
      gaps: [
        {
          id: 'gap-in-logo',
          title: 'Upload an existing logo or URL when ready',
          severity: 'high',
          targetPath: '/',
          suggestion: 'Qontext is not a logo generator — drop your SVG or Brand PDF anytime.',
        },
      ],
    },
    subLayers: [],
    assets: [
      {
        id: 'asset-in-voice',
        title: 'Zero-Hype Engineering Voice',
        category: 'voice-rule',
        treePath: '/',
        contextLabel: 'Northstar Master DNA',
        tags: ['voice', 'copy', 'no-exclamation'],
        description: 'Factual, concise product copy with zero exclamation marks.',
      },
    ],
  },
};
