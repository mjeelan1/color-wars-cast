// @vitest-environment node
// describeUpdate(): what the live commentator is told after each line.
import { describe, expect, it } from "vitest";
import { describeUpdate } from "@/lib/cast/describe";
import {
  ENERGY_TAGS,
  type LiveUpdate,
  postgameUpdate,
  pregameUpdate,
  stateAt,
  summarizeSince,
} from "@/lib/cast/events";
import { listGames, loadGame } from "@/lib/cast/game";
import type { Game } from "@/lib/cast/types";
import { fakeGame } from "./helpers/game";

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const body = (s: string) => s.replace(/^\[[^\]]*\]\s*/, "");
const opening = (s: string) => body(s).split(/\s+/).slice(0, 3).join(" ");
const SPOILER = /\bwins?\b|\bwon\b|\bfinal\b|\bbeats?\b/i;
const SCORE = /Score:|That makes it|On the board, \S+( \S+)? has/;

/** Whole-name match, so "Bot 1" is not found inside "Bot 10". */
const names = (text: string, name: string) =>
  new RegExp(`(?<![\\w])${name}(?![\\w])`).test(text);

/** Red surges at turns 100-120, blue comes back at 300-330. 400 turns. */
function surgeGame(): Game {
  const scores: [number, number][] = [];
  let red = 5;
  let blue = 5;
  for (let turn = 0; turn < 400; turn++) {
    if (turn > 0) {
      red += turn >= 100 && turn < 120 ? 3 : 1;
      blue += turn >= 300 && turn < 330 ? 3 : 1;
    }
    scores.push([red, blue]);
  }
  return {
    ...fakeGame(scores, {
      winner: "blue",
      reason: "territory",
      territory: { red: 777, blue: 888 },
    }),
    stakes: {
      red: { rank: 2, points: 30, w: 10, d: 0, l: 3 },
      blue: { rank: 5, points: 21, w: 7, d: 0, l: 6 },
    },
  };
}

const say = (game: Game, update: LiveUpdate, i: number) =>
  describeUpdate(update, stateAt(game, i));

