import assert from 'node:assert/strict';
import test from 'node:test';
import { consumeUiMessageStream } from './chat-stream.ts';

test('keeps the tool name from tool-input-start through tool-output-available', async () => {
  const events = [
    {
      type: 'tool-input-start',
      toolCallId: 'call-1',
      toolName: 'faciliter_mcp__get_reports_summary',
    },
    {
      type: 'tool-output-available',
      toolCallId: 'call-1',
      output: { total: 3 },
    },
  ];
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(
        new TextEncoder().encode(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')),
      );
      controller.close();
    },
  });
  const started = [];
  const completed = [];

  await consumeUiMessageStream(body, {
    onToolStart: (...args) => started.push(args),
    onToolDone: (...args) => completed.push(args),
    onTextDelta: () => {},
    onStreamError: () => {},
  });

  assert.deepEqual(started, [['call-1', 'faciliter_mcp__get_reports_summary']]);
  assert.deepEqual(completed, [['call-1', 'faciliter_mcp__get_reports_summary', { total: 3 }]]);
});
