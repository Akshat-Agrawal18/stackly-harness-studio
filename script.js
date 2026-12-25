// The page. Its buttons and the agent's actions call the same methods on App.page.
import { APPS, Desk } from "./desk-core.js";

const KEY = "stackly-desk";
const FULL = 25 * 60;
const inBrowser = typeof document !== "undefined";

// Fixed drawings only. Nothing a person types is ever treated as HTML.
const PATHS = {
  notes: "M5 3h11l3 3v15H5z M9 9h6 M9 13h6 M9 17h3",
  todo: "M4 6l2 2 3-4 M4 16l2 2 3-4 M12 6h8 M12 16h8",
  timer: "M12 6a8 8 0 1 0 .1 0z M12 10v4l3 2 M9 2h6",
  days: "M4 5h16v16H4z M4 10h16 M8 3v4 M16 3v4",
  night: "M20 14A8 8 0 1 1 10 4a7 7 0 0 0 10 10z",
  big: "M3 20L10 4l7 16 M6 14h8 M19 3v6 M16 6h6",
  one: "M7 4h10v16H7z",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3",
  go: "M5 12l5 5 9-10",
  undo: "M9 7L4 12l5 5 M4 12h10a6 6 0 0 1 0 12",
  play: "M7 4l13 8-13 8z",
  pause: "M8 5v14 M16 5v14",
  again: "M4 12a8 8 0 1 0 3-6 M7 2v4h4",
  add: "M12 5v14 M5 12h14",
  remove: "M6 6l12 12 M18 6L6 18",
};

