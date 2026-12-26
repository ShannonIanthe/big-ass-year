#!/usr/bin/env node
/**
 * Big Ass Year: an MCP server for a year with 1 big challenge, 6 mini adventures and 4 habits,
 * plus any other goals that belong on the page.
 *
 * Tools (4):
 *   plan_year        - add, change or remove things in the plan
 *   whats_coming_up  - what's next, how the habits are going, what's still empty
 *   check_off        - mark something as done, or log a habit for a day
 *   make_year_view   - the whole year on one page, which you can save as a PNG
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";

import { today, yearOf } from "./dates.js";
import { DATA_DIR, applyPlan, checkOff, comingUp, defaultYear, describe, gaps, load, ofYear, update } from "./plan.js";
import { renderYear } from "./view.js";

const ok = (data: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] });
const fail = (e: unknown) => ({ content: [{ type: "text" as const, text: e instanceof Error ? e.message : String(e) }], isError: true });

/** Best effort: the file path is returned either way. */
function openFile(file: string) {
  const cmd = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  spawn(cmd, [file], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
}

const server = new McpServer(
  { name: "big-ass-year", version: "1.0.0" },
  {
    instructions: [
      "You help the user plan one year: 1 big challenge, 6 mini adventures (about one every two months) and 4 habits (usually one new habit per quarter, kept until December).",
      "When the user describes their year, save everything in one plan_year call, then call make_year_view.",
      "Anything else, such as an exam or a move, is a goal. If it's a step towards the big challenge, it's still a goal with its own date.",
      "Something that repeats is a habit, even when it's only once a month. Don't split it into 12 adventures.",
      "A book a month works best as one goal per book, in its month, so every title is on the page. Add each one when the user names it.",
      "Only save what the user said. Never invent an adventure, a habit or a date. If they only know the month, use the month. If they don't know when, save it with just the year, and it's listed under 'No date yet'.",
      "The big challenge is the user's choice. If they haven't picked one, suggest one of their goals and ask.",
      "If the user is stuck, suggest ideas in chat and save one only after they pick it.",
      "If the user doesn't say when habits start, spread them over Q1 to Q4 and tell them you did.",
      "For 'what's coming up?', call whats_coming_up. Lead with how far into the year they are, then the next thing and how many days away it is, then the habits. Keep it short.",
      "If did_these_happen isn't empty, ask about those. Don't assume they were done or missed.",
      "Be a fun friend about it, never a drill sergeant. A missed habit day is just a missed day.",
    ].join("\n"),
  },
);

server.registerTool(
  "plan_year",
  {
    title: "Plan the year",
    description:
      "Add, change or remove things in the year plan. Send everything in one call. To change something, pass its id and only the fields that change. " +
      "Each year holds 1 challenge, 6 adventures, 4 habits and 20 other goals. If one item is wrong, nothing is saved.",
    inputSchema: {
      items: z
        .array(
          z.object({
            id: z.string().optional().describe("Only when changing something that's already in the plan"),
            kind: z.enum(["challenge", "adventure", "habit", "goal"]).optional().describe("Required for new items. goal is for anything that isn't one of the other three"),
            title: z.string().trim().min(1).max(60).optional().describe("Short, in the user's words. Under 30 characters looks best on the year view"),
            when: z.string().optional().describe("A day (2027-05-08), a month if the day isn't known (2027-05), a year if there's no date yet (2027, not for habits), or a quarter for a habit's start (2027-Q2). Required for new items"),
            until: z.string().optional().describe("Last day, YYYY-MM-DD, for a challenge or adventure longer than one day"),
            times_per_week: z.number().int().min(1).max(7).optional().describe("Habits only. Leave out for every day"),
            times_per_month: z.number().int().min(1).max(31).optional().describe("Habits only, instead of times_per_week"),
          }),
        )
        .max(40)
        .default([]),
      remove: z.array(z.string()).max(40).default([]).describe("Ids to remove. This also deletes a habit's history, so only do it when the user asks"),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  async ({ items: inputs, remove }) => {
    try {
      if (!inputs.length && !remove.length) throw new Error("Nothing to change. Pass `items`, `remove` or both.");
      return ok(
        await update((items) => {
          const { saved, removed } = applyPlan(items, inputs, remove);
          const year = saved.length ? yearOf(saved[0].start) : defaultYear(items);
          return { saved: saved.map((i) => describe(i)), ...(removed.length && { removed }), year, still_empty: gaps(items, year) };
        }),
      );
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  "whats_coming_up",
  {
    title: "What's coming up",
    description: "The next challenge and adventure with days to go, how the habits are going, goals without a date, past things that were never checked off, and what's still empty. Also the way to look up ids.",
    inputSchema: { days: z.number().int().min(1).max(366).default(30).describe("How far to look ahead") },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  async ({ days }) => {
    try {
      const items = await load();
      if (!items.length) return ok({ today: today(), plan: "empty", hint: "Ask for the big challenge first, then adventures, then habits." });
      return ok(comingUp(items, days));
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  "check_off",
  {
    title: "Check something off",
    description: "Mark the challenge, an adventure or a goal as done, or log a habit for a day. Logging the same day twice counts once.",
    inputSchema: {
      id: z.string().describe("The id from whats_coming_up"),
      date: z.string().optional().describe("The day it happened, YYYY-MM-DD. Leave out for today"),
      undo: z.boolean().default(false).describe("Take it back"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ id, date, undo }) => {
    try {
      return ok(await update((items) => describe(checkOff(items, id, date ?? today(), undo))));
    } catch (e) {
      return fail(e);
    }
  },
);

server.registerTool(
  "make_year_view",
  {
    title: "Make the year view",
    description: "Draws the whole year on one page (1080x1350) and opens it in the browser, with buttons to save it as a PNG or print it. Past days are crossed off, so make a new one whenever the user wants to see how far they are.",
    inputSchema: {
      year: z.number().int().min(2000).max(2100).optional().describe("Leave out for the current plan"),
      open: z.boolean().default(true).describe("Open it in the browser"),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async ({ year, open }) => {
    try {
      const items = await load();
      const y = year ?? defaultYear(items);
      const plan = ofYear(items, y);
      if (!plan.length) throw new Error(`There's nothing planned for ${y} yet. Add something with plan_year first.`);
      const file = path.join(DATA_DIR, `big-ass-${y}.html`);
      await fs.writeFile(file, renderYear(y, plan, today()), "utf8");
      if (open) openFile(file);
      return ok({ file, opened: open, still_empty: gaps(items, y) });
    } catch (e) {
      return fail(e);
    }
  },
);

await server.connect(new StdioServerTransport());
