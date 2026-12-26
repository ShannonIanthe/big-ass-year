/**
 * The year on one page: a self-contained HTML file that draws a 1080x1350 poster on a canvas.
 * Fonts are embedded, so nothing is loaded from the internet.
 *
 * Every month is a row and every day is a box. Each habit has its own thin lane through the year,
 * faint once the habit has started and bright on the days it was done. Past days are crossed off.
 */

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { daysBetween, yearProgress } from "./dates.js";
import type { Item } from "./plan.js";

const require = createRequire(import.meta.url);
const font = (file: string) => readFileSync(require.resolve(`@fontsource/${file}`)).toString("base64");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });

function when(i: Item): string {
  if (i.year_only) return i.start.slice(0, 4);
  if (i.month_only) return fmt(i.start, { month: "long" });
  const from = fmt(i.start, { month: "short", day: "numeric" });
  if (i.start === i.end) return from;
  return `${from} - ${i.start.slice(0, 7) === i.end.slice(0, 7) ? Number(i.end.slice(8)) : fmt(i.end, { month: "short", day: "numeric" })}`;
}

function countdown(i: Item, on: string): string {
  if (i.done_on) return "Done!";
  if (i.year_only) return "No date yet";
  if (i.month_only) return "Day to be picked";
  const n = daysBetween(on, i.start);
  if (n > 0) return `${n} ${n === 1 ? "day" : "days"} to go`;
  return i.end >= on ? "It's happening" : "";
}

/** "3x a week, from April", or how many days it's been done. */
function habitNote(h: Item): string {
  const n = h.log?.length ?? 0;
  if (n) return `${n} ${n === 1 ? "day" : "days"} done`;
  const from = `from ${fmt(h.start, h.start.endsWith("-01") ? { month: "long" } : { month: "short", day: "numeric" })}`;
  if (h.times_per_month) return `${h.times_per_month}x a month, ${from}`;
  return h.times_per_week && h.times_per_week < 7 ? `${h.times_per_week}x a week, ${from}` : from;
}

export function renderYear(year: number, plan: Item[], on: string): string {
  const challenge = plan.find((i) => i.kind === "challenge");
  const events = plan.filter((i) => i.kind !== "habit" && !i.year_only);
  const undated = plan.filter((i) => i.year_only && i.kind !== "challenge");
  const habits = plan.filter((i) => i.kind === "habit");
  const data = {
    year,
    today: on,
    progress: yearProgress(year, on),
    challenge: challenge ? { title: challenge.title, when: when(challenge), countdown: countdown(challenge, on) } : null,
    events: events.map((i) => ({ title: i.title, kind: i.kind, start: i.start, end: i.end, monthOnly: i.month_only, done: !!i.done_on })),
    undated: undated.map((i) => (i.done_on ? `${i.title} (done)` : i.title)).join(", "),
    habits: habits.map((h) => ({
      title: h.title,
      start: h.start,
      log: h.log ?? [],
      note: habitNote(h),
    })),
  };
  // "<" is escaped so no title can close the script tag.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const alt = [
    `My ${year} on one page. ${data.progress.day}, ${data.progress.left}.`,
    challenge ? `Big challenge: ${challenge.title}, ${when(challenge)}.` : "No big challenge yet.",
    ...plan.filter((i) => i.kind === "adventure").map((i) => `Adventure: ${i.title}, ${when(i)}.`),
    ...plan.filter((i) => i.kind === "goal" && !i.year_only).map((i) => `Goal: ${i.title}, ${when(i)}.`),
    ...(data.undated ? [`No date yet: ${data.undated}.`] : []),
    ...data.habits.map((h) => `Habit: ${h.title}, ${h.note}.`),
  ].join(" ");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Big Ass ${year}</title>
