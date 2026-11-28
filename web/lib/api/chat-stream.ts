export type ChatStreamHandlers = {
  onToolStart: (toolCallId: string, toolName: string) => void;
  onToolDone: (toolCallId: string, toolName: string, output?: unknown) => void;
  onTextDelta: (delta: string) => void;
  onStreamError: (message: string) => void;
};

export async function consumeUiMessageStream(
  body: ReadableStream<Uint8Array>,
  handlers: ChatStreamHandlers,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const toolNames = new Map<string, string>();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';
    for (const part of parts) dispatchSseBlock(part, handlers, toolNames);
  }
  if (buffer.trim()) dispatchSseBlock(buffer, handlers, toolNames);
}

function dispatchSseBlock(
  block: string,
  handlers: ChatStreamHandlers,
  toolNames: Map<string, string>,
): void {
  for (const line of block.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    let event: unknown;
    try {
      event = JSON.parse(payload) as unknown;
    } catch {
      continue;
    }
    applyStreamEvent(event, handlers, toolNames);
  }
}

function applyStreamEvent(
  event: unknown,
  handlers: ChatStreamHandlers,
  toolNames: Map<string, string>,
): void {
  if (typeof event !== 'object' || event === null) return;
  const rec = event as {
    type?: unknown;
    toolCallId?: unknown;
    toolName?: unknown;
    delta?: unknown;
    errorText?: unknown;
    output?: unknown;
    result?: unknown;
  };
  const type = typeof rec.type === 'string' ? rec.type : '';
  if (type === 'tool-input-start') {
    const id = typeof rec.toolCallId === 'string' ? rec.toolCallId : '';
    const name = typeof rec.toolName === 'string' ? rec.toolName : 'tool';
    if (id) {
      toolNames.set(id, name);
      handlers.onToolStart(id, name);
    }
    return;
  }
  if (type === 'tool-output-available') {
    const id = typeof rec.toolCallId === 'string' ? rec.toolCallId : '';
    const name = typeof rec.toolName === 'string' ? rec.toolName : toolNames.get(id) ?? 'tool';
    if (id) {
      handlers.onToolDone(id, name, rec.output ?? rec.result);
      toolNames.delete(id);
    }
    return;
  }
  if (type === 'text-delta' && typeof rec.delta === 'string') {
    handlers.onTextDelta(rec.delta);
    return;
  }
  if (type === 'error') {
    handlers.onStreamError(
      typeof rec.errorText === 'string' && rec.errorText.trim()
        ? rec.errorText
        : 'El proveedor de IA no está disponible. Reintentá en un momento.',
    );
  }
}
