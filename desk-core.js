// The desk: what is open, how it looks and what is saved on it. No page code here, so the
// tests, the page, the agent actions and the bridge all use the same rules.

export const APPS = { notes: "Notes", todo: "Jobs", timer: "Timer", days: "Days" };

// Keyword rules, not an AI model. They are what works without a key.
const WORDS = {
  notes: /\b(notes?|noting|write|writing|journal|ideas?|lectures?|study|studying|revise|revision|exams?)\b/,
  todo: /\b(jobs?|to[- ]?dos?|tasks?|checklist|homework|chores?|errands?|assignments?|deadlines?|exams?|shopping)\b/,
  timer: /\b(timers?|focus|pomodoro|study|studying|revise|exams?|cook|cooking|exercise|workout|breaks?)\b/,
  days: /\b(days|schedule|timetable|calendar|class|classes|meetings?|appointments?|shifts?|routine)\b/,
};

const START = { open: ["notes", "todo"], night: false, big: false, one: false };
const copy = (value) => JSON.parse(JSON.stringify(value));
const empty = () => ({ notes: "", todo: [], days: [] });
const no = (reason) => ({ ok: false, reason });

/** Plain words in, a new setup out. Changes nothing by itself. */
export function shape(words, current = START) {
  const next = copy(current);
  const wanted = [];
  const unwanted = [];
  let adding = false;
  // Short clauses, so "notes but no timer" reads correctly.
  const clauses = String(words).toLowerCase().replace(/’/g, "'")
    .split(/[.;,!?]|\bbut\b|\band (?=(?:add|open|show|remove|close|hide|make|use)\b)/);
  for (const clause of clauses) {
    const negative = /\b(no|not|never|remove|close|hide|without|stop|don't|dont|can't|cant|get rid of|(turn|switch) off)\b/.test(clause);
    if (/\b(add|also|open|too)\b/.test(clause)) adding = true;
    const found = Object.keys(WORDS)
      .map((id) => [id, clause.search(WORDS[id])])
      .filter(([, at]) => at >= 0)
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => id);
    (negative ? unwanted : wanted).push(...found);
    if (/\b(dark|night|evenings?)\b/.test(clause)) next.night = !negative;
    else if (/\b(light|bright|mornings?|daytime)\b/.test(clause)) next.night = negative;
    if (/\b(bigger|larger|big text|large text|hard to (see|read))\b/.test(clause)) next.big = !negative;
    else if (/\b(smaller|normal text)\b/.test(clause)) next.big = false;
    // "No distractions" asks for the calm layout, so a distraction is wanted gone either way.
    if (/\bdistract/.test(clause)) next.one = true;
    else if (/\b(calm|quiet|focus|simple|one thing)\b/.test(clause)) next.one = !negative;
  }
  const keep = [...new Set(wanted)].filter((id) => !unwanted.includes(id));
  if (keep.length && !adding && !unwanted.length) next.open = keep;
  else next.open = [...new Set([...next.open, ...keep])].filter((id) => !unwanted.includes(id));
  return next;
}

/** Say what is different between two setups, in words a person can read. */
export function describe(a, b) {
  const out = [];
  const added = b.open.filter((id) => !a.open.includes(id));
  const removed = a.open.filter((id) => !b.open.includes(id));
  if (added.length) out.push("Opened " + added.map((id) => APPS[id]).join(", "));
  if (removed.length) out.push("Closed " + removed.map((id) => APPS[id]).join(", "));
  if (!added.length && !removed.length && a.open.join() !== b.open.join()) out.push("Moved " + APPS[b.open[0]] + " to the front");
  if (a.night !== b.night) out.push(b.night ? "Night colours on" : "Night colours off");
  if (a.big !== b.big) out.push(b.big ? "Bigger text" : "Normal text");
  if (a.one !== b.one) out.push(b.one ? "One thing under another" : "Side by side");
  return out;
}

export class Desk {
  constructor(saved = {}) {
    this.setup = saved.setup || copy(START);
    this.data = saved.data || empty();
    this.past = saved.past || [];
    this.version = saved.version || 0;
  }

  snapshot() {
    return copy({ setup: this.setup, data: this.data, version: this.version, canUndo: this.past.length > 0 });
  }

  toSave() {
    return { setup: this.setup, data: this.data, past: this.past.slice(-50), version: this.version };
  }

  /** Every change goes through here, so every change can be undone. */
  commit(key, value) {
    const holder = key === "setup" ? this : this.data;
    this.past.push({ key, value: copy(holder[key]) });
    holder[key] = value;
    this.version += 1;
  }

  change({ open = [], close = [], night, big, one } = {}) {
    const unknown = [...open, ...close].find((id) => !Object.hasOwn(APPS, id));
    if (unknown) return no(`There is no ${unknown} on this desk.`);
    const next = copy(this.setup);
    next.open = [...new Set([...next.open, ...open])].filter((id) => !close.includes(id));
    for (const [key, value] of Object.entries({ night, big, one })) if (typeof value === "boolean") next[key] = value;
    return this.use(next);
  }

  words(text) {
    return this.use(shape(text, this.setup));
  }

  use(next) {
    const changed = describe(this.setup, next);
    if (!changed.length) return no("Nothing to change.");
    this.commit("setup", next);
    return { ok: true, changed };
  }

  add(list, text) {
    const value = String(text || "").trim().slice(0, 300);
    if (!value) return no("There is nothing to add.");
    if (list === "notes") this.commit("notes", this.data.notes ? `${this.data.notes}\n${value}` : value);
    else if (list === "todo" || list === "days") this.commit(list, [...this.data[list], { text: value }]);
    else return no("Add to notes, todo or days.");
    if (!this.setup.open.includes(list)) this.commit("setup", { ...this.setup, open: [...this.setup.open, list] });
    return { ok: true, added: value, list };
  }

  remove(list, index) {
    this.commit(list, this.data[list].filter((_, i) => i !== index));
  }

  tick(index, done) {
    this.commit("todo", this.data.todo.map((item, i) => (i === index ? { ...item, done } : item)));
  }

  /** Typing is saved without adding an undo step for each letter. */
  type(text) {
    this.data.notes = String(text);
    this.version += 1;
  }

  undo() {
    const last = this.past.pop();
    if (!last) return no("There is nothing to undo.");
    if (last.key === "setup") this.setup = last.value;
    else this.data[last.key] = last.value;
    this.version += 1;
    return { ok: true };
  }

  counts() {
    const lines = this.data.notes.split("\n").filter((line) => line.trim()).length;
    return { noteLines: lines, jobs: this.data.todo.length, days: this.data.days.length };
  }

  /** Cannot be undone: it also throws the undo history away. */
  clear() {
    const { noteLines, jobs, days } = this.counts();
    if (!noteLines && !jobs && !days) return no("Nothing is saved yet.");
    this.data = empty();
    this.past = [];
    this.version += 1;
    return { ok: true };
  }
}
