// How many generated tokens one stream event represents.
//
// The count is usage.output when the chunk has it. vLLM sends that on every
// chunk. Radiance and llama.cpp send the same running total as
// timings.predicted_n, and applyTimingsUsage copies it onto usage before this
// runs. The delta since the previous chunk is this chunk's tokens. A second
// delta in that chunk (thinking plus the answer) repeats the total and counts
// as 0. A chunk with no total counts as 1.

const DELTA_EVENT_TYPES = new Set(["text_delta", "thinking_delta", "toolcall_delta"]);

export interface TokenCountState {
	lastOutput: number;
}

export function tokensFromDelta(
	ev: { type?: string; partial?: { usage?: { output?: unknown } } },
	state: TokenCountState,
): number {
	if (!ev.type || !DELTA_EVENT_TYPES.has(ev.type)) return 0;
	const raw = ev.partial?.usage?.output;
	const output = typeof raw === "number" && Number.isFinite(raw) ? raw : undefined;
	if (output !== undefined && output > state.lastOutput) {
		const n = output - state.lastOutput;
		state.lastOutput = output;
		return n;
	}
	if (output !== undefined && output > 0 && output === state.lastOutput) return 0;
	return 1;
}

/** Copy llama.cpp / Radiance timings.predicted_n onto usage.completion_tokens.
 *  Pi keeps usage and drops timings. The footer already diffs usage.output, so
 *  one speculative chunk counts as every token it accepted. A chunk that
 *  already carries usage is left as the server sent it. */
export function applyTimingsUsage(chunk: unknown): void {
	if (chunk === null || typeof chunk !== "object") return;
	const record = chunk as Record<string, unknown>;
	if (record.usage !== undefined && record.usage !== null) return;
	const timings = record.timings;
	if (timings === null || typeof timings !== "object") return;
	const predicted = (timings as { predicted_n?: unknown }).predicted_n;
	if (typeof predicted !== "number" || !Number.isFinite(predicted) || predicted <= 0) return;
	record.usage = { completion_tokens: predicted };
}
