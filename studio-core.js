// Pure logic for Stackly Harness Studio. No DOM, no network. The page (script.js), the
// agents' site actions (site-actions.js) and the shared bridge (bridge/bridge-actions.js)
// all use this one module, so every rule lives in one place and outside the model.

/**
 * A draft "harness": the tools an AI agent may use in one business, how risky each tool
 * is, and the limits around the agent. It is data, never code.
 */
export class StudioCore {
  static EFFECTS = ["read", "write", "irreversible"];
  static APPROVALS = ["human", "none"];
  static MAX_TOOLS = 12;
  static NAME_PATTERN = /^[a-z][a-z0-9_]{2,39}$/;

  /**
   * Example starting points. They are written by Stackly as illustrations of typical
   * business tasks. They are not data about any real business.
   */
  static SECTORS = {
    clinic_front_desk: {
      label: "Clinic front desk",
      tools: [
        ["read_opening_hours", "Read the clinic's opening hours and services.", "read", "none", ""],
        ["find_free_slots", "List free appointment slots for a date.", "read", "none", ""],
        ["hold_slot", "Hold one slot for a patient while they confirm.", "write", "none", "release_slot frees the hold"],
        ["release_slot", "Release a held slot.", "write", "none", "hold_slot holds it again if still free"],
        ["cancel_appointment", "Cancel a confirmed appointment.", "irreversible", "human", ""],
      ],
    },
    restaurant: {
      label: "Restaurant",
      tools: [
        ["read_menu", "Read the menu with ingredients and allergens.", "read", "none", ""],
        ["check_table_availability", "Check free tables for a date, time and party size.", "read", "none", ""],
        ["hold_table", "Hold a table for a few minutes.", "write", "none", "release_table frees the hold"],
        ["release_table", "Release a held table.", "write", "none", "hold_table holds it again if still free"],
        ["confirm_booking", "Confirm the booking and notify the restaurant.", "irreversible", "human", ""],
      ],
    },
    retail_shop: {
      label: "Retail shop",
      tools: [
        ["read_catalog", "Read products, prices and sizes.", "read", "none", ""],
        ["check_stock", "Check stock for one product.", "read", "none", ""],
        ["add_to_basket", "Add a product to the visitor's basket.", "write", "none", "remove_from_basket takes it out"],
        ["remove_from_basket", "Remove a product from the basket.", "write", "none", "add_to_basket puts it back"],
        ["place_order", "Place the order for the basket.", "irreversible", "human", ""],
      ],
    },
    accounting_practice: {
      label: "Accounting practice",
      tools: [
        ["read_service_list", "Read the services and fees the practice publishes.", "read", "none", ""],
        ["read_filing_deadlines", "Read the practice's published filing deadlines.", "read", "none", ""],
        ["draft_client_email", "Draft an email to a client for a human to review.", "write", "none", "discard_draft deletes the draft"],
        ["discard_draft", "Delete an unsent draft.", "write", "none", "draft_client_email writes a new one"],
        ["send_client_email", "Send a reviewed email to a client.", "irreversible", "human", ""],
      ],
    },
    letting_agency: {
      label: "Letting agency",
      tools: [
        ["list_properties", "List available properties with rent and rooms.", "read", "none", ""],
        ["check_viewing_slots", "List free viewing slots for a property.", "read", "none", ""],
        ["request_viewing", "Request a viewing slot for a visitor.", "write", "none", "withdraw_viewing cancels the request"],
        ["withdraw_viewing", "Withdraw a viewing request.", "write", "none", "request_viewing asks again if still free"],
        ["send_tenancy_offer", "Send a tenancy offer to a visitor.", "irreversible", "human", ""],
      ],
    },
  };

  /**
   * Start with an empty draft.
   */
  constructor() {
    this.version = 0;
    this.business = { name: "", sector: "", goal: "" };
    this.maxSteps = 12;
    this.tools = [];
  }

  /**
   * Describe the choices a visitor and an agent can make, as plain data.
   *
   * :return: The effect classes, approval modes, limits and starter sectors.
   */
  static catalog() {
    return {
      effects: {
        read: "Looks something up. Changes nothing. Runs without asking.",
        write: "Changes something the visitor can undo. Needs an undo path.",
        irreversible: "Cannot be undone. A human must approve it before it runs.",
      },
      approvals: StudioCore.APPROVALS,
      maxTools: StudioCore.MAX_TOOLS,
      maxStepsRange: [1, 30],
      toolNamePattern: "lowercase letters, digits and underscores, 3 to 40 characters, starting with a letter",
      sectors: Object.entries(StudioCore.SECTORS).map(function describe(entry) {
        return { id: entry[0], label: entry[1].label, tools: entry[1].tools.map(StudioCore.toolFromRow).map((tool) => tool.name) };
      }),
    };
  }

