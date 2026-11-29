export type NavSection =
  | 'context'
  | 'changes'
  | 'sources'
  | 'clients'
  | 'design'
  | 'assets'
  | 'analytics'
  | 'billing';

export interface ContextNode {
  id: string;
  name: string;
  type: 'folder' | 'file';
  updatedAt?: string;
  content?: string;
  children?: ContextNode[];
}

export interface DataSourceRow {
  id: string;
  name: string;
  provider: 'confluence' | 'slack' | 'website' | 'notion' | 'gdrive' | 'linear';
  syncFrequency: string;
  lastSync?: string;
  syncStatus: 'Sync enabled' | 'Not configured';
  continuousUpdates: 'Disabled' | 'Enabled' | null;
}

export interface ApiKeyRow {
  id: string;
  name: string;
  subtitle: string;
  maskedKey: string;
  status: 'Active' | 'Expired';
  createdBy: string;
  createdAt: string;
  expiry: string;
}

export type CanvasNodeKind =
  | 'artboard'
  | 'component'
  | 'token-set'
  | 'note'
  | 'context-ref'
  | 'vector';

export type ChatModelId = 'f13-espresso' | 'gemini-3.8-flash';

export interface DesignCanvasNode {
  id: string;
  kind: CanvasNodeKind;
  title: string;
  subtitle?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  tag?: string;
  accent?: string;
  contextPath?: string;
  content?: string;
  swatches?: { name: string; hex: string }[];
  bullets?: string[];
  svg?: string;
  photoDataUrl?: string;
  model?: string;
  prompt?: string;
}

export interface DesignBoard {
  id: string;
  name: string;
  description: string;
  updatedAt: string;
  linkedContext: string[];
  nodes: DesignCanvasNode[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  model?: ChatModelId;
  referenceImage?: string;
  svg?: string;
  photoDataUrl?: string;
  durationMs?: number;
}
