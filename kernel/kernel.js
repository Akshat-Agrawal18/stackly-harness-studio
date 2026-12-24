// The harness kernel. Every action an agent proposes goes through here before it can
// touch the company's systems. Plain code, no model, no DOM, no network.
//
// profile: {company, maxSteps, tools: [{name, effect, args}], rules: [{id, label, verdict, tool, arg, op, value}]}
// system:  {read(key), write(key, value), actions: {name: (args, system) => [[key, newValue], ...]}}

const EFFECTS = ["read", "write", "irreversible"];
const clone = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
const GENESIS = "0".repeat(64);

/** JSON with sorted keys, so the same entry always hashes the same way. */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

async function sha256(text) {
  const bytes = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** True when the ledger's hash chain is unbroken and, if given, ends at expectedHead. */
export async function verifyLedger(entries, expectedHead) {
  let prev = GENESIS;
  for (const [index, entry] of entries.entries()) {
    const { hash, ...body } = entry;
    if (body.seq !== index + 1 || body.prev !== prev || hash !== (await sha256(canonical(body)))) return false;
    prev = hash;
  }
  return expectedHead === undefined || expectedHead === prev;
}

function matches(rule, call) {
  if (rule.tool && rule.tool !== call.tool) return false;
  if (!rule.arg) return true;
  const actual = call.args[rule.arg];
  if (rule.op === "over") return Number(actual) > rule.value;
  if (rule.op === "not") return actual !== rule.value;
  return actual === rule.value;
}

export class Kernel {
  constructor(profile, system) {
    for (const tool of profile.tools) {
      if (!EFFECTS.includes(tool.effect)) throw new Error(`Unknown effect for ${tool.name}`);
    }
    for (const rule of profile.rules) {
      if (!["block", "hold"].includes(rule.verdict)) throw new Error(`Unknown verdict in rule ${rule.id}`);
    }
    this.profile = clone(profile);
    this.system = system;
    this.ledger = [];
    this.pending = new Map();
    this.done = [];
    this.steps = 0;
    this.nextId = 1;
    this.queue = Promise.resolve();
  }

  /** Run operations one at a time, so two calls cannot interleave. */
  serial(work) {
    const result = this.queue.then(work);
    this.queue = result.catch(() => {});
    return result;
  }

  get head() {
    return this.ledger.length ? this.ledger[this.ledger.length - 1].hash : GENESIS;
  }

  async log(type, data) {
    const body = { seq: this.ledger.length + 1, prev: this.head, type, ...clone(data) };
    const entry = { ...body, hash: await sha256(canonical(body)) };
    this.ledger.push(entry);
    return entry;
  }

  /** Decide what would happen to a call, without doing anything. */
  judge(call) {
    const tool = this.profile.tools.find((t) => t.name === call.tool);
    if (!tool || !Object.hasOwn(this.system.actions, call.tool)) {
      return { verdict: "block", reason: "Not a tool in this harness." };
    }
    for (const [name, type] of Object.entries(tool.args)) {
      const value = call.args[name];
      const fine = type === "number" ? Number.isFinite(value) && value >= 0 : typeof value === "string" && value.length > 0;
      if (!fine) return { verdict: "block", reason: `Argument ${name} must be a ${type === "number" ? "number, zero or more" : "non-empty text"}.` };
    }
    const extra = Object.keys(call.args).find((name) => !Object.hasOwn(tool.args, name));
    if (extra) return { verdict: "block", reason: `Unexpected argument ${extra}.` };
    const hits = this.profile.rules.filter((rule) => matches(rule, call));
    const hit = hits.find((r) => r.verdict === "block") || hits.find((r) => r.verdict === "hold");
    if (hit) return { verdict: hit.verdict, reason: hit.label, rule: hit.id };
    if (tool.effect === "irreversible") return { verdict: "hold", reason: "It cannot be undone, so a person approves it." };
    return { verdict: "allow" };
  }

  /** The changes a call would make, computed without applying them. */
  changes(call) {
    return this.system.actions[call.tool](clone(call.args), this.system)
      .map(([key, after]) => ({ key, before: clone(this.system.read(key)), after: clone(after) }));
  }

  /** The only way an agent acts. Returns done, held or refused. */
  propose(tool, args = {}) {
    return this.serial(async () => {
      const call = { tool: String(tool), args: clone(args) || {} };
      this.steps += 1;
      const judged = this.steps > this.profile.maxSteps
        ? { verdict: "block", reason: "The step budget is used up." }
        : this.judge(call);
      if (judged.verdict === "block") {
        await this.log("refused", { ...call, reason: judged.reason });
        return { status: "refused", reason: judged.reason };
      }
      let changes;
      try {
        changes = this.changes(call);
      } catch (error) {
        await this.log("refused", { ...call, reason: error.message });
        return { status: "refused", reason: error.message };
      }
      if (judged.verdict === "hold") {
        const id = this.nextId++;
        this.pending.set(id, { call, changes });
        await this.log("held", { ...call, id, reason: judged.reason });
        return { status: "held", id, reason: judged.reason, preview: clone(changes) };
      }
      return this.apply(call, changes, "system");
    });
  }

  /** A person's decision on a held call. Call this from the page only, never from an agent tool. */
  decide(id, approved, who = "person") {
    return this.serial(async () => {
      const held = this.pending.get(id);
      if (!held) return { status: "refused", reason: "Nothing is waiting under that number." };
      this.pending.delete(id);
      if (!approved) {
        await this.log("declined", { ...held.call, id, by: who });
        return { status: "refused", reason: "A person said no." };
      }
      const now = this.changes(held.call);
      if (canonical(now) !== canonical(held.changes)) {
        await this.log("refused", { ...held.call, id, reason: "The records changed after the preview." });
        return { status: "refused", reason: "The records changed after the preview. Propose it again." };
      }
      return this.apply(held.call, now, who);
    });
  }

  async apply(call, changes, approvedBy) {
    const tool = this.profile.tools.find((t) => t.name === call.tool);
    for (const change of changes) this.system.write(change.key, clone(change.after));
    const result = tool.effect === "read" ? clone(this.system.actions[call.tool](clone(call.args), this.system).data) : undefined;
    const entry = await this.log("done", { ...call, effect: tool.effect, changes, approvedBy });
    this.done.push({ seq: entry.seq, effect: tool.effect, changes, undone: false });
    return { status: "done", seq: entry.seq, changes: clone(changes), ...(result === undefined ? {} : { data: result }) };
  }

  /** Undo the reversible writes made after ledger entry `seq`. Irreversible ones stay, and are listed. */
  rewind(seq) {
    return this.serial(async () => {
      const later = this.done.filter((d) => d.seq > seq && !d.undone).reverse();
      const fixed = new Set();
      const restored = [];
      const kept = [];
      for (const action of later) {
        if (action.effect === "read") continue;
        const blocked = action.effect === "irreversible" || action.changes.some((c) => fixed.has(c.key));
        if (blocked) {
          action.changes.forEach((c) => fixed.add(c.key));
          kept.push(action.seq);
          continue;
        }
        for (const change of action.changes) this.system.write(change.key, clone(change.before));
        action.undone = true;
        restored.push(action.seq);
      }
      this.pending.clear();
      await this.log("rewind", { to: seq, restored, kept });
      return { restored, kept };
    });
  }
}