  /**
   * Turn a starter row into a tool object.
   *
   * :param row: [name, purpose, effect, approval, undo].
   * :return: The tool.
   */
  static toolFromRow(row) {
    return { name: row[0], purpose: row[1], effect: row[2], approval: row[3], undo: row[4] };
  }

  /**
   * Return a copy of the draft that is safe to hand to a reader.
   *
   * :return: The draft as plain JSON data.
   */
  snapshot() {
    return JSON.parse(JSON.stringify({
      version: this.version,
      business: this.business,
      maxSteps: this.maxSteps,
      tools: this.tools,
    }));
  }

  /**
   * Set the business profile. Refuses text that is too long or an unknown sector.
   *
   * :param profile: Any of name, sector and goal.
   * :return: {ok: true, ...snapshot} or {ok: false, reason}.
   */
  setProfile(profile) {
    const next = { ...this.business };
    for (const key of ["name", "goal"]) {
      if (profile[key] !== undefined) {
        const text = String(profile[key]).trim();
        if (text.length > (key === "name" ? 80 : 300)) {
          return { ok: false, reason: `${key} is too long (limit ${key === "name" ? 80 : 300} characters).`, field: key };
        }
        next[key] = text;
      }
    }
    if (profile.sector !== undefined) {
      if (profile.sector !== "" && !Object.hasOwn(StudioCore.SECTORS, profile.sector)) {
        return { ok: false, reason: `Unknown sector "${profile.sector}". Use one of: ${Object.keys(StudioCore.SECTORS).join(", ")}.`, field: "sector" };
      }
      next.sector = profile.sector;
    }
    this.business = next;
    return this.changed();
  }

  /**
   * Add one tool to the draft.
   *
   * :param tool: name, purpose, effect and optionally approval and undo.
   * :return: {ok: true, ...snapshot} or {ok: false, reason, field}.
   */
  addTool(tool) {
    const name = String(tool.name || "").trim();
    if (!StudioCore.NAME_PATTERN.test(name)) {
      return { ok: false, reason: `Tool name "${name}" must be ${StudioCore.catalog().toolNamePattern}.`, field: "name" };
    }
    if (!StudioCore.EFFECTS.includes(tool.effect)) {
      return { ok: false, reason: `Effect must be one of: ${StudioCore.EFFECTS.join(", ")}.`, field: "effect" };
    }
    if (this.tools.some((existing) => existing.name === name)) {
      return { ok: false, reason: `A tool named "${name}" is already in the draft.`, field: "name" };
    }
    if (this.tools.length >= StudioCore.MAX_TOOLS) {
      return { ok: false, reason: `A draft holds at most ${StudioCore.MAX_TOOLS} tools. Remove one first.`, field: "name" };
    }
    const purpose = String(tool.purpose || "").trim();
    if (purpose.length < 5 || purpose.length > 200) {
      return { ok: false, reason: "Purpose must be 5 to 200 characters.", field: "purpose" };
    }
    const undo = String(tool.undo || "").trim();
    if (undo.length > 200) {
      return { ok: false, reason: "Undo note is limited to 200 characters.", field: "undo" };
    }
    // An irreversible tool defaults to human approval. Anyone may still weaken it; the
    // linter then blocks the export, so the rule is enforced here, not by the model.
    const approval = tool.approval || (tool.effect === "irreversible" ? "human" : "none");
    if (!StudioCore.APPROVALS.includes(approval)) {
      return { ok: false, reason: `Approval must be one of: ${StudioCore.APPROVALS.join(", ")}.`, field: "approval" };
    }
    this.tools.push({ name, purpose, effect: tool.effect, approval, undo });
    return this.changed();
  }

  /**
   * Remove one tool by name.
   *
   * :param name: The tool's name.
   * :return: {ok: true, ...snapshot} or {ok: false, reason}.
   */
  removeTool(name) {
    const index = this.tools.findIndex((tool) => tool.name === name);
    if (index < 0) {
      return { ok: false, reason: `No tool named "${name}" in the draft.`, field: "name" };
    }
    this.tools.splice(index, 1);
    return this.changed();
  }

