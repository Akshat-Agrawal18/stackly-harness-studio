// The page of Stackly Harness Studio. The buttons and forms below call the same
// StudioPage methods that the assistant's site actions call (site-actions.js), so there
// is one set of rules. The rules themselves live in studio-core.js.
import { StudioCore } from "./studio-core.js";

/**
 * Holds the draft, renders it, and exposes the operations as methods.
 */
export class StudioPage {
  /**
   * Create the page object around an empty draft.
   */
  constructor() {
    this.core = new StudioCore();
    this.lastExport = null;
  }

  /**
   * Return the facts a reader needs: the catalog, the draft and the lint result.
   *
   * :return: Plain JSON data with the current version.
   */
  getState() {
    return {
      catalog: StudioCore.catalog(),
      draft: this.core.snapshot(),
      lint: this.core.lint(),
      lastExport: this.lastExport,
    };
  }

  /**
   * Change the business profile, then redraw.
   *
   * :param profile: name, sector and goal, any of them.
   * :return: The core's result.
   */
  setProfile(profile) {
    return this.after(this.core.setProfile(profile));
  }

  /**
   * Add a tool, then redraw.
   *
   * :param tool: name, purpose, effect and optionally approval and undo.
   * :return: The core's result.
   */
  addTool(tool) {
    return this.after(this.core.addTool(tool));
  }

  /**
   * Remove a tool, then redraw.
   *
   * :param name: The tool's name.
   * :return: The core's result.
   */
  removeTool(name) {
    return this.after(this.core.removeTool(name));
  }

  /**
   * Add a sector's starter tools, then redraw.
   *
   * :param sector: A sector id.
   * :return: The core's result, with the names added.
   */
  applyStarter(sector) {
    return this.after(this.core.applyStarter(sector));
  }

  /**
   * Set the step budget, then redraw.
   *
   * :param maxSteps: A whole number from 1 to 30.
   * :return: The core's result.
   */
  setMaxSteps(maxSteps) {
    return this.after(this.core.setMaxSteps(maxSteps));
  }

  /**
   * Check a harness without changing anything. With no argument, checks the draft.
   *
   * :param harness: Optional {business, maxSteps, tools}.
   * :return: The lint result.
   */
  lintHarness(harness) {
    return this.core.lint(harness);
  }

  /**
   * Check, without changing anything, whether the draft can be exported now. The
   * confirmation dialog calls this first, and refuses to open when the answer is no.
   *
   * :return: {ok: true, filename, tools, version} or {ok: false, reason}.
   */
  checkExport() {
    const built = this.core.buildSpec();
    if (!built.ok) {
      return { ok: false, reason: built.reason, findings: built.findings };
    }
    return { ok: true, filename: built.filename, tools: built.tools, version: this.core.version, bytes: built.text.length };
  }

  /**
   * Export the draft as a JSON file. The download starts in a browser; nothing is sent
   * anywhere. A stale version is refused, so the file matches what the visitor reviewed.
   *
   * :param args: {expectedVersion}.
   * :return: A receipt, or {ok: false, reason}.
   */
  exportHarness(args) {
    if (args.expectedVersion !== this.core.version) {
      return { ok: false, reason: `The draft changed (now version ${this.core.version}, you reviewed ${args.expectedVersion}). Read it again and confirm again.` };
    }
    const built = this.core.buildSpec();
    if (!built.ok) {
      return { ok: false, reason: built.reason, findings: built.findings };
    }
    const started = StudioPage.startDownload(built.filename, built.text);
    this.lastExport = { filename: built.filename, tools: built.tools, version: this.core.version, downloadStarted: started };
    this.render();
    return { ok: true, ...this.lastExport, note: started ? "Download started in the browser. Whether the file was saved is up to the browser." : "No browser here, so no file was written." };
  }

  /**
   * Start a browser download of text. Does nothing outside a browser.
   *
   * :param filename: The file name.
   * :param text: The file's content.
   * :return: True when a download was started.
   */
  static startDownload(filename, text) {
    if (typeof document === "undefined" || typeof Blob === "undefined") {
      return false;
    }
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(URL.revokeObjectURL.bind(URL, url), 10000);
    return true;
  }

  /**
   * Redraw after an operation and pass its result on.
   *
   * :param result: What the core returned.
   * :return: The same result.
   */
  after(result) {
    this.render();
    return result;
  }

