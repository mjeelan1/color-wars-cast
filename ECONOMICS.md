# Color Wars Cast: economics

## 1. What one viewer costs

Where the numbers come from: Langfuse project `color-wars-cast` (US region), session (broadcast) ids `e6695de4-f8bf-429c-994d-174f81e8d321` (Fenrir) and `370c88e4-ddf8-4ec7-bdb0-3d7f29981c01` (Charon).
Game: `r01-s04` (red `Bot 6` vs blue `Bot 2`). Voice: `Fenrir`. Persona: `Sterling Vance`.

Prices: Google's official Gemini API pricing page, <https://ai.google.dev/gemini-api/docs/pricing> (section "Gemini 3.8 Live"), checked on 2026-12-03. Paid tier, per 1M tokens: input $0.75 (text) and $3.00 (audio); "Output price (including thinking tokens)" $4.50 (text) and $12.00 (audio). The free tier is "Free of charge", but Google uses free-tier content to improve its products, so a real product would run on the paid tier. All costs below are paid-tier list prices, as Langfuse computed them.

| Number                                   | Value    | Where I found it                                                                                     |
| ---------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| Lines in the broadcast                   | 18       | Langfuse: generations in the trace (pre-game, 15 play-by-play lines, final, wrap-up)                 |
| Cost per line (average)                  | $0.0104  | Langfuse: trace cost $0.187168 / 18 lines                                                            |
| Cost per game (one 2-minute broadcast)   | $0.1872  | Langfuse: the session's total cost, $0.187168                                                        |
| Latency (update to first audio, average) | 1,025 ms | Langfuse: the generations' time to first token (metadata `latencyMs`), range 864 to 1,281 ms         |
| Audio seconds per game                   | 156.5 s  | Langfuse metadata `audioSeconds`, summed over the 18 lines                                           |
| Cost per viewer-hour                     | $4.13    | Cost per game x (60 / game minutes) = $0.187168 x (60 / 2.72), with 2m 43s from the Langfuse session |

Which part costs the most: text in, audio in, text out (thinking) or audio out?
It changes during the game. On the first line ($0.006004), audio out is 63% of the cost (313 audio tokens out at $12 per million). On the last line ($0.017542), audio in is 66% (3,867 audio tokens in), because the model hears all its own earlier audio again as input. Text in is only about 9% on both lines. (From the usage breakdown of line 1 and line 18 in Langfuse.)

## 2. Two voices or two personas

I compared: the voices Fenrir (excitable) and Charon (informative), with the same persona (Sterling Vance), on the same game.

|                               | Option A: Fenrir                                                                              | Option B: Charon                                                                     |
| ----------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Cost per game                 | $0.1872                                                                                       | $0.1723                                                                              |
| Cost per line                 | $0.0104                                                                                       | $0.0096                                                                              |
| Audio seconds per game        | 156.5                                                                                         | 140.7                                                                                |
| Latency (average)             | 1,025 ms                                                                                      | 980 ms                                                                               |
| Which sounded better, and why | My pick. Slower pace: 450 words in 156.5 s, 2.88 words a second (2.93 on the HUGE final line) | Faster pace: 439 words in 140.7 s, 3.12 words a second (3.34 on the HUGE final line) |

Which sounded better, and why:
I picked Fenrir. Both runs used the same persona on the same game, so the commentator said almost the same number of words (450 with Fenrir, 439 with Charon); the difference is the voice. Fenrir delivered those words more slowly, at 2.88 words a second against Charon's 3.12, and spoke 156.5 seconds of audio against 140.7. To my ear, Fenrir's delivery fit Sterling Vance, a hype streamer, better than Charon's. That slower delivery is also why Fenrir costs 8% more ($0.1872 against $0.1723 a game), because audio is the most expensive part of each line.

Which is cheaper? Which is better? Is the better one worth its cost?
Charon is 8% cheaper ($0.0149 less per game), mostly because it spoke 16 fewer seconds of audio, and audio is the expensive part. I picked Fenrir for Sterling Vance after listening to both. It said about the same number of words as Charon but took 16 seconds longer, and that slower delivery is what made it cost more. At a $0.50 price, Fenrir's extra $0.0149 per game lowers the margin only from 65.5% to 62.6%, so my pick is worth its cost.

## 3. My price

Model (pick one): **per viewer**.

|                                       | Value                                                 |
| ------------------------------------- | ----------------------------------------------------- |
| Price                                 | $0.50 per game (one replay with the live commentator) |
| Cost to serve that unit               | $0.1872                                               |
| Gross margin = (price - cost) / price | 62.6%                                                 |

How I worked out the cost of one unit:
One unit is one broadcast of one game for one viewer. Each viewer opens their own live session, so the cost to serve is the cost of one Fenrir broadcast in Langfuse: $0.187168. Margin = ($0.50 - $0.1872) / $0.50 = 62.6%.

Why a customer would pay this price:
A silent replay of 1,160 turns is hard to follow. For 50 cents a player gets their own game called live, with the big moments made easy to see.

## 4. One residual risk

The cost per line grows during a game, because the live session re-reads the whole conversation on every line. In my Fenrir run the first line cost $0.006004 and the last $0.017542, almost 3 times as much, and its audio input grew from 174 to 3,867 tokens. So a longer game, or a viewer who keeps one session open for several games, costs more than my per-game number, and my $4.13 per viewer-hour is too low for long sessions. To manage it, I would start a new live session for each game, measure a longer game before launch, and look at shortening the history the model keeps.
