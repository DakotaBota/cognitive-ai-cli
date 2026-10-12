#!/usr/bin/env node
import { appendFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import path from "node:path";

const store = process.env.COGAI_STORE ?? path.join(process.env.HOME, ".local/share/cognitive-ai");
const today = new Date().toISOString().slice(0, 10);
const dirs = {
  projects: path.join(store, "projects"),
  sessions: path.join(store, "sessions"),
  decisions: path.join(store, "decisions"),
  learnings: path.join(store, "learnings"),
  logs: path.join(store, ".logs")
};

async function files(dir) {
  if (!existsSync(dir)) return [];
  return (await readdir(dir)).filter((file) => file.endsWith(".md")).sort();
}

async function text(file) {
  try {
    return await readFile(file, "utf8");
  } catch {
    return "";
  }
}

async function recent(dir, limit = 5) {
  const names = (await files(dir)).reverse().slice(0, limit);
  return Promise.all(names.map(async (name) => ({ name, content: await text(path.join(dir, name)) })));
}

function title(content, fallback) {
  return content.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? fallback;
}

function shorten(value, limit = 1200) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > limit ? `${clean.slice(0, limit)}...` : clean;
}

function status(content) {
  return content.match(/^Status:\s*(.+)$/im)?.[1]?.trim() ?? "unknown";
}

async function context() {
  const index = await text(path.join(store, "INDEX.md"));
  const projects = await recent(dirs.projects, 8);
  const sessions = await recent(dirs.sessions, 5);
  const decisions = await recent(dirs.decisions, 8);
  const learnings = await recent(dirs.learnings, 8);
  return { index, projects, sessions, decisions, learnings };
}

function contextMarkdown(data) {
  const section = (label, items, formatter) => [
    `## ${label}`,
    ...(items.length ? items.map(formatter) : ["- none"]),
    ""
  ];
  return [
    "# Cognitive AI Working Context",
    "",
    shorten(data.index, 5000),
    "",
    ...section("Projects", data.projects, (item) => `- ${title(item.content, item.name)} [${status(item.content)}] (${item.name})`),
    ...section("Recent sessions", data.sessions, (item) => `- ${item.name}: ${shorten(item.content.match(/^##\s+(.+)$/m)?.[1] ?? "no summary")}`),
    ...section("Decisions", data.decisions, (item) => `- ${shorten(title(item.content, item.name))} (${item.name})`),
    ...section("Learnings", data.learnings, (item) => `- ${shorten(title(item.content, item.name))} (${item.name})`)
  ].join("\n");
}

async function briefing() {
  const data = await context();
  const outputLines = ["# Project Briefings", "", `Generated: ${new Date().toISOString()}`, ""];
  for (const item of data.projects) {
    const next = item.content.match(/^Next:\s*(.+)$/im)?.[1]?.trim() ?? "Review current status and choose the next action.";
    outputLines.push(`## ${title(item.content, item.name)}`, "", `- Status: ${status(item.content)}`, `- File: ${item.name}`, `- Next: ${next}`, "");
  }
  const file = path.join(store, "PROJECT-BRIEFINGS.md");
  await writeFile(file, `${outputLines.join("\n")}\n`);
  console.log(file);
}

async function confidence(args) {
  await mkdir(dirs.logs, { recursive: true });
  const file = path.join(dirs.logs, "memory-confidence.json");
  let entries = {};
  try {
    entries = JSON.parse(await readFile(file, "utf8"));
  } catch {}
  if (!args[0]) {
    console.log(JSON.stringify(entries, null, 2));
    return;
  }
  const score = Number(args[1]);
  if (!Number.isInteger(score) || score < 0 || score > 100) {
    throw new Error("usage: cog-confidence <memory-key> <0-100> [reason]");
  }
  entries[args[0]] = { score, reason: args.slice(2).join(" ") || "operator assessment", updatedAt: new Date().toISOString() };
  await writeFile(file, `${JSON.stringify(entries, null, 2)}\n`);
  console.log(`confidence: ${args[0]}=${score}`);
}

async function digest() {
  const data = await context();
  const file = path.join(dirs.sessions, `${today}-digest.md`);
  const lines = [
    `# Daily Digest - ${today}`,
    "",
    "## Active projects",
    ...data.projects.map((item) => `- ${title(item.content, item.name)} [${status(item.content)}]`),
    "",
    "## Recent work",
    ...data.sessions.map((item) => `- ${item.name}: ${item.content.match(/^##\s+(.+)$/m)?.[1] ?? "no summary"}`),
    "",
    "## Decisions",
    ...data.decisions.map((item) => `- ${title(item.content, item.name)}`),
    "",
    "## Learnings",
    ...data.learnings.map((item) => `- ${title(item.content, item.name)}`),
    ""
  ];
  await writeFile(file, `${lines.join("\n")}`);
  console.log(file);
}

