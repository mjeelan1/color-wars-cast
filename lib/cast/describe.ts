// Module 6, Step 2: what the live commentator is told. Each time it finishes
// a line, the app sums up what happened since (lib/cast/events.ts) and sends
// our text to the commentator, who answers it out loud.
//
// Plain rules, no AI. Each update is the energy tag, then the best one or two
// facts since the last line, then the score when `showScore` is true. The
// sentence shape rotates with `update.line`, so two lines in a row start
// differently. Before the final, nothing here reads `state.result` or says
// who wins: the commentator must not spoil the game.
import {
  ENERGY_TAGS,
  TREND_TURNS,
  type LiveState,
  type LiveUpdate,
} from "@/lib/cast/events";
import type { Side, Standing } from "@/lib/cast/types";

/** Three sentence shapes: name first, a phrase first, a time first. */
const SHAPES = 3;

/** The shape for this line: 0, 1 or 2, a different one on the next line. */
const shapeOf = (update: LiveUpdate) => update.line % SHAPES;

const nameOf = (state: LiveState, side: Side) =>
  side === "red" ? state.red : state.blue;
const otherSide = (side: Side): Side => (side === "red" ? "blue" : "red");

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The gap (red minus blue) in words: "Ada by 6" or "level". */
function gapWords(state: LiveState, gap: number) {
  if (gap === 0) return "level";
  return `${nameOf(state, gap > 0 ? "red" : "blue")} by ${Math.abs(gap)}`;
}

/** How a side's square count changed: "adds 12", "loses 3", "holds still". */
function changeWords(n: number) {
  if (n > 0) return `adds ${n}`;
  if (n < 0) return `loses ${-n}`;
  return "holds still";
}

/** "Seed 3 Bot 4 (7-0-2, 21 points)", or just the name when unknown. */
function withRecord(name: string, s: Standing | null) {
  return s
    ? `Seed ${s.rank} ${name} (${s.w}-${s.d}-${s.l}, ${s.points} points)`
    : name;
}

