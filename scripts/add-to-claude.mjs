// Adds Big Ass Year to Claude Desktop's settings and keeps everything already in there.
// Quit Claude Desktop first, or it can undo the change.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const server = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "server.js");
if (!existsSync(server)) throw new Error("Run `npm install` first.");

const base =
  process.platform === "win32" ? (process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"))
  : process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support")
  : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"));
const file = path.join(base, "Claude", "claude_desktop_config.json");

let config = {};
if (existsSync(file)) {
  config = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "") || "{}");
  copyFileSync(file, `${file}.backup`);
}
config.mcpServers = { ...config.mcpServers, "big-ass-year": { command: process.execPath, args: [server] } };
mkdirSync(path.dirname(file), { recursive: true });
writeFileSync(file, JSON.stringify(config, null, 2));
console.log(`Done. Servers in your config: ${Object.keys(config.mcpServers).join(", ")}`);
