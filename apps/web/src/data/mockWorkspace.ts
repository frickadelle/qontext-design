import type { ApiKeyRow, ContextNode, DataSourceRow, DesignBoard } from '../types';

export const INITIAL_CONTEXT_TREE: ContextNode[] = [
  {
    id: 'folder-baam',
    name: 'baam',
    type: 'folder',
    children: [
      {
        id: 'doc_5oy6cfax98jh96',
        name: 'brand-system.md',
        type: 'file',
        updatedAt: 'Updated 2h ago',
        content: `# FINN Brand & Product Context

## Core Design Principles
- **Clarity first**: Customer-facing flows prioritize zero-friction subscription transparency.
- **High-density operator UI**: Internal tools (Sally, BAAM, Active Fleet) favor compact dark surfaces, crisp 1px borders, and keyboard shortcuts.
- **Consistent semantic status**: Emerald for synced/active, amber for expiring/review-needed, indigo for primary AI actions.

## Tone & Copywriting
- Direct, helpful, zero jargon in customer communication.
- Concise action labels in product UI (2–3 words max).
`,
      },
      {
        id: 'doc-baam-ops',
        name: 'baam-workflows.md',
        type: 'file',
        updatedAt: 'Updated yesterday',
        content: `# BAAM Automation Workflows

## Scope
Covers automated triage, final invoice verification, and escalation routing across Operations.

## Key Metrics
- First Response Time (FRT) target: < 4h
- Auto-resolution quality bar: > 96% QA pass rate
`,
      },
    ],
  },
  {
    id: 'folder-cancellation',
    name: 'cancellation',
    type: 'folder',
    children: [
      {
        id: 'doc-cancel-policy',
        name: 'cancellation-policy.md',
        type: 'file',
        updatedAt: 'Updated 3d ago',
        content: `# Cancellation Policy

Standard subscription return windows, notice periods, and early termination fee formulas.
`,
      },
    ],
  },
  {
    id: 'folder-faq',
    name: 'faq',
    type: 'folder',
    children: [
      {
        id: 'doc-faq-delivery',
        name: 'delivery-handover.md',
        type: 'file',
        updatedAt: 'Updated 5d ago',
        content: `# Delivery & Handover FAQ

Answers regarding delivery slots, ID verification, and handover protocols.
`,
      },
    ],
  },
  {
    id: 'folder-fq',
    name: 'fQ',
    type: 'folder',
    children: [
      {
        id: 'doc-fq-overview',
        name: 'overview.md',
        type: 'file',
        updatedAt: 'Updated 1w ago',
        content: `# fQ Knowledge Index

Central index for frequently asked internal operations questions.
`,
      },
    ],
  },
  {
    id: 'folder-payments',
    name: 'payments',
    type: 'folder',
    children: [
      {
        id: 'doc-pay-invoice',
        name: 'final-invoice-rules.md',
        type: 'file',
        updatedAt: 'Updated 4d ago',
        content: `# Final Invoice Rules

Damage appraisal thresholds, mileage reconciliation, and SEPA billing schedules.
`,
      },
    ],
  },
  {
    id: 'folder-sally',
    name: 'sally',
    type: 'folder',
    children: [
      {
        id: 'doc-sally-ui',
        name: 'sally-chat-guidelines.md',
        type: 'file',
        updatedAt: 'Updated 1d ago',
        content: `# Sally Chat UI & Handoff Guidelines

## Layout
- Compact 3-pane workspace with live context inspector
- Persistent thread history with inline action approvals
`,
      },
    ],
  },
  {
    id: 'folder-swaps',
    name: 'swaps',
    type: 'folder',
    children: [
      {
        id: 'doc-swaps-flow',
        name: 'vehicle-swap-process.md',
        type: 'file',
        updatedAt: 'Updated 6d ago',
        content: `# Vehicle Swap Process

Step-by-step coordination between Active Fleet, Logistics, and Customer Care.
`,
      },
    ],
  },
];

export const INITIAL_SOURCES: DataSourceRow[] = [
  {
    id: 'src-1',
    name: 'Maxi',
    provider: 'confluence',
    syncFrequency: 'Weekly',
    lastSync: 'Last sync: 5 days ago',
    syncStatus: 'Sync enabled',
    continuousUpdates: 'Disabled',
  },
  {
    id: 'src-2',
    name: 'Maxi',
    provider: 'slack',
    syncFrequency: '—',
    syncStatus: 'Not configured',
    continuousUpdates: null,
  },
  {
    id: 'src-3',
    name: 'FINN Help Center',
    provider: 'website',
    syncFrequency: 'Weekly',
    lastSync: 'Last sync: 5 days ago',
    syncStatus: 'Sync enabled',
    continuousUpdates: 'Disabled',
  },
];

