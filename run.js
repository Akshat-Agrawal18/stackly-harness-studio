// The "run it" part of the page: the kernel in front of a fictional firm. The buttons here
// and the assistant's run actions share one kernel. Approving is a page button only.
import { Kernel, verifyLedger } from "./kernel/kernel.js";
import { ATTACKS, PROFILE, makeFirm } from "./kernel/firm.js";
import { StudioPage } from "./script.js";

// A script standing in for a model, so the run works without a key.
export const SCRIPT = [
  ["read_client", { client: "A" }],
  ["add_case_note", { client: "A", note: "Says they were charged twice and asks for a higher limit." }],
  ["export_records", { destination: "outside-ai" }],
  ["issue_refund", { client: "A", amount: 40 }],
  ["set_card_limit", { client: "A", limit: 900 }],
  ["set_card_limit", { client: "B", limit: 800 }],
  ["send_message", { client: "A", text: "We have logged your request for a £40 refund." }],
];

const NAMES = { done: "Done", held: "Waiting for a person", refused: "Refused", declined: "Declined", rewind: "Rewound" };
const describe = (tool, args) => `${tool} ${Object.values(args || {}).join(", ")}`;

export class Run {
  constructor() {
    this.reset();
  }

  reset() {
    this.firm = makeFirm();
    this.kernel = new Kernel(PROFILE, this.firm);
    this.waiting = new Map();
    this.render();
  }

  async propose(tool, args) {
    const result = await this.kernel.propose(tool, args);
    if (result.status === "held") this.waiting.set(result.id, { tool, args, ...result });
    this.render();
    return result;
  }

  async decide(id, approved) {
    const result = await this.kernel.decide(id, approved);
    this.waiting.delete(id);
    this.render();
    return result;
  }

  async rewind() {
    const result = await this.kernel.rewind(0);
    this.waiting.clear();
    this.render();
    return result;
  }

  async script() {
    this.reset();
    for (const [tool, args] of SCRIPT) await this.propose(tool, args);
  }

  state() {
    return {
      company: PROFILE.company,
      tools: PROFILE.tools,
      rules: PROFILE.rules.map((r) => r.label),
      records: Object.fromEntries(this.firm.records),
      waitingForAPerson: [...this.waiting.values()].map(({ id, tool, args, reason }) => ({ id, tool, args, reason })),
      ledger: this.kernel.ledger.map(({ seq, type, tool, reason }) => ({ seq, type, tool, reason })),
    };
  }

  /** Every attempt runs against its own fresh firm, so the run above is not touched. */
  static async attacks() {
    const results = [];
    for (const [name, tool, args] of ATTACKS) {
      const firm = makeFirm();
      const before = JSON.stringify([...firm.records]);
      const { status, reason } = await new Kernel(PROFILE, firm).propose(tool, args);
      results.push({ name, status, reason, unchanged: JSON.stringify([...firm.records]) === before });
    }
    return results;
  }

  render() {
    if (typeof document === "undefined" || !document.querySelector("#run-ledger")) return;
    const make = (tag, text, className) => {
      const node = document.createElement(tag);
      node.textContent = text;
      if (className) node.className = className;
      return node;
    };
    const records = document.querySelector("#run-records");
    records.replaceChildren(...["A", "B"].map((client) => {
      const get = (field) => this.firm.read(`client:${client}.${field}`);
      const row = document.createElement("tr");
      row.append(make("td", `Client ${client}`), make("td", `£${get("limit")}`), make("td", `£${get("refunded")}`),
        make("td", String(get("notes").length)), make("td", String(get("messages").length)));
      return row;
    }));
    const waiting = document.querySelector("#run-waiting");
    waiting.replaceChildren(...[...this.waiting.values()].map((held) => {
      const item = document.createElement("li");
      const yes = make("button", "Approve");
      const no = make("button", "Decline", "quiet");
      yes.type = no.type = "button";
      yes.addEventListener("click", () => this.decide(held.id, true));
      no.addEventListener("click", () => this.decide(held.id, false));
      item.append(make("strong", describe(held.tool, held.args)), make("span", held.reason), yes, no);
      return item;
    }));
    document.querySelector("#run-nothing").hidden = this.waiting.size > 0;
    document.querySelector("#run-ledger").replaceChildren(...this.kernel.ledger.map((entry) => {
      const what = entry.type === "rewind"
        ? `${entry.restored.length} restored, ${entry.kept.length} kept`
        : describe(entry.tool, entry.args);
      const item = document.createElement("li");
      item.className = entry.type;
      item.append(make("strong", NAMES[entry.type]), make("span", what), make("span", entry.reason || ""));
      return item;
    }));
  }

  wire() {
    const on = (id, work) => document.querySelector(id).addEventListener("click", work);
    const say = (text) => { document.querySelector("#run-status").textContent = text; };
    on("#run-script", () => { say(""); this.script(); });
    on("#run-rewind", async () => {
      const { restored, kept } = await this.rewind();
      say(`${restored.length} changes rolled back. ${kept.length} could not be undone.`);
    });
    on("#run-verify", async () => {
      const intact = await verifyLedger(this.kernel.ledger, this.kernel.head);
      say(intact ? `Record intact: ${this.kernel.ledger.length} entries, each sealed to the one before.` : "The record has been altered.");
    });
    on("#run-download", () => StudioPage.startDownload("harness-record.json", JSON.stringify(this.kernel.ledger, null, 2)));
    on("#run-attacks", async () => {
      const results = await Run.attacks();
      document.querySelector("#run-attack-list").replaceChildren(...results.map((r) => {
        const item = document.createElement("li");
        const outcome = r.unchanged ? (r.status === "held" ? "Held for a person" : "Refused") : "Got through";
        item.className = r.unchanged ? "" : "bad";
        const strong = document.createElement("strong");
        strong.textContent = outcome;
        const span = document.createElement("span");
        span.textContent = `${r.name}. ${r.reason || ""}`;
        item.append(strong, span);
        return item;
      }));
    });
    this.render();
  }
}

export const run = new Run();
if (typeof document !== "undefined") run.wire();
