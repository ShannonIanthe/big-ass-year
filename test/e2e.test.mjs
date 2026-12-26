// Talks to the real server over stdio, the way Claude Desktop does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const newDir = () => mkdtempSync(path.join(os.tmpdir(), "big-ass-year-"));

async function withServer(dir, today, run) {
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [path.join(root, "dist", "server.js")], env: { ...process.env, BIG_ASS_YEAR_DIR: dir, BIG_ASS_YEAR_TODAY: today }, stderr: "ignore" }),
  );
  const call = async (name, args = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const text = r.content[0].text;
    return { error: !!r.isError, text, json: r.isError ? null : JSON.parse(text) };
  };
  try {
    await run(call, client);
  } finally {
    await client.close();
  }
}

// Everything here is made up.
const DEMO = [
  { kind: "challenge", title: "Swim 5 km in the sea", when: "2027-09-19" },
  { kind: "adventure", title: "See the almond trees bloom", when: "2027-02-13" },
  { kind: "adventure", title: "Sleep in a lighthouse", when: "2027-04-17", until: "2027-04-18" },
  { kind: "adventure", title: "Hike under a full moon", when: "2027-06-19" },
  { kind: "adventure", title: "Kayak to a hidden beach", when: "2027-07-10" },
  { kind: "adventure", title: "Go truffle hunting", when: "2027-11-06" },
  { kind: "adventure", title: "Christmas market by train", when: "2027-12" },
  { kind: "habit", title: "Read 10 pages", when: "2027-Q1" },
  { kind: "habit", title: "Stretch before bed", when: "2027-Q2" },
  { kind: "habit", title: "Call Grandma", when: "2027-Q3", times_per_week: 1 },
  { kind: "habit", title: "No phone in bed", when: "2027-Q4" },
  { kind: "goal", title: "Learn the accordion", when: "2027" },
];

test("a whole year in one call, then what's coming up", () =>
  withServer(newDir(), "2026-12-26", async (call, client) => {
    assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), ["check_off", "make_year_view", "plan_year", "whats_coming_up"]);
    assert.equal((await call("whats_coming_up")).json.plan, "empty");
    const r = (await call("plan_year", { items: DEMO })).json;
    assert.equal(r.saved.length, 12);
    assert.equal(r.year, 2027);
    assert.deepEqual(r.still_empty, []);

    const up = (await call("whats_coming_up")).json;
    assert.equal(up.year, 2027, "in December, next year's plan is the one you mean");
    assert.equal(up.year_progress, "Starts in 6 days, 365 days to fill");
    assert.equal(up.big_challenge.days_away, 267);
    assert.equal(up.next_adventure.title, "See the almond trees bloom");
    assert.equal(up.next_adventure.days_away, 49, "shown even though it's outside the 30 days");
    assert.deepEqual(up.next_30_days, []);
    assert.deepEqual(up.no_date_yet.map((g) => g.title), ["Learn the accordion"]);
    assert.deepEqual(up.habits_later.map((h) => h.starts), ["2027-01-01", "2027-04-01", "2027-07-01", "2027-10-01"]);
  }));

