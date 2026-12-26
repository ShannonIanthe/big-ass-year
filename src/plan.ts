/**
 * The plan: what's in it, the 1 + 6 + 4 limits, and what's coming up.
 * Everything lives in one JSON file on your computer: ~/.big-ass-year/plan.json
 */

import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { addDays, daysBetween, isRealDate, monthEnd, pretty, today, weekStart, yearOf, yearProgress } from "./dates.js";

/** A "goal" is anything else worth having on the page: an exam, a move, a savings goal. */
export type Kind = "challenge" | "adventure" | "habit" | "goal";
export const LIMITS: Record<Kind, number> = { challenge: 1, adventure: 6, habit: 4, goal: 20 };

export interface Item {
  id: string;
  kind: Kind;
  title: string;
  /** First day. For a habit, the day it starts. */
  start: string;
  /** Last day. For a habit, the last day of its year. */
  end: string;
  /** True when only the month is known, so nobody pretends there's a date. */
  month_only: boolean;
  /** True when only the year is known. It's listed under "No date yet". */
  year_only?: boolean;
  done_on?: string;
  /** Habits only */
  times_per_week?: number;
  times_per_month?: number;
  log?: string[];
}

export interface ItemInput {
  id?: string;
  kind?: Kind;
  title?: string;
  when?: string;
  until?: string;
  times_per_week?: number;
  times_per_month?: number;
}

type Dates = Pick<Item, "start" | "end" | "month_only" | "year_only">;

export const DATA_DIR = process.env.BIG_ASS_YEAR_DIR || path.join(os.homedir(), ".big-ass-year");
const FILE = path.join(DATA_DIR, "plan.json");

export async function load(): Promise<Item[]> {
  let raw: string;
  try {
    raw = await fs.readFile(FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw e;
  }
  try {
    const items = JSON.parse(raw).items;
    if (!Array.isArray(items)) throw new Error("no items list");
    return items;
  } catch (e) {
    // Starting over silently would erase someone's year.
    throw new Error(`Your plan file can't be read (${(e as Error).message}). Fix or move this file, then try again: ${FILE}`);
  }
}

// Claude can call tools at the same time, so changes wait for each other.
let queue: Promise<unknown> = Promise.resolve();
export function update<T>(change: (items: Item[]) => T): Promise<T> {
  const run = queue.then(async () => {
    const items = await load();
    const result = change(items); // throws before saving, so a bad change saves nothing
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ version: 1, items }, null, 2), "utf8");
    await fs.rename(tmp, FILE);
    return result;
  });
  queue = run.catch(() => {});
  return run;
}

