// Module 6, Step 4: send each commentator line to Langfuse, so you can see
// what the commentator costs. The app calls traceLine() on the server after
// every line, with its tokens, cost and timing in `line`, and sends (flushes)
// to Langfuse after it.
//
// In Langfuse words: one broadcast is one TRACE (named "broadcast") and one
// SESSION (its id is the broadcast id). Each line the commentator says is one
// GENERATION in that trace, named "commentary-line", with its model, tokens,
// cost and latency. The rules are in specs/module-6/spec.md, section 3.
import { propagateAttributes, startObservation } from "@langfuse/tracing";
import { isLangfuseConfigured, traceParent } from "@/lib/ai/langfuse";
import type { TracedLine } from "@/lib/live/report";

/**
 * Sends one commentator line to Langfuse as a "commentary-line" generation
 * in its broadcast's trace. Without the Langfuse keys, it sends nothing.
 * It does not flush: recordUsage() does that after the reply.
 */
export async function traceLine(line: TracedLine): Promise<void> {
  if (!isLangfuseConfigured()) return;

  // The same broadcast id always gives the same trace, so every line of one
  // broadcast lands in one trace, even across requests.
  const parentSpanContext = await traceParent(line.broadcastId);

  propagateAttributes(
    { sessionId: line.broadcastId, traceName: "broadcast" },
    () => {
      const generation = startObservation(
        "commentary-line",
        {
          model: line.model,
          input: line.update,
          output: line.transcript,
          // Langfuse shows startTime -> completionStartTime as the latency.
          ...(line.firstAudioAt
            ? { completionStartTime: new Date(line.firstAudioAt) }
            : {}),
          usageDetails: line.tokens,
          costDetails: line.cost,
          metadata: {
            gameId: line.gameId,
            line: line.line,
            energy: line.energy,
            persona: line.persona,
            voice: line.voice,
            latencyMs: line.latencyMs,
            audioSeconds: line.audioSeconds,
          },
        },
        {
          asType: "generation",
          startTime: new Date(line.sentAt),
          parentSpanContext,
        },
      );
      generation.end(new Date(line.endedAt));
    },
  );
}