  /**
   * Redraw the page from the draft. Does nothing outside a browser.
   */
  render() {
    if (typeof document === "undefined" || !document.querySelector("#tool-rows")) {
      return;
    }
    const draft = this.core.snapshot();
    document.querySelector("#profile-name").value = draft.business.name;
    document.querySelector("#profile-goal").value = draft.business.goal;
    document.querySelector("#profile-sector").value = draft.business.sector;
    document.querySelector("#max-steps").value = String(draft.maxSteps);
    document.querySelector("#draft-version").textContent = `Draft version ${draft.version}`;
    StudioPage.renderTools(draft.tools, this.removeTool.bind(this));
    StudioPage.renderLint(this.core.lint());
    const last = document.querySelector("#last-export");
    last.textContent = this.lastExport
      ? `Last export: ${this.lastExport.filename} (${this.lastExport.tools} tools, draft version ${this.lastExport.version}).`
      : "";
  }

  /**
   * Draw the tool table with text nodes only, so no page or model text becomes markup.
   *
   * :param tools: The draft's tools.
   * :param remove: Called with a tool name to remove it.
   */
  static renderTools(tools, remove) {
    const body = document.querySelector("#tool-rows");
    body.replaceChildren();
    document.querySelector("#tool-empty").hidden = tools.length > 0;
    for (const tool of tools) {
      const row = document.createElement("tr");
      for (const text of [tool.name, tool.effect, tool.approval, tool.purpose, tool.undo || "-"]) {
        const cell = document.createElement("td");
        cell.textContent = text;
        cell.dataset.label = ["Tool", "Effect", "Approval", "Purpose", "Undo"][row.children.length];
        row.append(cell);
      }
      row.children[1].className = `effect effect-${tool.effect}`;
      const last = document.createElement("td");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "quiet";
      button.textContent = "Remove";
      button.setAttribute("aria-label", `Remove tool ${tool.name}`);
      button.addEventListener("click", remove.bind(null, tool.name));
      last.append(button);
      row.append(last);
      body.append(row);
    }
  }

  /**
   * Draw the lint findings.
   *
   * :param lint: The lint result.
   */
  static renderLint(lint) {
    const head = document.querySelector("#lint-summary");
    head.textContent = lint.ready
      ? `Ready to export (${lint.warnings} warning${lint.warnings === 1 ? "" : "s"}).`
      : `Not ready: ${lint.errors} error${lint.errors === 1 ? "" : "s"}.`;
    head.className = lint.ready ? "ok" : "bad";
    const list = document.querySelector("#lint-list");
    list.replaceChildren();
    for (const finding of lint.findings) {
      const item = document.createElement("li");
      item.className = finding.severity;
      item.textContent = `${finding.severity === "error" ? "Error" : "Warning"}: ${finding.message}`;
      list.append(item);
    }
    document.querySelector("#export-button").disabled = !lint.ready;
  }

  /**
   * Wire the page's own forms and buttons to the methods above.
   */
  static wire() {
    const page = App.page;
    const select = document.querySelector("#profile-sector");
    for (const [id, sector] of Object.entries(StudioCore.SECTORS)) {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = sector.label;
      select.append(option);
    }
    const message = document.querySelector("#form-message");
    const report = function report(result) {
      message.textContent = result.ok ? "" : result.reason;
      return result;
    };
    document.querySelector("#profile-form").addEventListener("submit", function onSubmit(event) {
      event.preventDefault();
    });
    document.querySelector("#profile-form").addEventListener("input", function onInput() {
      page.setProfile({
        name: document.querySelector("#profile-name").value,
        goal: document.querySelector("#profile-goal").value,
      });
    });
    document.querySelector("#starter-button").addEventListener("click", function onStarter() {
      report(page.applyStarter(select.value || "restaurant"));
    });
    document.querySelector("#add-form").addEventListener("submit", function onAdd(event) {
      event.preventDefault();
      const form = new FormData(event.target);
      const result = report(page.addTool({
        name: form.get("name"),
        purpose: form.get("purpose"),
        effect: form.get("effect"),
        undo: form.get("undo"),
      }));
      if (result.ok) {
        event.target.reset();
      }
    });
    document.querySelector("#max-steps").addEventListener("change", function onSteps(event) {
      report(page.setMaxSteps(Number(event.target.value)));
    });
    document.querySelector("#export-button").addEventListener("click", function onExport() {
      const check = page.checkExport();
      if (!check.ok) {
        report(check);
        return;
      }
      report(page.exportHarness({ expectedVersion: check.version }));
    });
    page.render();
  }
}

/**
 * The module's single entry point. site-actions.js and site.js import App.
 */
export class App {
  static page = new StudioPage();
}

if (typeof document !== "undefined") {
  StudioPage.wire();
}