/** True when `name` appears as a whole name: "Bot 1" is not in "Bot 10". */
function mentions(text: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w])${escaped}(?![\\w])`).test(text);
}

/** The score now, in one of three shapes. Only used when showScore is true. */
function scoreSentence(state: LiveState, shape: number) {
  const { red, blue } = state.score;
  return [
    `Score: ${state.red} ${red}, ${state.blue} ${blue}.`,
    `That makes it ${state.red} ${red}, ${state.blue} ${blue}.`,
    `On the board, ${state.red} has ${red} and ${state.blue} has ${blue}.`,
  ][shape];
}

// ---------------------------------------------------------------------------
// Facts during play. Each returns one sentence in the given shape.
// ---------------------------------------------------------------------------

function comebackFact(
  state: LiveState,
  c: NonNullable<LiveUpdate["comeback"]>,
  shape: number,
) {
  const side = nameOf(state, c.side);
  const other = nameOf(state, otherSide(c.side));
  return [
    `${side} was ${c.behind} squares behind ${other} and now leads!`,
    `What a turnaround: ${side} trailed ${other} by ${c.behind} and is now in front!`,
    `From ${c.behind} squares down, ${side} is now ahead of ${other}!`,
  ][shape];
}

function leadFact(state: LiveState, update: LiveUpdate, shape: number) {
  const changes = update.leadChanges;
  const side = changes[changes.length - 1].side;
  const leader = nameOf(state, side);
  const other = nameOf(state, otherSide(side));
  const many =
    changes.length > 1 ? `, after ${changes.length} lead changes` : "";
  return [
    `${leader} takes the lead from ${other}${many}.`,
    `New leader: ${leader} goes in front of ${other}${many}.`,
    `Since turn ${update.fromTurn}, ${leader} has moved ahead of ${other}${many}.`,
  ][shape];
}

function swingFact(
  state: LiveState,
  s: NonNullable<LiveUpdate["swing"]>,
  shape: number,
) {
  const side = nameOf(state, s.side);
  return [
    `${side} moves the gap ${s.amount} squares in a few turns.`,
    `A ${s.amount}-square swing in a few turns, all ${side}.`,
    `In just a few turns, ${side} shifts the gap by ${s.amount} squares.`,
  ][shape];
}

function flipsFact(update: LiveUpdate, shape: number) {
  const parts: string[] = [];
  if (update.flipped > 0)
    parts.push(`${plural(update.flipped, "square")} changed color`);
  if (update.bombs > 0) parts.push(`${plural(update.bombs, "bomb")} went off`);
  const what = parts.join(" and ");
  return [
    `${what[0].toUpperCase()}${what.slice(1)}.`,
    `Color is changing hands: ${what}.`,
    `Since turn ${update.fromTurn}, ${what}.`,
  ][shape];
}

function gainsFact(state: LiveState, update: LiveUpdate, shape: number) {
  const red = `${state.red} ${changeWords(update.gained.red)}`;
  const blue = `${state.blue} ${changeWords(update.gained.blue)}`;
  const then = gapWords(state, update.gapThen);
  const now = gapWords(state, state.score.red - state.score.blue);
  const gap =
    then !== now
      ? `the gap goes from ${then} to ${now}`
      : now === "level"
        ? "it stays level"
        : `the gap holds at ${now}`;
  return [
    `${red} and ${blue}, so ${gap}.`,
    `Steady work: ${red}, ${blue}, and ${gap}.`,
    `Since turn ${update.fromTurn}, ${red} and ${blue}; ${gap}.`,
  ][shape];
}

/** Stories from the running stats, for a stretch with nothing new. */
function stories(state: LiveState): string[] {
  const out: string[] = [];
  if (state.stalled)
    out.push(
      `${nameOf(state, state.stalled.side)} has not beaten its best score in ${state.stalled.turns} turns.`,
    );
  const { red, blue } = state.momentum;
  if (red !== blue) {
    const side: Side = red > blue ? "red" : "blue";
    out.push(
      `${nameOf(state, side)} has the momentum over ${nameOf(state, otherSide(side))}, ${Math.max(red, blue)} to ${Math.min(red, blue)} in the last ${TREND_TURNS} turns.`,
    );
  }
  if (state.longestLead)
    out.push(
      `The longest lead so far belongs to ${nameOf(state, state.longestLead.side)}, ${state.longestLead.turns} turns in front.`,
    );
  if (state.biggestSwing)
    out.push(
      `The biggest swing so far is ${state.biggestSwing.amount} squares, by ${nameOf(state, state.biggestSwing.side)} at turn ${state.biggestSwing.turn}.`,
    );
  if (state.leadChanges > 1)
    out.push(`The lead has changed hands ${state.leadChanges} times so far.`);
  const toGo = state.lastTurn - state.turn;
  out.push(
    `${state.painted}% of the board is painted, with ${plural(toGo, "turn")} to go.`,
  );
  return out;
}

/** One story, rotated by line so quiet lines in a row differ. */
const story = (state: LiveState, update: LiveUpdate) => {
  const all = stories(state);
  return all[update.line % all.length];
};

/**
 * The best one or two facts since the last update. A comeback or a lead
 * change comes first, then the swing (always with its number), then flips
 * and bombs. With none of them: the gains, then flips and bombs or a story
 * from the stats.
 */
function playFacts(state: LiveState, update: LiveUpdate): string[] {
  const shape = shapeOf(update);
  const facts: string[] = [];
  if (update.comeback) facts.push(comebackFact(state, update.comeback, shape));
  else if (update.leadChanges.length > 0)
    facts.push(leadFact(state, update, shape));
  if (update.swing)
    facts.push(swingFact(state, update.swing, facts.length ? 0 : shape));
  if (facts.length === 1 && (update.flipped > 0 || update.bombs > 0))
    facts.push(flipsFact(update, 0));
  if (facts.length > 0) return facts;
  // Nothing big: the gains, then flips and bombs or a story from the stats.
  const moved = update.gained.red !== 0 || update.gained.blue !== 0;
  const second =
    update.flipped > 0 || update.bombs > 0
      ? flipsFact(update, moved ? 0 : shape)
      : story(state, update);
  return moved ? [gainsFact(state, update, shape), second] : [second];
}

// ---------------------------------------------------------------------------
// The special updates: pre-game, start, final and wrap-up.
// ---------------------------------------------------------------------------

function pregame(state: LiveState): string[] {
  const { red, blue } = state.stakes;
  const out = [
    `${withRecord(state.red, red)} takes red.`,
    `${withRecord(state.blue, blue)} takes blue.`,
  ];
  if (red && blue) {
    const apart = Math.abs(red.points - blue.points);
    out.push(
      apart === 0
        ? "They are level on points in the standings."
        : `${apart <= 5 ? "Just " : ""}${plural(apart, "point")} split them in the standings.`,
    );
  }
  out.push(`${plural(state.lastTurn - state.turn, "turn")} to play.`);
  return out;
}

function start(state: LiveState, update: LiveUpdate): string[] {
  const shape = shapeOf(update);
  const opening = [
    `The game is on: ${state.red} on red, ${state.blue} on blue.`,
    `And we are underway, ${state.red} against ${state.blue}.`,
    `Here we go, ${state.red} versus ${state.blue}.`,
  ][shape];
  if (update.turn === update.fromTurn) return [opening];
  return [opening, ...playFacts(state, update)];
}

/** Who won, from the official result. Only for the final and the wrap-up. */
function resultSentence(state: LiveState, shape: number) {
  const winner = state.result?.winner;
  if (winner === "draw")
    return `${state.red} and ${state.blue} finish level, a draw.`;
  if (winner !== "red" && winner !== "blue")
    return `${state.red} and ${state.blue} are done, with no official result yet.`;
  const won = nameOf(state, winner);
  const lost = nameOf(state, otherSide(winner));
  return [
    `${won} beats ${lost}.`,
    `${won} wins it against ${lost}.`,
    `It goes to ${won}, ahead of ${lost}.`,
  ][shape];
}

function final(state: LiveState, update: LiveUpdate): string[] {
  const shape = shapeOf(update);
  const over = [
    "It is over!",
    `That's the final turn, ${state.turn}!`,
    "The game is over!",
  ][shape];
  const out = [over, resultSentence(state, shape)];
  // A late swing still gets its number.
  if (update.swing) out.push(swingFact(state, update.swing, 0));
  return out;
}

