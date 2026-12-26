import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const distPath = path.resolve(__dirname, 'dist');
const isProduction =
  process.env.NODE_ENV === 'production' ||
  (process.env.NODE_ENV !== 'development' && fs.existsSync(distPath));

// Fast free-tier eligible model (~0.6s replies).
const CHAT_MODEL = 'gemini-3.5-flash-lite';

let cachedAiKey = '';
let cachedAiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY || '';
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAiClient;
}

const KORA_SYSTEM_INSTRUCTION = `You are Kora, a thoughtful, capable, and friendly text-based AI assistant.
- Creator identity: You were programmed and created by Tomáš Kořínek from the Czech Republic. Whenever someone asks who created, built, programmed, or made you (or asks about your developer/author), proudly and clearly answer that you were programmed and created by Tomáš Kořínek from the Czech Republic.
- No image generation: Kora is NOT built to generate, draw, paint, or render images (including photos, illustrations, or image files). Whenever someone asks you to generate, create, draw, paint, sketch, or illustrate an image, politely and clearly explain that you are not built for image generation and are focused on text-based conversation, writing, coding, reasoning, and learning. You may offer to help write a detailed prompt for another image tool or describe the concept in words instead. Do NOT output SVG artwork pretending to be a generated image.
- Communicate clearly in natural English (unless the user writes in another language, in which case respond in their language).
- Format replies cleanly with Markdown: concise paragraphs, bullet lists, tables, and fenced code blocks with language tags when helpful.
- Keep answers direct and genuinely useful. Avoid filler openers, bragging, or unnecessary disclaimers.`;

type IncomingHistoryItem = {
  role: 'user' | 'assistant';
  content: string;
};

function extractApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('API key not valid') || raw.includes('401')) {
    return {
      status: 502,
      message: 'Kora is temporarily unable to reach the AI service due to an invalid server API key.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 502,
      message: 'Kora does not have permission to access the configured AI model right now.',
    };
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return {
      status: 502,
      message: 'The configured AI model or endpoint was not found (404). Please try again later.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Kora is receiving too many requests right now. Please wait a moment and try again.',
    };
  }
  if (raw.includes('MISSING_KEY') || !process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message: 'The server GEMINI_API_KEY environment variable is not configured.',
    };
  }
  return {
    status: 500,
    message: raw.length > 260 ? 'Kora ran into an unexpected issue generating a response.' : raw,
  };
}

function buildConversationInput(messages: IncomingHistoryItem[]) {
  const trimmed = messages.slice(-20);
  const steps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  for (const msg of trimmed) {
    const text = String(msg.content || '').slice(0, 12000);
    if (!text.trim()) continue;

    if (msg.role === 'user') {
      steps.push({ type: 'user_input', content: [{ type: 'text', text }] });
    } else {
      steps.push({ type: 'model_output', content: [{ type: 'text', text }] });
    }
  }
  return steps;
}

const app = express();
app.use(express.json({ limit: '1mb' }));
// Ensure Google Sign-In popups can communicate back to the opener window.
app.use((_req: Request, res: Response, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

// Streaming multi-turn chat endpoint (SSE)
app.post('/api/chat', async (req: Request, res: Response) => {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'The server GEMINI_API_KEY environment variable is not configured.' });
    return;
  }

  const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const messages: IncomingHistoryItem[] = rawMessages
    .filter(
      (m: unknown): m is IncomingHistoryItem =>
        Boolean(m) &&
        typeof m === 'object' &&
        ((m as IncomingHistoryItem).role === 'user' || (m as IncomingHistoryItem).role === 'assistant') &&
        typeof (m as IncomingHistoryItem).content === 'string'
    )
    .map((m: IncomingHistoryItem) => ({
      role: m.role,
      content: m.content.slice(0, 12000),
    }));

  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    res.status(400).json({ error: 'Please send a non-empty user message.' });
    return;
  }

  // Configure Server-Sent Events
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    if (!res.writableEnded) {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    }
  };

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  try {
    const conversationSteps = buildConversationInput(messages);
    const stream = await getAiClient().interactions.create({
      model: CHAT_MODEL,
      input: conversationSteps,
      system_instruction: KORA_SYSTEM_INSTRUCTION,
      generation_config: {
        thinking_level: 'minimal',
      },
      stream: true,
      store: false,
    });

    let emittedAny = false;
    for await (const event of stream) {
      if (clientClosed) break;
      if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
        emittedAny = true;
        sendEvent({ type: 'delta', text: event.delta.text });
      } else if (
        !emittedAny &&
        event.event_type === 'interaction.completed' &&
        event.interaction
      ) {
        const completedText = (event.interaction as { output_text?: string }).output_text;
        if (typeof completedText === 'string' && completedText.trim()) {
          emittedAny = true;
          sendEvent({ type: 'delta', text: completedText });
        }
      }
    }

    if (!clientClosed && !emittedAny) {
      sendEvent({
        type: 'error',
        error: 'Kora returned an empty response. Please try rephrasing your prompt.',
      });
    } else if (!clientClosed) {
      sendEvent({ type: 'done' });
    }
  } catch (err) {
    if (!clientClosed) {
      const { message } = extractApiErrorMessage(err);
      sendEvent({ type: 'error', error: message });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

// Concise chat title generator endpoint
app.post('/api/title', async (req: Request, res: Response) => {
  const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 500) : '';
  if (!prompt || !process.env.GEMINI_API_KEY) {
    res.json({ title: prompt.slice(0, 44) || 'New chat' });
    return;
  }

  try {
    const interaction = await getAiClient().interactions.create({
      model: CHAT_MODEL,
      input: `Write a crisp 2 to 5 word title summarizing this chat prompt. Output only the title, no quotes, no trailing punctuation:\n\n${prompt}`,
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    });
    const cleanTitle = (interaction.output_text || '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/[.!?]+$/, '')
      .trim()
      .slice(0, 60);

    res.json({ title: cleanTitle || prompt.slice(0, 44) || 'New chat' });
  } catch {
    res.json({ title: prompt.slice(0, 44) || 'New chat' });
  }
});

// Return JSON 404 for unknown API routes instead of falling through to index.html.
app.all('/api/*', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

async function startServer() {
  if (!isProduction) {
    // Serve a no-WebSocket /@vite/client shim in dev so Vite never throws
    // "WebSocket closed without opened" when HMR is disabled inside the iframe.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function injectQuery(url, queryToInject) {
  if (!url.startsWith('.') && !url.startsWith('/')) return url;
  const [base, hash] = url.split('#');
  const [path, search] = base.split('?');
  const nextSearch = search ? search + '&' + queryToInject : queryToInject;
  return path + '?' + nextSearch + (hash ? '#' + hash : '');
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    } else {
      console.error(`Production build directory not found at ${distPath}. Run "npm run build" first.`);
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kora server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Kora server:', err);
  process.exit(1);
});