function slug(title: string, taken: Set<string>): string {
  const base = title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "item";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** "2027-05-08", "2027-05", "2027", or "2027-Q2" for habits. */
function readWhen(kind: Kind, when: string, until?: string): Dates {
  if (/^\d{4}$/.test(when) && kind !== "habit") {
    if (until) throw new Error("`until` needs an exact start day in `when`.");
    return { start: `${when}-01-01`, end: `${when}-12-31`, month_only: false, year_only: true };
  }
  const quarter = when.match(/^(\d{4})-Q([1-4])$/i);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(when);
  if (quarter && kind !== "habit") throw new Error(`"${when}" is a quarter, which only works for habits. Use a day or a month.`);
  if (!quarter && !month && !isRealDate(when)) throw new Error(`"${when}" isn't a real date. Use 2027-05-08, or 2027-05 if only the month is known, or 2027 if there's no date yet (not for habits).`);

  const start = quarter ? `${quarter[1]}-${String(Number(quarter[2]) * 3 - 2).padStart(2, "0")}-01` : month ? `${when}-01` : when;
  if (kind === "habit") {
    if (until) throw new Error("Habits don't have an end date. They run from their start to the end of the year.");
    return { start, end: `${yearOf(start)}-12-31`, month_only: false };
  }
  if (month) {
    if (until) throw new Error("`until` needs an exact start day in `when`.");
    return { start, end: monthEnd(when), month_only: true };
  }
  const end = until ?? start;
  if (!isRealDate(end)) throw new Error(`"${end}" isn't a real date. Use YYYY-MM-DD.`);
  if (end < start) throw new Error(`It ends (${end}) before it starts (${start}).`);
  if (daysBetween(start, end) > 30) throw new Error("That's more than 31 days. Use the most important dates.");
  if (yearOf(end) !== yearOf(start)) throw new Error("It has to start and end in the same year.");
  return { start, end, month_only: false };
}

/** Adds, changes and removes in one go. Mutates `items`. */
export function applyPlan(items: Item[], inputs: ItemInput[], remove: string[]): { saved: Item[]; removed: string[] } {
  for (const id of remove) {
    find(items, id);
    items.splice(items.findIndex((i) => i.id === id), 1);
  }
  const saved = inputs.map((input) => {
    const old = input.id ? find(items, input.id) : undefined;
    const kind = input.kind ?? old?.kind;
    const title = input.title ?? old?.title;
    if (!kind || !title || (!old && !input.when)) throw new Error("A new item needs `kind`, `title` and `when`.");
    if (old && kind !== old.kind) throw new Error("An item can't change kind. Remove it and add a new one.");
    if ((input.times_per_week || input.times_per_month) && kind !== "habit") throw new Error("Only habits have `times_per_week` or `times_per_month`.");
    if (input.times_per_week && input.times_per_month) throw new Error("Pick one: `times_per_week` or `times_per_month`.");

    let dates: Dates;
    if (input.when) dates = readWhen(kind, input.when, input.until);
    else if (input.until) dates = readWhen(kind, old!.year_only ? old!.start.slice(0, 4) : old!.month_only ? old!.start.slice(0, 7) : old!.start, input.until);
    else dates = { start: old!.start, end: old!.end, month_only: old!.month_only, year_only: old!.year_only };
    const rhythm = input.times_per_month
      ? { times_per_month: input.times_per_month, times_per_week: undefined }
      : input.times_per_week
        ? { times_per_week: input.times_per_week, times_per_month: undefined }
        : old
          ? {}
          : { times_per_week: 7 };

    const item: Item = {
      ...(old ?? { id: slug(title, new Set(items.map((i) => i.id))) }),
      kind,
      title,
      ...dates,
      year_only: dates.year_only, // cleared when a date gets picked
      ...(kind === "habit" && { ...rhythm, log: old?.log ?? [] }),
    };
    if (old) items[items.indexOf(old)] = item;
    else items.push(item);
    return item;
  });
  // Checked at the end, so swapping one adventure for another works in one call.
  for (const year of new Set(saved.map((i) => yearOf(i.start)))) {
    for (const kind of Object.keys(LIMITS) as Kind[]) {
      const n = ofYear(items, year).filter((i) => i.kind === kind).length;
      if (n > LIMITS[kind]) {
        const existing = ofYear(items, year).filter((i) => i.kind === kind && !saved.includes(i)).map((i) => `${i.title} (${i.id})`);
        throw new Error(`${year} has room for ${LIMITS[kind]} ${kind}${LIMITS[kind] > 1 ? "s" : ""}, and this would make ${n}. Nothing was saved. Ask which one to drop.${existing.length ? ` Already planned: ${existing.join(", ")}.` : ""}`);
      }
    }
  }
  return { saved, removed: remove };
}

export function find(items: Item[], id: string): Item {
  const item = items.find((i) => i.id === id);
  if (!item) throw new Error(`There's no "${id}" in the plan. ${items.length ? `The ids are: ${items.map((i) => i.id).join(", ")}.` : "The plan is empty."}`);
  return item;
}

export const ofYear = (items: Item[], year: number) => items.filter((i) => yearOf(i.start) === year).sort((a, b) => a.start.localeCompare(b.start));

/** This year if it has a plan, otherwise the next year that does. In December that's usually what you mean. */
export function defaultYear(items: Item[], on = today()): number {
  const years = [...new Set(items.map((i) => yearOf(i.start)))].sort();
  return years.find((y) => y >= yearOf(on)) ?? years.at(-1) ?? yearOf(on);
}

export function checkOff(items: Item[], id: string, date: string, undo: boolean): Item {
  const item = find(items, id);
  if (!isRealDate(date)) throw new Error(`"${date}" isn't a real date. Use YYYY-MM-DD.`);
  if (!undo && date > today()) throw new Error(`${date} hasn't happened yet.`);
  if (item.kind === "habit") {
    if (!undo && (date < item.start || date > item.end)) throw new Error(`"${item.title}" runs from ${item.start} to ${item.end}. Change its start with plan_year if that's wrong.`);
    const log = new Set(item.log);
    undo ? log.delete(date) : log.add(date);
    item.log = [...log].sort();
  } else if (undo) delete item.done_on;
  else item.done_on = date;
  return item;
}

export function describe(item: Item, on = today()) {
  if (item.kind === "habit") {
    const monday = weekStart(on);
    const log = item.log ?? [];
    return {
      id: item.id,
      title: item.title,
      starts: item.start,
      ...(item.start > on && { days_until_start: daysBetween(on, item.start) }),
      ...(item.start <= on && {
        ...(item.times_per_month
          ? { this_month: `${log.filter((d) => d.startsWith(on.slice(0, 7)) && d <= on).length} of ${item.times_per_month}` }
          : { this_week: `${log.filter((d) => d >= monday && d <= on).length} of ${item.times_per_week}` }),
        done_today: log.includes(on),
        days_done_in_total: log.length,
        last_done: log.at(-1) ?? null,
      }),
    };
  }
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    when: item.year_only ? `${item.start.slice(0, 4)} (no date yet)` : item.month_only ? `${item.start.slice(0, 7)} (no day picked yet)` : item.start === item.end ? pretty(item.start) : `${pretty(item.start)} to ${pretty(item.end)}`,
    ...(item.done_on ? { done_on: item.done_on } : item.month_only || item.year_only ? {} : item.start > on ? { days_away: daysBetween(on, item.start) } : item.end >= on ? { happening_now: true } : {}),
  };
}