<style>
  @font-face{font-family:Bagel;src:url(data:font/woff2;base64,${font("bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2")})}
  @font-face{font-family:Familjen;font-weight:500;src:url(data:font/woff2;base64,${font("familjen-grotesk/files/familjen-grotesk-latin-500-normal.woff2")})}
  @font-face{font-family:Familjen;font-weight:700;src:url(data:font/woff2;base64,${font("familjen-grotesk/files/familjen-grotesk-latin-700-normal.woff2")})}
  html,body{margin:0;background:#04301c;min-height:100%}
  body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;min-height:100vh;box-sizing:border-box;padding:16px}
  canvas{display:block;height:min(calc(100vh - 92px),calc((100vw - 32px)*1.25));aspect-ratio:4/5}
  button{font:700 16px Familjen,system-ui,sans-serif;padding:11px 20px;border:0;border-radius:6px;background:#ffe14a;color:#04301c;cursor:pointer}
  button+button{background:transparent;color:#e9f7dc;box-shadow:inset 0 0 0 2px #2c7a50}
  button:focus-visible{outline:3px solid #fff;outline-offset:2px}
  @media print{@page{margin:0} body{padding:0;min-height:0;-webkit-print-color-adjust:exact;print-color-adjust:exact} canvas{height:auto;width:100vw} .buttons{display:none}}
</style></head><body>
<canvas id="year" width="1080" height="1350" role="img" aria-label="${esc(alt)}"></canvas>
<div class="buttons"><button id="save">Save as PNG</button> <button id="print">Print</button> <button id="replay">Replay</button></div>
<script>
const D = ${json};
const C = { ground:"#07522e", cell:"#11693d", weekend:"#1d7c4c", ink:"#04301c", pale:"#e9f7dc", big:"#ffe14a", trip:"#ff7a33", goal:"#e9f7dc", habits:["#ff9ecb","#8fd6ff","#f4f1e6","#b9a6ff"] };
const cv = document.getElementById("year"), x = cv.getContext("2d");
const W = 1080, H = 1350, M = 48;
const DISPLAY = "Bagel, 'Arial Black', sans-serif", BODY = "Familjen, system-ui, sans-serif";
const GX = 122, GY = 416, ROW = D.undated ? 59 : 62, CW = (W - M - GX) / 31, LANE = 4.5, LANES = 4 * LANE + 3;
const clamp = (n) => Math.max(0, Math.min(1, n));
const ease = (n) => 1 - Math.pow(1 - clamp(n), 3);
const text = (s, px, py, font, color, align = "left") => { x.font = font; x.fillStyle = color; x.textAlign = align; x.fillText(s, px, py); };
const two = (n) => String(n).padStart(2, "0");

// Largest size at which the text fits. If even the smallest doesn't, the end is cut with "...".
function fit(s, style, max, maxLines, size, min) {
  for (;; size -= 1) {
    x.font = style.replace("$", size + "px");
    const lines = [""];
    for (const w of s.split(/\\s+/)) {
      const cur = lines[lines.length - 1], next = cur ? cur + " " + w : w;
      if (!cur || x.measureText(next).width <= max) lines[lines.length - 1] = next; else lines.push(w);
    }
    const fits = lines.length <= maxLines && lines.every((l) => x.measureText(l).width <= max);
    if (fits || size <= min) {
      const kept = lines.slice(0, maxLines);
      if (lines.length > maxLines) kept[maxLines - 1] += "...";
      return { size, font: x.font, lines: kept.map((l) => {
        if (x.measureText(l).width <= max) return l;
        l = l.replace(/\\.{3}$/, "");
        while (l.length > 1 && x.measureText(l + "...").width > max) l = l.slice(0, -1);
        return l.trimEnd() + "...";
      }) };
    }
  }
}

function check(px, py, s, color) {
  x.strokeStyle = color; x.lineWidth = s * 0.2; x.lineCap = x.lineJoin = "round";
  x.beginPath(); x.moveTo(px, py); x.lineTo(px + s * 0.32, py + s * 0.32); x.lineTo(px + s * 0.9, py - s * 0.4); x.stroke();
}

// Each event becomes one block per month it touches. Labels go in the wider free gap next to the block.
const blocks = Array.from({ length: 12 }, () => []);
for (const e of D.events) {
  if (e.monthOnly) { blocks[+e.start.slice(5, 7) - 1].push({ e, from: 0, to: -1, label: true }); continue; }
  for (let m = +e.start.slice(5, 7); m <= +e.end.slice(5, 7); m++) {
    const first = m === +e.start.slice(5, 7), last = m === +e.end.slice(5, 7), len = new Date(Date.UTC(D.year, m, 0)).getUTCDate();
    blocks[m - 1].push({ e, from: first ? +e.start.slice(8) - 1 : 0, to: last ? +e.end.slice(8) - 1 : len - 1, label: first });
  }
}
function layoutRow(row) {
  const dated = row.filter((b) => b.to >= 0).sort((a, b) => a.from - b.from);
  const taken = dated.map((b) => [GX + b.from * CW, GX + (b.to + 1) * CW]);
  const free = (from, dir) => {
    const edges = dir > 0 ? taken.map((t) => t[0]).filter((v) => v >= from - 1) : taken.map((t) => t[1]).filter((v) => v <= from + 1);
    return dir > 0 ? Math.min(W - M, ...edges) - from : from - Math.max(GX, ...edges);
  };
  for (const b of dated) {
    if (!b.label) continue;
    const inside = (b.to - b.from + 1) * CW - 2 - 50 - (b.e.done ? 34 : 0);
    if (inside > 200) { b.inside = fit(b.e.title, "700 $ " + BODY, inside, 1, 29, 19); continue; }
    const l = GX + b.from * CW, r = GX + (b.to + 1) * CW, extra = b.e.done ? 34 : 0;
    const right = free(r, 1), left = free(l, -1);
    const f = (max) => fit(b.e.title, "700 $ " + BODY, max - 18 - extra, 1, 29, 19);
    let side = 1, t = f(right);
    const alt = f(left);
    if (left > right && (alt.size > t.size || alt.lines[0].length > t.lines[0].length)) { side = -1; t = alt; }
    x.font = t.font;
    const w = x.measureText(t.lines[0]).width + 18 + extra;
    if ((side > 0 ? right : left) < 60) { b.box = null; continue; }
    b.box = { l: side > 0 ? r : l - w, w, t };
    taken.push([b.box.l, b.box.l + w]);
  }
  // Month-only plans take the first free stretch that fits.
  for (const b of row.filter((q) => q.to < 0)) {
    const s = [...taken].sort((p, q) => p[0] - q[0]);
    let start = GX, best = [GX, 0];
    for (const t of [...s, [W - M, W - M]]) { if (t[0] - start > best[1]) best = [start, t[0] - start]; start = Math.max(start, t[1]); }
    const extra = b.e.done ? 34 : 0, t = fit(b.e.title, "700 $ " + BODY, best[1] - 24 - extra, 1, 29, 19);
    x.font = t.font;
    const w = x.measureText(t.lines[0]).width + 22 + extra;
    if (best[1] < 60) { b.box = null; continue; }
    b.box = { l: best[0], w, t };
    taken.push([b.box.l, b.box.l + w + 6]);
  }
}
let laidOut = false;

function draw(t) {
  if (!laidOut) { blocks.forEach(layoutRow); laidOut = true; }
  x.fillStyle = C.ground; x.fillRect(0, 0, W, H);

  // --- title, as wide as the page
  const title = "BIG ASS " + D.year, a = ease(t / 0.15);
  x.font = "100px " + DISPLAY;
  const m = x.measureText(title), size = 100 * (W - M * 2) / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  x.save(); x.beginPath(); x.rect(0, 0, W, 204); x.clip();
  text(title, M + m.actualBoundingBoxLeft * size / 100, 176 + (1 - a) * 170, size + "px " + DISPLAY, C.pale);
  x.restore();

  x.globalAlpha = a;
  text(D.progress.day, M, 42, "700 28px " + BODY, C.big);
  text(D.progress.left, W - M, 42, "700 28px " + BODY, C.pale, "right");
  x.globalAlpha = 1;

  // --- the big challenge
  const b = ease((t - 0.12) / 0.15);
  x.fillStyle = C.big; x.fillRect(0, 204, W * b, 158);
  if (b > 0.6) {
    x.globalAlpha = clamp((b - 0.6) / 0.4);
    if (D.challenge) {
      const f = fit(D.challenge.title, "$ " + DISPLAY, 660, 2, 62, 30), lh = f.size * 1.02, top = 283 - (f.lines.length * lh) / 2 + f.size * 0.82;
      f.lines.forEach((l, i) => text(l, M, top + i * lh, f.font, C.ink));
      const d = fit(D.challenge.when, "$ " + DISPLAY, 280, 1, 46, 22);
      text(d.lines[0], W - M, D.challenge.countdown ? 279 : 298, d.font, C.ink, "right");
      text(D.challenge.countdown, W - M, 318, "700 30px " + BODY, C.ink, "right");
    } else text("No big challenge yet", M, 303, "56px " + DISPLAY, C.ink);
    x.globalAlpha = 1;
  }

  // --- the grid
  for (const n of [1, 5, 10, 15, 20, 25, 30]) text(String(n), GX + (n - 0.5) * CW, GY - 13, "500 21px " + BODY, C.pale, "center");
  for (let r = 0; r < 12; r++) {
    const p = ease((t - 0.22 - r * 0.022) / 0.12); if (p <= 0) continue;
    const hidden = blocks[r].filter((q) => q.label && !q.box && !q.inside).length;
    const y = GY + r * ROW, mm = two(r + 1), len = new Date(Date.UTC(D.year, r + 1, 0)).getUTCDate(), h = ROW - 6;
    x.globalAlpha = p;
    text(["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][r], M, y + 38, "700 29px " + BODY, C.pale);
    if (hidden) text("+" + hidden + " more", M, y + 56, "700 17px " + BODY, C.trip);
    for (let d = 0; d < len; d++) {
      const iso = D.year + "-" + mm + "-" + two(d + 1), wd = new Date(iso + "T00:00:00Z").getUTCDay(), px = GX + d * CW;
      x.fillStyle = wd === 0 || wd === 6 ? C.weekend : C.cell;
      x.fillRect(px, y, CW - 2, h);
      if (iso < D.today) {
        const cx = px + CW / 2 - 1, cy = y + (h - LANES) / 2, s = 8;
        x.strokeStyle = C.pale; x.globalAlpha = p * 0.6; x.lineWidth = 2.5; x.lineCap = "round";
        x.beginPath(); x.moveTo(cx - s, cy - s); x.lineTo(cx + s, cy + s); x.moveTo(cx + s, cy - s); x.lineTo(cx - s, cy + s); x.stroke();
        x.globalAlpha = p;
      }
    }
    // habit lanes grow from left to right
    D.habits.forEach((q, i) => {
      const reach = clamp((t - 0.55 - i * 0.05) / 0.2) * len;
      for (let d = 0; d < Math.min(len, reach); d++) {
        const iso = D.year + "-" + mm + "-" + two(d + 1); if (iso < q.start) continue;
        const done = q.log.includes(iso);
        x.globalAlpha = done ? 1 : 0.42; x.fillStyle = C.habits[i];
        const ly = y + h - LANES + 1 + i * LANE;
        x.fillRect(GX + d * CW, done ? ly - 0.5 : ly + 0.75, done ? CW : CW - 2, done ? 4 : 2);
      }
    });
    x.globalAlpha = 1;
    if (D.today.startsWith(D.year + "-" + mm)) {
      x.strokeStyle = "#fff"; x.lineWidth = 3; x.strokeRect(GX + (+D.today.slice(8) - 1) * CW - 1.5, y - 1.5, CW + 1, h + 3);
    }
  }

  // --- adventures and the challenge, on their days
  const order = D.events.map((e) => e);
  blocks.forEach((row, r) => row.forEach((q) => {
    const p = ease((t - 0.5 - order.indexOf(q.e) * 0.045) / 0.1); if (p <= 0) return;
    const y = GY + r * ROW, h = ROW - 6 - LANES, color = { challenge: C.big, adventure: C.trip, goal: C.goal }[q.e.kind];
    x.save(); x.translate(0, (1 - p) * -16); x.globalAlpha = p;
    if (q.box) {
      const g = q.box;
      x.fillStyle = C.ink; x.fillRect(g.l, y, g.w, h);
      if (q.e.monthOnly) { x.strokeStyle = color; x.lineWidth = 2; x.setLineDash([6, 5]); x.strokeRect(g.l + 1, y + 1, g.w - 2, h - 2); x.setLineDash([]); }
      if (q.e.done) check(g.l + 10, y + h / 2 + 1, 22, color);
      text(g.t.lines[0], g.l + (q.e.monthOnly ? 11 : 9) + (q.e.done ? 34 : 0), y + h / 2 + g.t.size * 0.33, g.t.font, color);
    }
    if (q.to >= 0) {
      const l = GX + q.from * CW, w = (q.to - q.from + 1) * CW - 2;
      x.fillStyle = color; x.fillRect(l, y, w, h);
      if (q.label) text(String(q.from + 1), l + (CW - 2) / 2, y + h / 2 + 7, "700 20px " + BODY, C.ink, "center");
      if (q.inside) {
        if (q.e.done) check(l + 40, y + h / 2 + 1, 22, C.ink);
        text(q.inside.lines[0], l + 40 + (q.e.done ? 34 : 0), y + h / 2 + q.inside.size * 0.33, q.inside.font, C.ink);
      }
    }
    x.restore();
  }));

  // --- habits, in the colors of their lanes
  if (D.undated) {
    x.globalAlpha = ease((t - 0.75) / 0.15);
    const head = "No date yet: ", y = GY + 12 * ROW + 28;
    text(head, M, y, "700 25px " + BODY, C.big);
    const hw = x.measureText(head).width + 4, u = fit(D.undated, "700 $ " + BODY, W - M * 2 - hw, 1, 25, 18);
    text(u.lines[0], M + hw, y, u.font, C.pale);
    x.globalAlpha = 1;
  }
  const fy = 1172, fw = W / 4;
  for (let i = 0; i < 4; i++) {
    const p = ease((t - 0.6 - i * 0.05) / 0.15), q = D.habits[i], top = fy + (1 - p) * (H - fy), l = i * fw;
    if (!q) { text("Habit " + (i + 1) + "?", l + (i ? 24 : M), fy + 76, "700 28px " + BODY, "#6fb58c"); continue; }
    x.fillStyle = C.habits[i]; x.fillRect(l, top, fw + 1, H - fy);
    const px = l + (i ? 24 : M), max = fw - (i ? 24 : M) - (i === 3 ? M : 14);
    const f = fit(q.title, "700 $ " + BODY, max, 3, 33, 21);
    f.lines.forEach((s, n) => text(s, px, top + 48 + n * f.size * 1.08, f.font, C.ink));
    const n = fit(q.note, "500 $ " + BODY, max, 1, 24, 16);
    text(n.lines[0], px, top + H - fy - 32, n.font, C.ink);
  }
}

let raf;
function play() {
  cancelAnimationFrame(raf);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || location.hash === "#still") return draw(1);
  const start = performance.now(), run = (now) => { const t = clamp((now - start) / 5000); draw(t); if (t < 1) raf = requestAnimationFrame(run); };
  raf = requestAnimationFrame(run);
}
const finish = () => { cancelAnimationFrame(raf); draw(1); };
document.getElementById("replay").onclick = play;
document.getElementById("print").onclick = () => { finish(); window.print(); };
document.getElementById("save").onclick = () => {
  finish();
  cv.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "big-ass-" + D.year + ".png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); });
};
Promise.all(["40px Bagel", "500 20px Familjen", "700 20px Familjen"].map((f) => document.fonts.load(f))).finally(play);
</script></body></html>`;
}