describe("describeUpdate", () => {
  it("starts with the energy tag and names both players on every kind of update", () => {
    const game = surgeGame();
    const cases: [LiveUpdate, number][] = [
      [pregameUpdate(game), 0],
      [summarizeSince(game, 0, 0, 2), 0],
      [summarizeSince(game, 0, 99, 3), 99],
      [summarizeSince(game, 99, 125, 4), 125],
      [summarizeSince(game, 130, 290, 5), 290],
      [summarizeSince(game, 290, 340, 6), 340],
      [summarizeSince(game, 350, 350, 7), 350],
      [summarizeSince(game, 390, 399, 8), 399],
      [postgameUpdate(game, 9), 399],
    ];
    for (const [update, i] of cases) {
      const text = say(game, update, i);
      expect(text.startsWith(ENERGY_TAGS[update.energy] + " "), text).toBe(
        true,
      );
      expect(names(text, "Ada"), text).toBe(true);
      expect(names(text, "Bo"), text).toBe(true);
      expect(words(text), text).toBeLessThanOrEqual(60);
      expect(body(text), text).not.toMatch(/[{}[\]]/);
    }
  });

  it("gives the pre-game records and stakes, and no score or result", () => {
    const game = surgeGame();
    const text = say(game, pregameUpdate(game), 0);
    expect(text).toContain("Seed 2 Ada (10-0-3, 30 points) takes red.");
    expect(text).toContain("Seed 5 Bo (7-0-6, 21 points) takes blue.");
    expect(text).toContain("9 points split them");
    expect(text).toContain("399 turns to play");
    expect(text).not.toMatch(SPOILER);
    expect(text).not.toMatch(SCORE);
  });

  it("still names both players when the records are unknown", () => {
    const game = { ...surgeGame(), stakes: undefined };
    const text = say(game, pregameUpdate(game), 0);
    expect(text).toContain("Ada takes red.");
    expect(text).toContain("Bo takes blue.");
  });

  it("gives the score only when showScore is true", () => {
    const game = surgeGame();
    const quiet = summarizeSince(game, 130, 290, 5);
    expect(quiet.showScore).toBe(false);
    const state = stateAt(game, 290);
    expect(describeUpdate(quiet, state)).not.toMatch(SCORE);

    const third = summarizeSince(game, 130, 290, 6);
    expect(third.showScore).toBe(true);
    const text = describeUpdate(third, state);
    expect(text).toMatch(SCORE);
    expect(text).toContain(String(state.score.red));
    expect(text).toContain(String(state.score.blue));
  });

  it("gives the swing with its number, and the comeback", () => {
    const game = surgeGame();
    const surge = summarizeSince(game, 99, 125, 4);
    expect(surge.swing).not.toBeNull();
    expect(say(game, surge, 125)).toContain(String(surge.swing!.amount));

    const comeback = summarizeSince(game, 290, 340, 6);
    expect(comeback.comeback).not.toBeNull();
    const text = say(game, comeback, 340);
    expect(text).toContain(String(comeback.comeback!.behind));
    expect(text).toContain(String(comeback.swing!.amount));
    expect(text).not.toMatch(SPOILER);
  });

  it("says changes, not totals, on a quiet line, and tells a story when nothing moved", () => {
    const game = surgeGame();
    const quiet = say(game, summarizeSince(game, 200, 260, 4), 260);
    expect(quiet).toMatch(/adds 60/);
    expect(quiet).toMatch(/gap/);

    const still = say(game, summarizeSince(game, 350, 350, 7), 350);
    expect(still).not.toMatch(/adds|loses/);
    expect(body(still).length).toBeGreaterThan(20);
  });

  it("calls a stalled side by its best score, not by squares added", () => {
    // Red climbs to 60, then dips and wobbles under its best for 60 turns.
    const scores: [number, number][] = [];
    for (let i = 0; i < 55; i++) scores.push([5 + i, 5 + i]);
    for (let i = 0; i < 70; i++) scores.push([55 + (i % 4), 60 + i]);
    const game = fakeGame(scores);
    // A turn in play, before the last one (the last turn is the final).
    const at = scores.length - 10;
    const state = stateAt(game, at);
    expect(state.stalled?.side).toBe("red");
    const update = summarizeSince(game, at, at, 3);
    expect(update.kind).toBe("play");
    const text = describeUpdate(update, state);
    // The stories rotate by line, so find the line that tells this one.
    const lines = [1, 2, 3, 4, 5, 6].map((line) =>
      describeUpdate({ ...update, line }, state),
    );
    const stalled = lines.find((t) => t.includes("best score"));
    expect(stalled).toContain(
      `Ada has not beaten its best score in ${state.stalled!.turns} turns.`,
    );
    for (const t of [text, ...lines])
      expect(t).not.toMatch(/has not added a square/);
  });

  it("says losses as losses, never 'adds -3'", () => {
    const scores: [number, number][] = [];
    for (let i = 0; i < 80; i++) scores.push([20 + i, 20 + i]);
    for (let i = 0; i < 10; i++) scores.push([99 - i, 99 + i]);
    const game = fakeGame(scores);
    const text = say(game, summarizeSince(game, 79, 82, 4), 82);
    expect(text).not.toMatch(/-\d/);
  });

  it("names the winner and the board score only on the final and the wrap-up", () => {
    const game = surgeGame();
    const finalUpdate = summarizeSince(game, 390, 399, 8);
    expect(finalUpdate.kind).toBe("final");
    const state = stateAt(game, 399);
    const final = describeUpdate(finalUpdate, state);
    expect(final).toMatch(/Bo (beats|wins)|goes to Bo/);
    expect(final).toMatch(/over|final/i);
    expect(final).toContain(String(state.score.red));
    expect(final).toContain(String(state.score.blue));

    const wrap = describeUpdate(postgameUpdate(game, 9), state);
    expect(wrap).toMatch(/^\S.*Wrap-up/);
    expect(wrap).toMatch(/Bo (beats|wins)|goes to Bo/);
    expect(wrap).toContain(String(state.score.blue));
  });

  it("handles a draw and a missing result on the final", () => {
    const scores: [number, number][] = Array.from({ length: 30 }, (_, i) => [
      5 + i,
      5 + i,
    ]);
    const draw = fakeGame(scores, { winner: "draw" });
    expect(say(draw, summarizeSince(draw, 20, 29, 5), 29)).toMatch(/draw/);
    const none = fakeGame(scores);
    expect(say(none, summarizeSince(none, 20, 29, 5), 29)).toMatch(
      /no official result/,
    );
  });

  it("starts two lines in a row differently, for the same stretch", () => {
    const game = surgeGame();
    for (const [from, to] of [
      [130, 200],
      [200, 260],
      [99, 125],
      [290, 340],
      [350, 350],
    ]) {
      for (const line of [4, 5, 6]) {
        const a = say(game, summarizeSince(game, from, to, line), to);
        const b = say(game, summarizeSince(game, from, to, line + 1), to);
        expect(opening(a), `${from}-${to} line ${line}`).not.toBe(opening(b));
      }
    }
  });

  it("gives the same text for the same update (no randomness)", () => {
    const game = surgeGame();
    const update = summarizeSince(game, 99, 125, 4);
    expect(say(game, update, 125)).toBe(say(game, update, 125));
  });
});

describe("describeUpdate on all 45 real games", () => {
  it("keeps every line short, plain, on both bots, varied and free of spoilers", async () => {
    const summaries = listGames();
    expect(summaries).toHaveLength(45);
    for (const summary of summaries) {
      const game = await loadGame(summary.id);
      const last = game.turns.length - 1;
      // A broadcast like the app's: the pre-game, then about 17 updates.
      const lines: [LiveUpdate, number][] = [[pregameUpdate(game), 0]];
      let from = 0;
      let line = 2;
      for (let to = 0; to < last; to += 70) {
        lines.push([summarizeSince(game, from, to, line++), to]);
        from = to;
      }
      lines.push([summarizeSince(game, from, last, line++), last]);
      lines.push([postgameUpdate(game, line), last]);

      let previous = "";
      for (const [update, i] of lines) {
        const state = stateAt(game, i);
        const text = describeUpdate(update, state);
        const label = `${game.id} ${update.kind} line ${update.line}: ${text}`;
        expect(text.startsWith(ENERGY_TAGS[update.energy] + " "), label).toBe(
          true,
        );
        expect(words(text), label).toBeLessThanOrEqual(60);
        expect(body(text), label).not.toMatch(/[{}[\]]/);
        expect(names(text, game.red), label).toBe(true);
        expect(names(text, game.blue), label).toBe(true);
        if (update.swing)
          expect(text, label).toContain(String(update.swing.amount));
        if (update.kind !== "final" && update.kind !== "postgame")
          expect(text, label).not.toMatch(SPOILER);
        expect(opening(text), label).not.toBe(previous);
        previous = opening(text);
      }
    }
  });
});
