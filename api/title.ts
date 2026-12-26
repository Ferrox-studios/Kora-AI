import { GoogleGenAI } from '@google/genai';

export const config = {
  runtime: 'nodejs',
};

const CHAT_MODEL = 'gemini-3.5-flash-lite';

function getApiKey(): string {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  return g.process?.env?.GEMINI_API_KEY || '';
}

export async function POST(request: Request): Promise<Response> {
  let body: { prompt?: unknown } = {};
  try {
    body = (await request.json()) as { prompt?: unknown };
  } catch {
    body = {};
  }

  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim().slice(0, 500) : '';
  const apiKey = getApiKey();

  if (!prompt || !apiKey) {
    return new Response(JSON.stringify({ title: prompt.slice(0, 44) || 'New chat' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const interaction = await ai.interactions.create({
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

    return new Response(JSON.stringify({ title: cleanTitle || prompt.slice(0, 44) || 'New chat' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  } catch {
    return new Response(JSON.stringify({ title: prompt.slice(0, 44) || 'New chat' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
}