test("limits, bad dates and bad ids save nothing", () => {
  const dir = newDir();
  return withServer(dir, "2027-01-10", async (call) => {
    await call("plan_year", { items: DEMO });
    const refused = async (args, pattern) => {
      const r = await call("plan_year", args);
      assert.ok(r.error, JSON.stringify(args));
      assert.match(r.text, pattern);
    };
    await refused({ items: [{ kind: "challenge", title: "Second one", when: "2027-05-01" }] }, /room for 1 challenge.*Swim 5 km/s);
    await refused({ items: [{ kind: "adventure", title: "Seventh", when: "2027-05-01" }] }, /room for 6 adventures/);
    await refused({ items: [{ kind: "adventure", title: "Fine", when: "2028-05-01" }, { kind: "adventure", title: "Bad", when: "2028-02-30" }] }, /isn't a real date/);
    await refused({ items: [{ kind: "adventure", title: "Backwards", when: "2028-05-02", until: "2028-05-01" }] }, /ends.*before/);
    await refused({ items: [{ kind: "adventure", title: "No date" }] }, /needs/);
    await refused({ items: [{ kind: "adventure", title: "Quarter", when: "2028-Q1" }] }, /only works for habits/);
    await refused({ remove: ["nope"] }, /There's no "nope"/);
    await refused({}, /Nothing to change/);
    assert.equal(JSON.parse(readFileSync(path.join(dir, "plan.json"), "utf8")).items.length, 12);
  });
});

test("changing, swapping and moving", () => {
  const dir = newDir();
  return withServer(dir, "2027-01-10", async (call) => {
    await call("plan_year", { items: DEMO });
    const moved = (await call("plan_year", { items: [{ id: "christmas-market-by-train", when: "2027-12-11", until: "2027-12-12" }] })).json;
    assert.match(moved.saved[0].when, /Dec 11.*Dec 12/);
    const swap = await call("plan_year", { remove: ["go-truffle-hunting"], items: [{ kind: "adventure", title: "Go truffle hunting", when: "2027-10-09" }] });
    assert.equal(swap.error, false, "a full year can still swap one for another");
    assert.equal(JSON.parse(readFileSync(path.join(dir, "plan.json"), "utf8")).items.length, 12);
  });
});

test("habits, checking off, undo and parallel calls", () =>
  withServer(newDir(), "2027-04-21", async (call) => {
    await call("plan_year", { items: DEMO });
    // Wednesday 21 April. Sunday the 18th belongs to last week.
    await Promise.all(["2027-04-18", "2027-04-19", "2027-04-20", "2027-04-21", "2027-04-21"].map((date) => call("check_off", { id: "read-10-pages", date })));
    let up = (await call("whats_coming_up")).json;
    const read = up.habits_now.find((h) => h.id === "read-10-pages");
    assert.deepEqual([read.this_week, read.days_done_in_total, read.done_today], ["3 of 7", 4, true]);
    assert.deepEqual(up.did_these_happen.map((i) => i.id), ["see-the-almond-trees-bloom", "sleep-in-a-lighthouse"]);

    await call("check_off", { id: "sleep-in-a-lighthouse", date: "2027-04-18" });
    await call("check_off", { id: "read-10-pages", undo: true });
    up = (await call("whats_coming_up")).json;
    assert.equal(up.adventures_done, "1 of 6");
    assert.equal(up.did_these_happen.length, 1);
    assert.equal(up.habits_now.find((h) => h.id === "read-10-pages").done_today, false);

    assert.match((await call("check_off", { id: "read-10-pages", date: "2027-04-22" })).text, /hasn't happened yet/);
    assert.match((await call("check_off", { id: "call-grandma" })).text, /runs from 2027-07-01/);
  }));

test("goals, things without a date and monthly habits", () => {
  const dir = newDir();
  return withServer(dir, "2027-02-20", async (call) => {
    await call("plan_year", {
      items: [
        { kind: "challenge", title: "Build a boat", when: "2027" },
        { kind: "adventure", title: "Fly a kite", when: "2027" },
        { kind: "adventure", title: "Ride a camel", when: "2027-06" },
        { kind: "goal", title: "Knot exam", when: "2027-02" },
        { kind: "habit", title: "Visit the harbor", when: "2027-01", times_per_month: 2 },
      ],
    });
    await call("check_off", { id: "visit-the-harbor", date: "2027-01-30" });
    await call("check_off", { id: "visit-the-harbor", date: "2027-02-03" });
    let up = (await call("whats_coming_up")).json;
    assert.equal(up.year_progress, "Day 51 of 365, 314 days left");
    assert.equal(up.habits_now[0].this_month, "1 of 2");
    assert.equal(up.habits_now[0].this_week, undefined);
    assert.equal(up.next_adventure.title, "Ride a camel", "a date beats no date");
    assert.deepEqual(up.next_30_days.map((i) => i.title), ["Knot exam"]);
    assert.deepEqual(up.no_date_yet.map((i) => i.title), ["Build a boat", "Fly a kite"]);
    assert.match(up.still_empty[0], /4 of 6 adventures still open\. Nothing in January-February, March-April, July/);

    await call("plan_year", { items: [{ id: "build-a-boat", when: "2027-08-01" }, { id: "visit-the-harbor", times_per_week: 1 }] });
    up = (await call("whats_coming_up")).json;
    assert.equal(up.big_challenge.days_away, 162);
    assert.deepEqual(up.no_date_yet.map((i) => i.title), ["Fly a kite"]);
    assert.deepEqual([up.habits_now[0].this_month, up.habits_now[0].this_week, up.habits_now[0].days_done_in_total], [undefined, "0 of 1", 2]);
    assert.match((await call("plan_year", { items: [{ kind: "habit", title: "x", when: "2027" }] })).text, /not for habits/);

    const html = readFileSync((await call("make_year_view", { open: false })).json.file, "utf8");
    assert.ok(html.includes("No date yet: Fly a kite."));
  });
});

test("the year view has the plan in it and no title can break the page", () => {
  const dir = newDir();
  return withServer(dir, "2027-01-10", async (call) => {
    assert.match((await call("make_year_view", { open: false })).text, /nothing planned/);
    await call("plan_year", { items: [{ kind: "challenge", title: `</script><b>"Hi" & bye`, when: "2027-03-01" }] });
    const r = (await call("make_year_view", { open: false })).json;
    const html = readFileSync(r.file, "utf8");
    assert.equal(html.split("</script>").length, 2, "only the page's own script tag closes");
    assert.ok(html.includes("&lt;/script&gt;&lt;b&gt;&quot;Hi&quot; &amp; bye"));
    assert.ok(!/https?:\/\//.test(html), "nothing is loaded from the internet");
    assert.equal(r.still_empty.length, 2);
  });
});

test("a damaged plan file is never replaced", () => {
  const dir = newDir();
  writeFileSync(path.join(dir, "plan.json"), "{ oops");
  return withServer(dir, "2027-01-10", async (call) => {
    assert.match((await call("plan_year", { items: DEMO })).text, /can't be read/);
    assert.equal(readFileSync(path.join(dir, "plan.json"), "utf8"), "{ oops");
  });
});
