/** @typedef {import('./api/reports').AiUsageItem} AiUsageItem */

/** @param {string} today */
export function currentBusinessMonthRange(today) {
  const [year, month] = today.slice(0, 7).split('-').map(Number);
  const nextMonth = new Date(Date.UTC(year, month, 1))
    .toISOString()
    .slice(0, 10);
  return {
    from: `${today.slice(0, 7)}-01T00:00:00-03:00`,
    to: `${nextMonth}T00:00:00-03:00`,
  };
}

/** @param {AiUsageItem[]} items */
export function summarizeAiUsage(items) {
  return items.reduce(
    (summary, item) => ({
      turns: summary.turns + item.turns,
      inputTokens: summary.inputTokens + (item.inputTokens ?? 0),
      outputTokens: summary.outputTokens + (item.outputTokens ?? 0),
      durationMs: summary.durationMs + item.durationMs,
      incomplete:
        summary.incomplete ||
        item.turnsWithInputTokens < item.turns ||
        item.turnsWithOutputTokens < item.turns,
    }),
    { turns: 0, inputTokens: 0, outputTokens: 0, durationMs: 0, incomplete: false },
  );
}