/** What's still empty. Adventures are meant to land about every two months. */
export function gaps(items: Item[], year: number, on = today()): string[] {
  const plan = ofYear(items, year);
  const out: string[] = [];
  if (!plan.some((i) => i.kind === "challenge")) out.push("No big challenge yet");
  const adventures = plan.filter((i) => i.kind === "adventure");
  if (adventures.length < LIMITS.adventure) {
    const names = ["January-February", "March-April", "May-June", "July-August", "September-October", "November-December"];
    const empty = names.filter((_, n) => {
      const over = monthEnd(`${year}-${String(n * 2 + 2).padStart(2, "0")}`) < on;
      return !over && !adventures.some((a) => !a.year_only && Math.floor((Number(a.start.slice(5, 7)) - 1) / 2) === n);
    });
    out.push(`${LIMITS.adventure - adventures.length} of 6 adventures still open${empty.length ? `. Nothing in ${empty.join(", ")}` : ""}`);
  }
  const habits = plan.filter((i) => i.kind === "habit").length;
  if (habits < LIMITS.habit) out.push(`${LIMITS.habit - habits} of 4 habits still open`);
  return out;
}

export function comingUp(items: Item[], days: number) {
  const on = today();
  const until = addDays(on, days);
  const year = defaultYear(items, on);
  const events = items.filter((i) => i.kind !== "habit").sort((a, b) => a.start.localeCompare(b.start));
  const open = events.filter((i) => !i.done_on);
  // Something with a date comes before something without one.
  const next = (kind: Kind) => {
    const ahead = open.filter((i) => i.kind === kind && i.end >= on);
    return ahead.find((i) => !i.year_only) ?? ahead[0];
  };
  const undated = open.filter((i) => i.year_only && i.end >= on);
  const habits = items.filter((i) => i.kind === "habit" && i.end >= on).sort((a, b) => a.start.localeCompare(b.start));
  const challenge = next("challenge");
  const adventure = next("adventure");
  const past = open.filter((i) => i.end < on);
  return {
    today: pretty(on),
    year,
    year_progress: Object.values(yearProgress(year, on)).join(", "),
    [`next_${days}_days`]: open.filter((i) => !i.year_only && i.end >= on && i.start <= until).map((i) => describe(i, on)),
    big_challenge: challenge ? describe(challenge, on) : null,
    next_adventure: adventure ? describe(adventure, on) : null,
    habits_now: habits.filter((h) => h.start <= on).map((h) => describe(h, on)),
    habits_later: habits.filter((h) => h.start > on).map((h) => describe(h, on)),
    ...(undated.length && { no_date_yet: undated.map((i) => describe(i, on)) }),
    ...(past.length && { did_these_happen: past.map((i) => describe(i, on)) }),
    adventures_done: `${ofYear(items, year).filter((i) => i.kind === "adventure" && i.done_on).length} of 6`,
    still_empty: gaps(items, year, on),
  };
}
