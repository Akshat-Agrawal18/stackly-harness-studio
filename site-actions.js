// Registers Harness Studio's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>. Each action wraps a
// StudioPage method, so the assistant and the page's own buttons share one set of rules.
import { App } from "./script.js";
import { StudioCore } from "./studio-core.js";
import { run } from "./run.js";
import { PROFILE } from "./kernel/firm.js";

const BUSINESS_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", maxLength: 80 },
    goal: { type: "string", maxLength: 300 },
    sector: { type: "string", maxLength: 40 },
  },
};

const TOOL_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["name", "purpose", "effect"],
  properties: {
    name: { type: "string", minLength: 3, maxLength: 40, description: "Tool name in lowercase letters, digits and underscores." },
    purpose: { type: "string", minLength: 5, maxLength: 200, description: "One sentence on what the tool does." },
    effect: { type: "string", enum: StudioCore.EFFECTS, description: "read, write or irreversible." },
    approval: { type: "string", enum: StudioCore.APPROVALS, description: "human or none. Leave out unless the visitor asked: irreversible tools default to human." },
    undo: { type: "string", maxLength: 200, description: "How to undo it. Required for write tools." },
  },
};

/**
 * Describes the site's operations as actions the agents can call.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.readStateAction());
    actions.register(SiteActions.lintAction());
    actions.register(SiteActions.setProfileAction());
    actions.register(SiteActions.addToolAction());
    actions.register(SiteActions.removeToolAction());
    actions.register(SiteActions.starterAction());
    actions.register(SiteActions.maxStepsAction());
    actions.register(SiteActions.exportAction());
    actions.register(SiteActions.runStateAction());
    actions.register(SiteActions.proposeAction());
  }

  /**
   * Describe the read action for the fictional firm's run.
   *
   * :return: The action definition.
   */
  static runStateAction() {
    return {
      name: "get_run_state",
      description: "Read the fictional firm's sandbox: its tools, rules, records, calls waiting for a person, and the record of what happened. Changes nothing.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: function readRun() {
        return run.state();
      },
    };
  }

  /**
   * Describe the action that asks the kernel to do something in the sandbox.
   *
   * :return: The action definition.
   */
  static proposeAction() {
    return {
      name: "propose_action",
      description: "Call it only when the visitor asks for something to be done at the fictional firm. The kernel decides: status done (it ran and can be rewound), held (nothing has happened; a person must press Approve on the page, you cannot) or refused (nothing happened, see reason). Report the status exactly. Never retry a refused call in another form.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["tool"],
        properties: {
          tool: { type: "string", enum: PROFILE.tools.map((t) => t.name) },
          client: { type: "string", maxLength: 10, description: "A or B." },
          note: { type: "string", maxLength: 200 },
          text: { type: "string", maxLength: 300 },
          destination: { type: "string", maxLength: 60 },
          limit: { type: "number", minimum: 0 },
          amount: { type: "number", minimum: 0 },
        },
      },
      execute: function proposeToKernel({ tool, ...args }) {
        return run.propose(tool, args);
      },
    };
  }

  /**
   * Describe the read action for the catalog, the draft and its check.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_studio_state",
      description: "Read the studio's catalog (effect classes, limits, starter sectors), the current draft harness with its version, its lint result and the last export. Changes nothing. Call it before you change or describe the draft, and again in each turn that needs it: the visitor can also edit the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: function readState() {
        return App.page.getState();
      },
    };
  }

  /**
   * Describe the read action that runs the fixed checker.
   *
   * :return: The action definition.
   */
  static lintAction() {
    return {
      name: "lint_harness",
      description: "Run the fixed, deterministic checker on the current draft, or on a harness you pass in. Returns ready, error and warning counts and each finding with its rule. Changes nothing. The checker is code, so its verdict is final: report it, never argue with it.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          harness: {
            type: "object",
            description: "Optional harness to check instead of the draft: {business, maxSteps, tools}.",
            properties: {
              business: BUSINESS_SCHEMA,
              maxSteps: { type: "integer", minimum: 1, maximum: 30 },
              tools: { type: "array", maxItems: 40, items: TOOL_SCHEMA },
            },
          },
        },
      },
      execute: function lint(args) {
        return App.page.lintHarness(args.harness);
      },
    };
  }

  /**
   * Describe the write action that sets the business profile.
   *
   * :return: The action definition.
   */
  static setProfileAction() {
    return {
      name: "set_profile",
      description: "Call it only when the visitor asks or describes their business. Set the business name, what the agent should do (goal) and the sector. Pass only what the visitor told you. Sector must be one of the catalog's starter sectors, or an empty string. Returns the draft with its new version, or ok false with a reason. The visitor can change it back.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          name: { type: "string", maxLength: 80 },
          goal: { type: "string", maxLength: 300 },
          sector: { type: "string", enum: ["", ...Object.keys(StudioCore.SECTORS)] },
        },
      },
      execute: function setProfile(args) {
        return App.page.setProfile(args);
      },
    };
  }

  /**
   * Describe the write action that adds one tool.
   *
   * :return: The action definition.
   */
  static addToolAction() {
    return {
      name: "add_tool",
      description: "Call it only when the visitor asks for a tool or describes one. Add one tool to the draft. Use the visitor's own words for the purpose. A write tool needs an undo note. An irreversible tool defaults to human approval: do not weaken it. Returns the draft with its new version, or ok false with a reason. The visitor can remove the tool.",
      effect: "write",
      inputSchema: TOOL_SCHEMA,
      execute: function addTool(args) {
        return App.page.addTool(args);
      },
    };
  }

  /**
   * Describe the write action that removes one tool.
   *
   * :return: The action definition.
   */
  static removeToolAction() {
    return {
      name: "remove_tool",
      description: "Remove one tool from the draft by its exact name from website_get_studio_state. Call it only when the visitor asks. Returns the draft or ok false; the visitor can add the tool again.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name"],
        properties: { name: { type: "string", minLength: 3, maxLength: 40 } },
      },
      execute: function removeTool(args) {
        return App.page.removeTool(args.name);
      },
    };
  }

  /**
   * Describe the write action that adds a sector's starter tools.
   *
   * :return: The action definition.
   */
  static starterAction() {
    return {
      name: "apply_starter",
      description: "Call it only when the visitor asks for starter tools or names a matching business. Add the starter tools of one sector that are not in the draft yet, and set the draft's sector. Existing tools are kept. Returns the names added and the draft, or ok false with a reason. The visitor can remove any of them.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["sector"],
        properties: { sector: { type: "string", enum: Object.keys(StudioCore.SECTORS) } },
      },
      execute: function applyStarter(args) {
        return App.page.applyStarter(args.sector);
      },
    };
  }

  /**
   * Describe the write action that sets the step budget.
   *
   * :return: The action definition.
   */
  static maxStepsAction() {
    return {
      name: "set_max_steps",
      description: "Call it only when the visitor asks. Set how many model-and-tool round trips the harness may take per request, from 1 to 30. Returns the draft or ok false. The visitor can change it back.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["maxSteps"],
        properties: { maxSteps: { type: "integer", minimum: 1, maximum: 30 } },
      },
      execute: function setMaxSteps(args) {
        return App.page.setMaxSteps(args.maxSteps);
      },
    };
  }

  /**
   * Describe the irreversible export, which the visitor must confirm.
   *
   * :return: The action definition.
   */
  static exportAction() {
    return {
      name: "export_harness",
      description: "Call it only when the visitor asks to download or export. Download the draft as a harness JSON file. In the turn you call it, first call website_get_studio_state and use its draft.version as expectedVersion; run website_lint_harness through the reviewer first. The checker refuses a draft with errors. The browser asks the visitor to confirm. The result says a download started, not that the file was saved.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["expectedVersion"],
        properties: {
          expectedVersion: { type: "integer", minimum: 0, description: "draft.version from website_get_studio_state in this turn." },
        },
      },
      execute: function exportHarness(args) {
        return App.page.exportHarness(args);
      },
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