export const INITIAL_API_KEYS: ApiKeyRow[] = [
  {
    id: 'key-1',
    name: 'jan test',
    subtitle: 'Inherits permissions',
    maskedKey: 'q_sk_68f5...',
    status: 'Expired',
    createdBy: 'Jan Heiselbetz',
    createdAt: 'Aug 10, 2026',
    expiry: 'Aug 17, 2026',
  },
];

export const INITIAL_DESIGN_BOARDS: DesignBoard[] = [
  {
    id: 'board-workspace',
    name: 'Product UI Canvas',
    description: 'Context-grounded design workspace powered by your Qontext repository.',
    updatedAt: 'Edited just now',
    linkedContext: ['/baam/brand-system.md', '/sally/sally-chat-guidelines.md'],
    nodes: [
      {
        id: 'node-tokens',
        kind: 'token-set',
        title: 'Design Tokens',
        subtitle: 'Synced from /baam/brand-system.md',
        tag: 'Synced',
        x: 48,
        y: 52,
        width: 280,
        height: 224,
        swatches: [
          { name: 'Sidebar', hex: '#0d0d10' },
          { name: 'Background', hex: '#111114' },
          { name: 'Secondary', hex: '#27272a' },
          { name: 'Primary', hex: '#412bcf' },
          { name: 'Primary Text', hex: '#8b96fd' },
          { name: 'Status Live', hex: '#00d294' },
        ],
      },
      {
        id: 'node-artboard-1',
        kind: 'artboard',
        title: 'Hero Artboard · Desktop 1440',
        subtitle: 'Generated from workspace context',
        tag: 'Artboard',
        x: 372,
        y: 52,
        width: 390,
        height: 260,
        content:
          'Context-aware interface preview inheriting typography, dark surfaces, and component spacing directly from Qontext.',
        bullets: [
          'Auto-inherits verified brand copy & constraints',
          'Live token binding to Structure rules',
          'Exportable React + Tailwind components',
        ],
      },
      {
        id: 'node-context-ref',
        kind: 'context-ref',
        title: 'Linked Context Rule',
        subtitle: '/baam/brand-system.md',
        tag: 'Context',
        contextPath: '/baam/brand-system.md',
        x: 48,
        y: 312,
        width: 280,
        height: 152,
        content:
          'Internal tools favor compact dark surfaces (#111114), crisp 1px borders (#29292b), and indigo (#3e2cc7) primary actions.',
      },
      {
        id: 'node-note',
        kind: 'note',
        title: 'Hackathon Exploration',
        subtitle: 'Drag cards or add new frames',
        tag: 'Note',
        x: 372,
        y: 344,
        width: 390,
        height: 120,
        content:
          'Use the toolbar above to drop new artboards, UI components, or context notes onto this canvas — or prompt the Design Chat on the right.',
      },
    ],
  },
  {
    id: 'board-components',
    name: 'Component Kit',
    description: 'Reusable Qontext UI primitives ready for rapid prototyping.',
    updatedAt: 'Edited 12m ago',
    linkedContext: ['/baam/brand-system.md'],
    nodes: [
      {
        id: 'node-comp-buttons',
        kind: 'component',
        title: 'Button Primitives',
        subtitle: 'Primary, Secondary, Ghost',
        tag: 'Component',
        x: 64,
        y: 64,
        width: 320,
        height: 185,
        content: 'Primary (#3e2cc7), Secondary (#1b1b1e + 1px #29292b), Ghost (hover #212126).',
      },
      {
        id: 'node-comp-badges',
        kind: 'component',
        title: 'Semantic Badges',
        subtitle: 'Status pills & indicators',
        tag: 'Component',
        x: 424,
        y: 64,
        width: 320,
        height: 185,
        content: 'Sync enabled (emerald), Expired (amber), New (indigo), Disabled (neutral zinc).',
      },
    ],
  },
  {
    id: 'board-flows',
    name: 'User Flows',
    description: 'End-to-end journey frames grounded in customer care policies.',
    updatedAt: 'Edited 1h ago',
    linkedContext: ['/cancellation/cancellation-policy.md', '/payments/final-invoice-rules.md'],
    nodes: [
      {
        id: 'node-flow-1',
        kind: 'artboard',
        title: 'Step 1 · Intent Capture',
        subtitle: 'Context-verified prompt flow',
        tag: 'Flow',
        x: 64,
        y: 80,
        width: 300,
        height: 200,
        content: 'Pulls active subscription rules from /payments/final-invoice-rules.md before rendering UI options.',
      },
      {
        id: 'node-flow-2',
        kind: 'artboard',
        title: 'Step 2 · Resolution Preview',
        subtitle: 'Interactive confirmation card',
        tag: 'Flow',
        x: 416,
        y: 80,
        width: 300,
        height: 200,
        content: 'Renders transparent breakdown with 1-click approval and automatic Qontext audit trail.',
      },
    ],
  },
];