async function handoff() {
  const raw = execFileSync("cognitive-ai", ["handoff", "--store", store, "--json"], { encoding: "utf8" });
  const handoff = JSON.parse(raw);
  const projectRoot = process.env.COGAI_PROJECT_ROOT ?? process.cwd();
  const file = path.join(projectRoot, "HANDOFF.md");
  await writeFile(file, handoff.markdown);
  console.log(`handoff: ${file}`);
}

async function dashboard() {
  const data = await context();
  const confidenceFile = path.join(dirs.logs, "memory-confidence.json");
  let confidence = {};
  try {
    confidence = JSON.parse(await readFile(confidenceFile, "utf8"));
  } catch {}
  const result = {
    generatedAt: new Date().toISOString(),
    store,
    activeProjects: data.projects.filter((item) => !["archived", "done", "complete"].includes(status(item.content))).length,
    recentSessions: data.sessions.length,
    decisions: data.decisions.length,
    learnings: data.learnings.length,
    confidenceEntries: Object.keys(confidence).length,
    next: data.projects[0] ? `Resume ${title(data.projects[0].content, data.projects[0].name)}` : "Create a project"
  };
  console.log(JSON.stringify(result, null, 2));
}

async function cogPrompt() {
  execFileSync("cognitive-ai", ["boot", "--store", store, "--no-open-auth"], { stdio: "ignore" });
  const data = await context();
  let rl;
  let interactiveSignal;
  try {
    let task;
    let approved = "";
    if (input.isTTY) {
      rl = createInterface({ input, output });
      const closed = new AbortController();
      interactiveSignal = closed.signal;
      rl.once("close", () => closed.abort());
      task = (await rl.question("What do you want to work on? ", { signal: interactiveSignal })).trim();
    } else {
      rl = createInterface({ input, crlfDelay: Infinity });
      const lines = [];
      for await (const line of rl) lines.push(line.trim());
      task = lines[0] ?? "";
      approved = lines[1] ?? "";
    }
    if (!task) throw new Error("a work request is required");
    let result;
    const timeout = Number(process.env.COGAI_PROMPT_TIMEOUT_MS ?? 240000);
    if (!Number.isInteger(timeout) || timeout <= 0 || timeout > 900000) {
      throw new Error("COGAI_PROMPT_TIMEOUT_MS must be an integer from 1 to 900000");
    }
    try {
      result = execFileSync(
        "python3",
        [path.join(path.dirname(new URL(import.meta.url).pathname), "promptlift_local.py")],
        { input: JSON.stringify({ task, context: contextMarkdown(data) }), encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], timeout, killSignal: "SIGKILL" }
      );
    } catch (error) {
      if (error.code === "ETIMEDOUT") throw new Error(`Draft generation timed out after ${timeout} ms; nothing was authorized`);
      throw new Error(`Draft generation failed: ${String(error.stderr || error.message).trim()}`);
    }
    const generated = JSON.parse(result);
    const draft = generated.prompt;
    if (typeof draft !== "string" || !draft.trim()) throw new Error("Ollama returned an empty prompt");
    console.log(`Draft model: ${generated.model ?? "configured local model"}`);
    console.log("\n--- PROPOSED PROMPT ---\n");
    console.log(draft);
    console.log("\n--- END PROPOSED PROMPT ---\n");
    if (input.isTTY) {
      try {
        approved = (await rl.question("Authorize this prompt for handoff? [y/N] ", { signal: interactiveSignal })).trim().toLowerCase();
      } catch (error) {
        if (error?.code !== "ERR_USE_AFTER_CLOSE" && error?.name !== "AbortError") throw error;
      }
    }
    approved = approved.toLowerCase();
    if (approved !== "y" && approved !== "yes") {
      console.log("Not authorized. Nothing was handed off.");
      return;
    }
    await mkdir(dirs.logs, { recursive: true });
    const file = path.join(dirs.logs, `cog-prompt-${new Date().toISOString().replace(/[:.]/g, "-")}.md`);
    await writeFile(file, `# Authorized Cog Prompt\n\nRequest: ${task}\n\n${draft}\n`);
    console.log(`Authorized prompt saved: ${file}`);
  } finally {
    rl?.close();
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
  case "briefing": await briefing(); break;
  case "confidence": await confidence(args); break;
  case "digest": await digest(); break;
  case "handoff": await handoff(); break;
  case "dashboard": await dashboard(); break;
  case "prompt": await cogPrompt(); break;
    default: throw new Error("usage: cog-tools <briefing|confidence|digest|handoff|dashboard|prompt>");
  }
}
main().catch((error) => {
  console.error(`cog-tools: ${error.message}`);
  process.exitCode = 1;
});
