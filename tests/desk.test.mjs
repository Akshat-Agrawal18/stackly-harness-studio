// Run: node --test "tests/*.test.mjs"
// The real runtime and page code with a scripted model. No LLM provider is called.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ActionRegistry } from "../runtime/actions.js";
import { AgentNetwork, validateNetwork } from "../runtime/kernel.js";
import { runAgent } from "../runtime/runner.js";
import { TraceBus } from "../runtime/trace.js";
import { ScriptedModel } from "./scripted_model.mjs";
import { Desk, shape } from "../desk-core.js";
import { App, DeskPage } from "../script.js";
import { registerActions } from "../site-actions.js";
import { registerActions as registerBridge } from "../bridge/bridge-actions.js";

const NETWORK = "stackly_desk";
const BASE = "http://localhost:8080";
const json = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));

async function agent(steps, confirm) {
  const manifest = await json("../agent-manifest.json");
  const network = new AgentNetwork(await json(`../${NETWORK}.network.json`), NETWORK);
  const actions = new ActionRegistry();
  await registerActions({ register: actions.register.bind(actions, { base: BASE, network: NETWORK }) });
  const ctx = {
    network, manifest, actions, baseOrigin: BASE, displayOrigin: "localhost:8080", trace: new TraceBus(),
    isTop: true, frontMan: network.findFrontMan(), history: [], llm: new ScriptedModel(steps), confirmWebsiteActions: confirm,
  };
  return { manifest, network, actions, run: (text) => runAgent(ctx, ctx.frontMan, text, null, []) };
}

test("a student's words shape the desk", () => {
  const setup = shape("I have an exam in two weeks, I study best at night and I get distracted easily");
  assert.deepEqual([...setup.open].sort(), ["notes", "timer", "todo"]);
  assert.ok(setup.night && setup.one);
});

test("'no timer' closes only the timer, 'add' keeps what is open", () => {
  const start = { open: ["notes", "timer"], night: false, big: false, one: false };
  assert.deepEqual(shape("no timer", start).open, ["notes"]);
  assert.deepEqual(shape("also add my timetable", start).open, ["notes", "timer", "days"]);
});

test("unknown words change nothing", () => {
  const desk = new Desk();
  assert.equal(desk.words("purple elephants").ok, false);
  assert.equal(desk.version, 0);
});

test("undo takes back changes to the look and to saved things", () => {
  const desk = new Desk();
  desk.change({ night: true });
  desk.add("todo", "maths sheet");
  desk.undo();
  assert.equal(desk.data.todo.length, 0);
  desk.undo();
  assert.equal(desk.setup.night, false);
  assert.equal(desk.undo().ok, false);
});

test("clearing cannot be undone, and refuses a stale version", () => {
  const page = new DeskPage();
  page.addItem("notes", "keep me");
  const { version } = page.checkClear();
  page.addItem("todo", "one more");
  assert.equal(page.clearDesk({ expectedVersion: version }).ok, false);
  assert.equal(page.clearDesk({ expectedVersion: page.checkClear().version }).ok, true);
  assert.equal(page.undo().ok, false);
  assert.equal(page.desk.data.notes, "");
});

test("the network is valid and matches the manifest and actions", async () => {
  const { manifest, network, actions } = await agent([]);
  assert.deepEqual(validateNetwork(network).errors, []);
  assert.equal(network.findFrontMan(), manifest.networks[0].front_man);
  const registered = actions.catalog({ base: BASE, network: NETWORK });
  assert.deepEqual(registered.map((a) => a.name).sort(), [...manifest.actions.agentTools].sort());
  assert.equal(registered.find((a) => a.name === "clear_desk").effect, "irreversible");
});

test("other sites get one read and nothing else", async () => {
  const shared = [];
  await registerBridge({ register: (definition) => shared.push(definition) });
  assert.deepEqual(shared.map((d) => [d.name, d.effect]), [["suggest_desk", "read"]]);
  const before = App.page.desk.version;
  assert.deepEqual(shared[0].execute({ words: "timer at night" }).setup.open, ["timer"]);
  assert.equal(App.page.desk.version, before);
});

test("the agent changes the desk, and a declined delete removes nothing", async () => {
  App.page.desk = new Desk();
  App.page.addItem("notes", "lecture 3");
  let asked = 0;
  const { run } = await agent([
    { tool: "website_change_desk", arguments: { open: ["timer"], night: true } },
    { tool: "website_get_desk", arguments: {} },
    { tool: "website_clear_desk", arguments: { expectedVersion: 2 } },
    { text: "I kept your things." },
  ], async () => { asked += 1; return false; });
  await run("Night please, with a timer. Then delete everything.");
  assert.equal(asked, 1);
  assert.ok(App.page.desk.setup.night && App.page.desk.setup.open.includes("timer"));
  assert.equal(App.page.desk.data.notes, "lecture 3");
});