export class DeskPage {
  constructor() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch {}
    this.desk = new Desk(saved);
    this.left = FULL;
    this.full = FULL;
    this.ends = 0;
    this.ticking = null;
  }

  // ---- operations, shared with the agent -------------------------------------------

  getState() {
    return { apps: APPS, ...this.desk.snapshot(), timer: { running: Boolean(this.ticking), secondsLeft: this.left } };
  }

  changeDesk(patch) { return this.done(this.desk.change(patch)); }
  useWords(text) { return this.done(this.desk.words(text)); }
  addItem(list, text) { return this.done(this.desk.add(list, text)); }
  undo() { return this.done(this.desk.undo()); }

  checkClear() {
    const counts = this.desk.counts();
    const some = counts.noteLines || counts.jobs || counts.days;
    return some ? { ok: true, version: this.desk.version, ...counts } : { ok: false, reason: "Nothing is saved yet." };
  }

  clearDesk({ expectedVersion }) {
    if (expectedVersion !== this.desk.version) return { ok: false, reason: "The desk changed since it was read. Ask again." };
    return this.done(this.desk.clear());
  }

  startTimer(minutes = 25) {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) return { ok: false, reason: "Pick 1 to 120 minutes." };
    if (!this.desk.setup.open.includes("timer")) this.desk.change({ open: ["timer"] });
    this.full = this.left = minutes * 60;
    this.run();
    return this.done({ ok: true, minutes });
  }

  done(result) {
    if (result.ok) {
      try { localStorage.setItem(KEY, JSON.stringify(this.desk.toSave())); } catch {}
      this.render();
    }
    return result;
  }

  // ---- timer ------------------------------------------------------------------------

  run() {
    clearInterval(this.ticking);
    this.ends = Date.now() + this.left * 1000;
    this.ticking = setInterval(() => this.tickTimer(), 500);
    this.ticking.unref?.();
  }

  stop() {
    clearInterval(this.ticking);
    this.ticking = null;
  }

  // Counts from the clock, so it stays right in a background tab.
  tickTimer() {
    this.left = Math.max(0, Math.round((this.ends - Date.now()) / 1000));
    const face = inBrowser && document.querySelector("#face");
    if (face) {
      face.textContent = this.mmss();
      document.querySelector("#bar").value = this.full - this.left;
    }
    if (!this.left) { this.stop(); this.say("Time is up!"); this.render(); }
  }

  mmss() {
    return String(Math.floor(this.left / 60)).padStart(2, "0") + ":" + String(this.left % 60).padStart(2, "0");
  }

  // ---- drawing ----------------------------------------------------------------------

  say(text) {
    if (inBrowser) document.querySelector("#said").textContent = text;
  }

  icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", PATHS[name]);
    svg.append(path);
    return svg;
  }

  make(tag, props = {}, ...kids) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...kids);
    return node;
  }

  button(name, label, onclick, showText) {
    const node = this.make("button", { type: "button", onclick, title: label, ariaLabel: label }, this.icon(name));
    if (showText) node.append(label);
    return node;
  }

  list(key, hint, withTick) {
    const input = this.make("input", { placeholder: hint, ariaLabel: hint });
    const add = () => { if (this.addItem(key, input.value).ok) document.querySelector(`#new-${key}`).focus(); };
    input.id = `new-${key}`;
    input.onkeydown = (e) => { if (e.key === "Enter") add(); };
    const items = this.desk.data[key].map((item, i) => {
      const row = this.make("li", { className: item.done ? "done" : "" });
      if (withTick) row.append(this.make("input", { type: "checkbox", checked: Boolean(item.done), ariaLabel: "Done: " + item.text, onchange: (e) => { this.desk.tick(i, e.target.checked); this.done({ ok: true }); } }));
      row.append(this.make("span", { textContent: item.text }), this.button("remove", "Remove " + item.text, () => { this.desk.remove(key, i); this.done({ ok: true }); }));
      return row;
    });
    return [this.make("ul", {}, ...items), this.make("div", { className: "row" }, input, this.button("add", "Add", add))];
  }

  view(id) {
    if (id === "notes") {
      return [this.make("textarea", { value: this.desk.data.notes, ariaLabel: "Notes", placeholder: "Write here", oninput: (e) => { this.desk.type(e.target.value); try { localStorage.setItem(KEY, JSON.stringify(this.desk.toSave())); } catch {} } })];
    }
    if (id === "todo") return this.list("todo", "A job to do", true);
    if (id === "days") return this.list("days", "Monday 10:00 Maths", false);
    return [
      this.make("div", { className: "time", id: "face", textContent: this.mmss() }),
      this.make("progress", { id: "bar", max: this.full, value: this.full - this.left, ariaLabel: "Time used" }),
      this.make("div", { className: "row" },
        this.button(this.ticking ? "pause" : "play", this.ticking ? "Pause" : "Start", () => {
          if (this.ticking) this.stop();
          else { if (!this.left) this.left = this.full; this.run(); }
          this.render();
        }, true),
        this.button("again", "Again", () => { this.stop(); this.left = this.full; this.render(); }, true)),
    ];
  }

  render() {
    if (!inBrowser) return;
    const screen = document.querySelector("#screen");
    if (!screen) return;
    const { setup } = this.desk;
    for (const key of ["night", "big", "one"]) screen.classList.toggle(key, setup[key]);
    for (const node of screen.querySelectorAll("[data-app]")) node.setAttribute("aria-pressed", setup.open.includes(node.dataset.app));
    for (const node of screen.querySelectorAll("[data-look]")) node.setAttribute("aria-pressed", setup[node.dataset.look]);
    document.querySelector("#desk").replaceChildren(...setup.open.map((id) =>
      this.make("section", {}, this.make("h3", {}, this.icon(id), APPS[id]), ...this.view(id))));
    document.querySelector("#undo").disabled = !this.desk.past.length;
  }

  // A typed or spoken request goes to the AI helper when it has a key, else to the rules.
  ask(text) {
    const chat = document.querySelector("#ns-input");
    if (document.body.dataset.helper === "ready" && chat) {
      chat.value = text;
      document.querySelector("#ns-send").click();
      this.say("Asking the AI helper. Its answer is further down.");
    } else {
      const result = this.useWords(text);
      if (!result.ok) return this.say("I didn’t get that. Try “notes” or “timer”.");
      this.say(result.changed.join(". ") + ".");
    }
    document.querySelector("#words").value = "";
  }

  wire() {
    const pictures = (box, attr, labels, press) => {
      for (const [key, label] of Object.entries(labels)) {
        const node = this.button(key, label, () => { press(key); }, true);
        node.dataset[attr] = key;
        document.querySelector(box).append(node);
      }
    };
    pictures("#apps", "app", APPS, (id) => {
      const open = this.desk.setup.open.includes(id);
      this.changeDesk(open ? { close: [id] } : { open: [id] });
      this.say(`${APPS[id]} ${open ? "closed" : "opened"}.`);
    });
    pictures("#looks", "look", { night: "Night", big: "Big", one: "One" }, (key) => {
      this.changeDesk({ [key]: !this.desk.setup[key] });
      this.say("Done.");
    });
    document.querySelector("#go").append(this.icon("go"));
    document.querySelector("#undo").append(this.icon("undo"));
    document.querySelector("#undo").onclick = () => this.say(this.undo().ok ? "Undone." : "Nothing to undo.");
    document.querySelector("#ask").onsubmit = (e) => {
      e.preventDefault();
      const text = document.querySelector("#words").value.trim();
      if (text) this.ask(text);
    };
    for (const chip of document.querySelectorAll("[data-say]")) chip.onclick = () => this.ask(chip.dataset.say);

    // Talking is offered only where the browser has speech recognition.
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Speech) {
      const mic = document.querySelector("#mic");
      mic.hidden = false;
      mic.append(this.icon("mic"));
      mic.onclick = () => {
        const heard = new Speech();
        heard.onresult = (e) => this.ask(e.results[0][0].transcript);
        heard.onerror = () => this.say("I could not hear you.");
        heard.onend = () => mic.setAttribute("aria-pressed", "false");
        mic.setAttribute("aria-pressed", "true");
        this.say("Listening");
        heard.start();
      };
    }
    this.render();
  }
}

export const App = { page: new DeskPage() };
if (inBrowser) App.page.wire();