  /**
   * Add the starter tools of one sector that are not in the draft yet. Tools already in
   * the draft are kept as they are.
   *
   * :param sector: A key of SECTORS.
   * :return: {ok: true, added: [...], ...snapshot} or {ok: false, reason}.
   */
  applyStarter(sector) {
    if (!Object.hasOwn(StudioCore.SECTORS, sector)) {
      return { ok: false, reason: `Unknown sector "${sector}". Use one of: ${Object.keys(StudioCore.SECTORS).join(", ")}.`, field: "sector" };
    }
    const rows = StudioCore.SECTORS[sector].tools.map(StudioCore.toolFromRow);
    const missing = rows.filter((row) => !this.tools.some((tool) => tool.name === row.name));
    if (this.tools.length + missing.length > StudioCore.MAX_TOOLS) {
      return { ok: false, reason: `Adding those tools would pass the limit of ${StudioCore.MAX_TOOLS}. Remove some first.` };
    }
    this.tools.push(...missing);
    this.business = { ...this.business, sector };
    const result = this.changed();
    return { ...result, added: missing.map((tool) => tool.name) };
  }

  /**
   * Set the most model-and-tool round trips the harness allows per request.
   *
   * :param maxSteps: An integer from 1 to 30.
   * :return: {ok: true, ...snapshot} or {ok: false, reason}.
   */
  setMaxSteps(maxSteps) {
    if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 30) {
      return { ok: false, reason: "maxSteps must be a whole number from 1 to 30.", field: "maxSteps" };
    }
    this.maxSteps = maxSteps;
    return this.changed();
  }

  /**
   * Bump the version after a change, and return the new snapshot.
   *
   * :return: {ok: true, ...snapshot}.
   */
  changed() {
    this.version += 1;
    return { ok: true, ...this.snapshot() };
  }

  /**
   * Check a harness against the fixed rules. Deterministic: the same harness always gets
   * the same findings, and no model is involved.
   *
   * :param harness: {business, maxSteps, tools}. Defaults to this draft.
   * :return: {ready, errors, warnings, findings: [{severity, rule, message}]}.
   */
  lint(harness) {
    const spec = harness || this.snapshot();
    const tools = Array.isArray(spec.tools) ? spec.tools : [];
    const findings = [];
    const add = (severity, rule, message) => findings.push({ severity, rule, message });
    if (tools.length === 0) {
      add("error", "has-tools", "The harness has no tools. An agent with no tools can only talk.");
    }
    if (tools.length > 0 && !tools.some((tool) => tool.effect === "read")) {
      add("error", "has-read", "No read tool. The agent would have to guess facts instead of looking them up.");
    }
    for (const tool of tools) {
      if (!StudioCore.EFFECTS.includes(tool.effect)) {
        add("error", "known-effect", `Tool "${tool.name}" has an unknown effect "${tool.effect}".`);
        continue;
      }
      if (tool.effect === "irreversible" && tool.approval !== "human") {
        add("error", "irreversible-needs-human", `Tool "${tool.name}" cannot be undone but does not require human approval.`);
      }
      if (tool.effect === "write" && !String(tool.undo || "").trim()) {
        add("error", "write-needs-undo", `Tool "${tool.name}" changes state but names no way to undo it.`);
      }
      if (tool.effect === "read" && tool.approval === "human") {
        add("warning", "read-approval-noise", `Tool "${tool.name}" only reads, so asking a human each time adds friction without safety.`);
      }
    }
    if (tools.length > 10) {
      add("warning", "narrow-toolset", "More than 10 tools. Models choose worse from long lists; consider splitting into two agents.");
    }
    if (Number.isInteger(spec.maxSteps) && spec.maxSteps > 20) {
      add("warning", "step-budget", "A step budget above 20 lets a confused agent run up cost before it stops.");
    }
    const business = spec.business || {};
    if (!String(business.name || "").trim() || !String(business.goal || "").trim()) {
      add("warning", "has-profile", "Business name or goal is empty, so the harness says nothing about what it is for.");
    }
    const errors = findings.filter((finding) => finding.severity === "error").length;
    return { ready: errors === 0, errors, warnings: findings.length - errors, findings };
  }

  /**
   * Build the exportable harness specification, if the lint passes.
   *
   * :return: {ok: true, filename, text, tools} or {ok: false, reason, findings}.
   */
  buildSpec() {
    const lint = this.lint();
    if (!lint.ready) {
      return { ok: false, reason: `The harness has ${lint.errors} error(s). Fix them before exporting.`, findings: lint.findings };
    }
    const spec = {
      format: "stackly-harness-spec/v0",
      generatedBy: "Stackly Harness Studio (idea-stage prototype)",
      business: this.business,
      limits: { maxSteps: this.maxSteps },
      tools: this.tools,
      guardrails: [
        "Irreversible tools run only after a human approves the exact call.",
        "Write tools name how to undo them.",
        "The step budget is enforced outside the model.",
      ],
      lint: { errors: 0, warnings: lint.warnings },
    };
    const slug = (this.business.name || "harness").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "harness";
    return { ok: true, filename: `${slug}.harness.json`, text: JSON.stringify(spec, null, 2) + "\n", tools: this.tools.length };
  }
}