function postgame(state: LiveState, update: LiveUpdate): string[] {
  const shape = shapeOf(update);
  const fact = state.biggestSwing
    ? `The biggest swing was ${state.biggestSwing.amount} squares, by ${nameOf(state, state.biggestSwing.side)}.`
    : state.longestLead
      ? `${nameOf(state, state.longestLead.side)} led for ${state.longestLead.turns} turns in a row.`
      : `The lead changed hands ${plural(state.leadChanges, "time")}.`;
  return [`Wrap-up: ${resultSentence(state, shape)}`, fact];
}

/**
 * One short update about `update`, in plain English, starting with its
 * energy tag. Uses only `update` and `state` (what has happened so far).
 */
export function describeUpdate(update: LiveUpdate, state: LiveState): string {
  const shape = shapeOf(update);
  const parts =
    update.kind === "pregame"
      ? pregame(state)
      : update.kind === "start"
        ? start(state, update)
        : update.kind === "final"
          ? final(state, update)
          : update.kind === "postgame"
            ? postgame(state, update)
            : playFacts(state, update);
  if (update.showScore) parts.push(scoreSentence(state, shape));
  let text = parts.join(" ");
  // Both players, always. The gap names them without giving the totals.
  if (!mentions(text, state.red) || !mentions(text, state.blue)) {
    const gap = state.score.red - state.score.blue;
    const ahead = nameOf(state, gap >= 0 ? "red" : "blue");
    const behind = nameOf(state, gap >= 0 ? "blue" : "red");
    const by = Math.abs(gap);
    text +=
      " " +
      (gap === 0
        ? `${state.red} and ${state.blue} are level.`
        : [
            `${ahead} is ${by} ahead of ${behind}.`,
            `${behind} trails ${ahead} by ${by}.`,
            `The gap is ${by}, ${ahead} over ${behind}.`,
          ][shape]);
  }
  return `${ENERGY_TAGS[update.energy]} ${text}`;
}
