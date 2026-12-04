// @vitest-environment node
// traceLine(): each commentator line goes to Langfuse. Langfuse is faked
// here, so the tests need no keys and no network.
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { liveCost, liveTokens, type LiveUsageCounts } from "@/lib/ai/pricing";
import { COMMENTATOR_PERSONA } from "@/lib/cast/persona";
import { traceLine } from "@/lib/cast/trace";
import { personaName, type TracedLine } from "@/lib/live/report";

type Call = {
  name: string;
  attributes: Record<string, unknown>;
  options: {
    asType?: string;
    startTime?: Date;
    parentSpanContext?: { traceId: string };
  };
  trace: Record<string, unknown>;
  endedAt?: Date;
};

// The fake Langfuse SDK: records each observation and the trace attributes
// that propagateAttributes() set around it. Sends nothing.
const fake = vi.hoisted(() => ({
  calls: [] as Call[],
  trace: {} as Record<string, unknown>,
}));
vi.mock("@langfuse/tracing", () => ({
  startObservation: (
    name: string,
    attributes: Call["attributes"],
    options: Call["options"],
  ) => {
    const call: Call = { name, attributes, options, trace: { ...fake.trace } };
    fake.calls.push(call);
    return { end: (at: Date) => void (call.endedAt = at) };
  },
  propagateAttributes: <T>(params: Record<string, unknown>, fn: () => T): T => {
    const before = fake.trace;
    fake.trace = { ...before, ...params };
    try {
      return fn();
    } finally {
      fake.trace = before;
    }
  },
  createTraceId: async (seed: string) =>
    createHash("sha256").update(seed).digest("hex").slice(0, 32),
}));

const usage: LiveUsageCounts = {
  promptTokenCount: 620,
  responseTokenCount: 180,
  thoughtsTokenCount: 20,
  promptTokensDetails: [{ modality: "TEXT", tokenCount: 620 }],
  responseTokensDetails: [{ modality: "AUDIO", tokenCount: 180 }],
};

function tracedLine(overrides: Partial<TracedLine> = {}): TracedLine {
  return {
    broadcastId: "broadcast-1",
    gameId: "r01-s01",
    line: 3,
    kind: "play",
    energy: "HUGE",
    update: "[HUGE MOMENT, go wild] Bot 4 takes the lead from Bot 1.",
    transcript: "Well butter my biscuit, Bot 4 is out in front!",
    usage,
    sentAt: "2026-12-03T10:00:00.000Z",
    firstAudioAt: "2026-12-03T10:00:00.900Z",
    endedAt: "2026-12-03T10:00:07.200Z",
    latencyMs: 900,
    audioSeconds: 7.2,
    model: "gemini-3.8-live",
    voice: "Fenrir",
    persona: "Sterling Vance",
    tokens: liveTokens(usage),
    cost: liveCost(usage),
    ...overrides,
  };
}

beforeEach(() => {
  fake.calls = [];
  fake.trace = {};
});
afterEach(() => vi.unstubAllEnvs());

const withKeys = () => {
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
};

describe("traceLine", () => {
  it("sends nothing without the Langfuse keys", async () => {
    vi.stubEnv("LANGFUSE_PUBLIC_KEY", "");
    vi.stubEnv("LANGFUSE_SECRET_KEY", "");
    await traceLine(tracedLine());
    expect(fake.calls).toHaveLength(0);
  });

  it("sends one commentary-line generation with the model, text, tokens, cost and metadata", async () => {
    withKeys();
    const line = tracedLine();
    await traceLine(line);
    expect(fake.calls).toHaveLength(1);
    const [call] = fake.calls;
    expect(call.name).toBe("commentary-line");
    expect(call.options.asType).toBe("generation");
    expect(call.attributes).toMatchObject({
      model: "gemini-3.8-live",
      input: line.update,
      output: line.transcript,
      usageDetails: line.tokens,
      costDetails: line.cost,
      metadata: {
        gameId: "r01-s01",
        line: 3,
        energy: "HUGE",
        persona: "Sterling Vance",
        voice: "Fenrir",
        latencyMs: 900,
        audioSeconds: 7.2,
      },
    });
    expect(line.tokens.output, "output counts the thinking tokens").toBe(200);
  });

  it("times the line: start when sent, first audio for the latency, end when done", async () => {
    withKeys();
    await traceLine(tracedLine());
    const [call] = fake.calls;
    const start = call.options.startTime!.getTime();
    const firstAudio = (call.attributes.completionStartTime as Date).getTime();
    expect(firstAudio - start, "latency in ms").toBe(900);
    expect(call.endedAt?.toISOString()).toBe("2026-12-03T10:00:07.200Z");
  });

  it("leaves out the first-audio time when no audio came", async () => {
    withKeys();
    await traceLine(tracedLine({ firstAudioAt: null, latencyMs: null }));
    expect(fake.calls[0].attributes).not.toHaveProperty("completionStartTime");
  });

  it("puts every line of a broadcast in one trace, named broadcast, with the broadcast as its session", async () => {
    withKeys();
    await traceLine(tracedLine({ line: 1 }));
    await traceLine(tracedLine({ line: 2 }));
    await traceLine(tracedLine({ broadcastId: "broadcast-2", line: 1 }));
    const [a, b, c] = fake.calls;
    const traceId = (call: Call) => call.options.parentSpanContext?.traceId;
    expect(traceId(a)).toBeTruthy();
    expect(traceId(b)).toBe(traceId(a));
    expect(traceId(c)).not.toBe(traceId(a));
    expect(a.trace).toEqual({
      sessionId: "broadcast-1",
      traceName: "broadcast",
    });
    expect(c.trace).toEqual({
      sessionId: "broadcast-2",
      traceName: "broadcast",
    });
  });
});

describe("the persona name Langfuse shows", () => {
  it("is Sterling Vance", () => {
    expect(personaName(COMMENTATOR_PERSONA)).toBe("Sterling Vance");
  });
});
