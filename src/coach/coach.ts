// The AI coach: after THE RUN or CITY RUSH, your run goes to Claude as structured data (the time, every split against
// your best, each named move you landed, each miss with the controller's own reason for it, and your career numbers)
// and three tips come back, each tied to a room or a gate of that run.
//
// The design choices, and why:
//
// - Your own key, in this browser. There is no server in this project to hold a key, and a key baked into a static
//   page is a key given to everyone. The player pastes theirs; it lives in localStorage and goes only to Anthropic's
//   API, straight from the browser (the SDK's dangerouslyAllowBrowser is that choice, made knowingly).
// - Data, not prose, in. The controller already names every move and every miss with its cause ("crouch 3 frames after
//   jump (needs exactly 1)"), so the report is that evidence, verbatim, and the model is asked to reason from it.
// - A schema, not parsing, out. Structured outputs constrain the reply to CoachAdvice, and the SDK validates it, so
//   the page never scrapes JSON out of free text.
// - Nothing on the hot path. The SDK is imported only when the coach is asked, so the game's own bundle does not carry
//   it, and nothing here runs during play.
// - Every failure says what to do: a bad key, a rate limit, no network, a declined request and a malformed reply each
//   have their own message (CoachError).
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import cfg from "../config/coach.json";
import type { RunReport } from "./report";
export type { RunReport } from "./report";

/** the reply's shape: enforced by the API (structured outputs) and checked again by the SDK */
export const CoachAdvice = z.object({
  /** one sentence on the run as a whole */
  summary: z.string(),
  tips: z.array(
    z.object({
      /** a few words: the fix */
      title: z.string(),
      /** the room or gate it applies to, as named in the splits, or "whole run" */
      where: z.string(),
      /** what to do differently, and why it is faster, in two or three sentences */
      detail: z.string(),
      /** where in the game to practise it */
      drill: z.string(),
    }),
  ),
});
export type CoachAdvice = z.infer<typeof CoachAdvice>;

/** a coach failure the page can show as it is */
export class CoachError extends Error {
  override name = "CoachError";
}

/**
 * What the coach knows about the game, before any run: the moves, how each is done, and what the controller's misses
 * mean. It never changes between requests, so it is the cacheable prefix.
 */
export const SYSTEM = `You are the movement coach in Speedy Movement, a first-person movement game in the browser. A player has just finished a timed race and you are given the run as JSON. Give them exactly ${cfg.tips} tips that would most cut their time next run.

The moves (Source-style units: 1 hu = 1/39.37 m; sprint is 14 m/s):
- Sprint is always on with W. Slide: crouch at a sprint; a slide gets a speed boost, then a cooldown before the next boosted slide.
- SLIDE JUMP: jump out of a boosted slide to carry its speed. DEADSLIDE is a miss: jumped before the slide's boost landed, or slid during the boost's cooldown.
- DOUBLE JUMP: a second jump in the air. JUMP FATIGUE: jumping again right after landing gives a lower jump; HOP PENALTY: hopping above sprint speed bleeds speed.
- Mantle onto any ledge within reach. SUPERGLIDE: at the top of a mantle, jump then crouch exactly one frame later for a burst of speed; SUPERGLIDE MISS names how the timing was off.
- Climb a wall by running into it while looking at it (NO WALL names why a climb did not start). WALLBOUNCE: from a climb, jump away inside the green height zone; WALL PUSH is the miss above it.
- WALL RUN along a wall at speed; WALL TURN round an inside corner; WALL KICK off the end.
- LURCH: a sharp change of direction just after a jump keeps most of the speed.
- Ropes: E grabs one; ZIP JUMP off the rope keeps its speed; ZIP CROUCH drops off it with its forward momentum and no hop; SUPERJUMP is a jump at the top.
- The ability on F (DASH, GRAPPLE, LEAP or SLAM) has a cooldown.

How to read the run: splits are seconds from the start, at each room or gate; vsBest is this run minus the player's best at that point (positive is slower), so a jump in vsBest between two splits marks the section that lost time. "missed" lists the controller's own reasons for each failed move, verbatim. Career numbers say how experienced the player is: be basic with a beginner and specific with a veteran.

Rules: every tip must rest on something in the data (a split, a miss, a move never used where it would help), and say which. Name rooms and gates exactly as the splits do. Do not invent moves, keys or numbers that are not above. Plain, direct sentences; no hype.`;

/** the request's user turn: the run as JSON */
export function reportMessage(report: RunReport): string {
  return `My run:\n${JSON.stringify(report)}`;
}

/** ask Claude for the run's tips */
export async function askCoach(report: RunReport, apiKey: string): Promise<CoachAdvice> {
  if (!apiKey.trim()) throw new CoachError("Add your Anthropic API key first.");
  // loaded on first use only: the game's bundle never carries the SDK
  const { default: AnthropicSdk } = await import("@anthropic-ai/sdk");
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const client: Anthropic = new AnthropicSdk({
    apiKey: apiKey.trim(),
    // the player's own key, from their own browser: see the note at the top of this file
    dangerouslyAllowBrowser: true,
    maxRetries: cfg.retries,
    timeout: cfg.timeoutMs,
  });
  let res;
  try {
    res = await client.beta.messages.parse({
      model: cfg.model,
      max_tokens: cfg.maxTokens,
      // a request a safety classifier declines is re-run server-side on the recommended fallback model
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: cfg.effort as "low" | "medium" | "high", format: betaZodOutputFormat(CoachAdvice) },
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: reportMessage(report) }],
    });
  } catch (e) {
    throw explain(e, AnthropicSdk);
  }
  if (res.stop_reason === "refusal") throw new CoachError("The coach declined this one. Try again after another run.");
  if (res.stop_reason === "max_tokens") throw new CoachError("The coach's answer was cut off. Try again.");
  const advice = res.parsed_output;
  if (!advice || advice.tips.length === 0) throw new CoachError("The coach's answer could not be read. Try again.");
  return advice;
}

/** an SDK error as a sentence the player can act on (most specific first) */
function explain(e: unknown, A: typeof Anthropic): CoachError {
  if (e instanceof A.AuthenticationError) return new CoachError("That API key was not accepted. Check it, or make a new one in the Anthropic Console.");
  if (e instanceof A.PermissionDeniedError) return new CoachError("That key may not use this model. Check the key's workspace in the Anthropic Console.");
  if (e instanceof A.RateLimitError) return new CoachError("Too many requests just now. Wait a minute and ask again.");
  if (e instanceof A.APIConnectionTimeoutError) return new CoachError("The coach took too long to answer. Try again.");
  if (e instanceof A.APIConnectionError) return new CoachError("Could not reach Anthropic's API. Check the connection.");
  if (e instanceof A.InternalServerError) return new CoachError("Anthropic's API had a problem. Try again in a moment.");
  if (e instanceof A.APIError) return new CoachError(`The API said no (${e.status ?? "?"}): ${e.message}`);
  return new CoachError(`The coach failed: ${(e as Error).message ?? e}`);
}
