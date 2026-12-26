import type { ChatMessage } from '../types';

export async function streamChatCompletion(
  history: ChatMessage[],
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<string> {
  const payloadMessages = history
    .filter((m) => !m.error && m.content.trim())
    .slice(-20)
    .map((m) => ({
      role: m.role,
      content: m.content,
    }));

  const response = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: payloadMessages }),
    signal,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    if (body?.error) {
      throw new Error(body.error);
    }
    if (response.status === 404) {
      throw new Error(
        'Chat service (/api/chat) was not found (404). Make sure the published app is running with its Node.js backend server.'
      );
    }
    throw new Error(`Request failed (${response.status})`);
  }

  if (!response.body) {
    throw new Error('No response stream received from server.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';

  const processBlock = (block: string) => {
    const trimmed = block.trim();
    if (!trimmed.startsWith('data:')) return;
    const jsonStr = trimmed.slice(5).trim();
    if (!jsonStr) return;

    let parsed: { type?: string; text?: string; error?: string };
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      return;
    }

    if (parsed.type === 'delta' && parsed.text) {
      accumulated += parsed.text;
      onDelta(parsed.text);
    } else if (parsed.type === 'error') {
      throw new Error(parsed.error || 'Kora encountered an error.');
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n\r?\n/);
    buffer = lines.pop() ?? '';

    for (const block of lines) {
      processBlock(block);
    }
  }

  if (buffer.trim()) {
    for (const block of buffer.split(/\r?\n\r?\n/)) {
      processBlock(block);
    }
  }

  return accumulated;
}

export async function generateChatTitle(prompt: string): Promise<string> {
  try {
    const response = await fetch('/api/title', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
    });
    if (!response.ok) {
      return prompt.trim().slice(0, 44) || 'New chat';
    }
    const data = await response.json();
    return typeof data?.title === 'string' && data.title.trim()
      ? data.title.trim()
      : prompt.trim().slice(0, 44) || 'New chat';
  } catch {
    return prompt.trim().slice(0, 44) || 'New chat';
  }
}
