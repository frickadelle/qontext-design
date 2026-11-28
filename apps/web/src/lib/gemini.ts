import type { ChatMessage, ContextNode, DesignBoard, DesignCanvasNode } from '../types';

const STORAGE_KEY = 'qontext_gemini_api_key';
const MODEL_ID = 'gemini-3.8-flash';

export function getGeminiApiKey(): string {
  const fromEnv = (import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim();
  if (fromEnv) return fromEnv;
  try {
    return localStorage.getItem(STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setStoredGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasEnvGeminiKey(): boolean {
  return Boolean((import.meta.env.VITE_GEMINI_API_KEY as string | undefined)?.trim());
}

export interface GeminiChatResult {
  reply: string;
  generatedNode?: Omit<DesignCanvasNode, 'id' | 'x' | 'y'>;
}

function summarizeContext(tree: ContextNode[]): string {
  const lines: string[] = [];
  for (const folder of tree) {
    lines.push(`/${folder.name}/`);
    for (const file of folder.children ?? []) {
      const snippet = (file.content ?? '').slice(0, 320).replace(/\s+/g, ' ');
      lines.push(`  - ${file.name}: ${snippet}`);
    }
  }
  return lines.join('\n');
}

export async function askGemini(params: {
  mode: 'context' | 'design';
  prompt: string;
  history: ChatMessage[];
  contextTree: ContextNode[];
  activeBoard?: DesignBoard;
}): Promise<GeminiChatResult> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const contextSummary = summarizeContext(params.contextTree);
  const systemPrompt =
    params.mode === 'design'
      ? `You are Qontext Design, an AI design systems assistant embedded inside Qontext (dark theme: #0d0d10 sidebar, #111114 surface, #27272a accent, #412bcf primary button, Geist typography).
Workspace context files:
${contextSummary}

Active canvas: "${params.activeBoard?.name ?? 'Canvas'}" with ${params.activeBoard?.nodes.length ?? 0} nodes.

Reply concisely in the user's language (max 3 short sentences).
If the user asks to create, design, draft, or add a UI element, artboard, component, note, or token card on the canvas, ALSO append a JSON block fenced with \`\`\`canvas-node ... \`\`\` matching:
{"kind":"artboard"|"component"|"note"|"context-ref","title":"Short title","subtitle":"Short subtitle","tag":"Artboard|Component|Note|Context","width":340,"height":210,"content":"Concise UI description","bullets":["Point 1","Point 2"]}`
      : `You are Qontext, an AI assistant for the FINN workspace context repository.
Here are the available files in the repository:
${contextSummary}

Answer clearly and concisely in the user's language, referencing exact file paths when relevant.`;

  const contents = [
    ...params.history.slice(-8).map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    })),
    { role: 'user', parts: [{ text: params.prompt }] },
  ];

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL_ID}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: {
          temperature: 0.5,
          maxOutputTokens: 700,
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const rawText =
    data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')?.trim() ||
    'No response returned.';

  const match = rawText.match(/```canvas-node\s*([\s\S]*?)```/);
  let generatedNode: Omit<DesignCanvasNode, 'id' | 'x' | 'y'> | undefined;
  let cleanReply = rawText;

  if (match) {
    cleanReply = rawText.replace(match[0], '').trim() || 'Added a new frame to your canvas.';
    try {
      const parsed = JSON.parse(match[1]) as Partial<DesignCanvasNode>;
      generatedNode = {
        kind:
          parsed.kind === 'component' ||
          parsed.kind === 'note' ||
          parsed.kind === 'context-ref'
            ? parsed.kind
            : 'artboard',
        title: parsed.title || 'Generated Frame',
        subtitle: parsed.subtitle || 'Generated with Gemini',
        tag: parsed.tag || 'Draft',
        width: typeof parsed.width === 'number' ? parsed.width : 340,
        height: typeof parsed.height === 'number' ? parsed.height : 210,
        content: parsed.content || '',
        bullets: Array.isArray(parsed.bullets) ? parsed.bullets.slice(0, 4) : undefined,
      };
    } catch {
      // ignore malformed JSON block
    }
  }

  return { reply: cleanReply, generatedNode };
}
