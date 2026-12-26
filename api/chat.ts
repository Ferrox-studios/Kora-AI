import { GoogleGenAI } from '@google/genai';

export const config = {
  runtime: 'nodejs',
};

const CHAT_MODEL = 'gemini-3.5-flash-lite';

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

function getApiKey(): string {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  return g.process?.env?.GEMINI_API_KEY || '';
}

function extractApiErrorMessage(err: unknown, hasKey: boolean): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('API key not valid') || raw.includes('401')) {
    return 'Kora is temporarily unable to reach the AI service due to an invalid server API key.';
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return 'Kora does not have permission to access the configured AI model right now.';
  }
  if (raw.includes('NOT_FOUND') || raw.includes('404')) {
    return 'The configured AI model or endpoint was not found (404). Please try again later.';
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return 'Kora is receiving too many requests right now. Please wait a moment and try again.';
  }
  if (raw.includes('MISSING_KEY') || !hasKey) {
    return 'The server GEMINI_API_KEY environment variable is not configured.';
  }
  return raw.length > 260 ? 'Kora ran into an unexpected issue generating a response.' : raw;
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

export async function POST(request: Request): Promise<Response> {
  const apiKey = getApiKey();
  if (!apiKey) {
    return new Response(
      JSON.stringify({
        error: 'The server GEMINI_API_KEY environment variable is not configured.',
      }),
      {
        status: 503,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  let body: { messages?: unknown } = {};
  try {
    body = (await request.json()) as { messages?: unknown };
  } catch {
    body = {};
  }

  const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
  const messages: IncomingHistoryItem[] = rawMessages
    .filter(
      (m: unknown): m is IncomingHistoryItem =>
        Boolean(m) &&
        typeof m === 'object' &&
        ((m as IncomingHistoryItem).role === 'user' ||
          (m as IncomingHistoryItem).role === 'assistant') &&
        typeof (m as IncomingHistoryItem).content === 'string'
    )
    .map((m: IncomingHistoryItem) => ({
      role: m.role,
      content: m.content.slice(0, 12000),
    }));

  if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
    return new Response(
      JSON.stringify({ error: 'Please send a non-empty user message.' }),
      {
        status: 400,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (payload: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          // client disconnected
        }
      };

      try {
        const conversationSteps = buildConversationInput(messages);
        const aiStream = await ai.interactions.create({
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
        for await (const event of aiStream) {
          if (request.signal.aborted) break;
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

        if (!request.signal.aborted && !emittedAny) {
          sendEvent({
            type: 'error',
            error: 'Kora returned an empty response. Please try rephrasing your prompt.',
          });
        } else if (!request.signal.aborted) {
          sendEvent({ type: 'done' });
        }
      } catch (err) {
        if (!request.signal.aborted) {
          sendEvent({ type: 'error', error: extractApiErrorMessage(err, Boolean(apiKey)) });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
