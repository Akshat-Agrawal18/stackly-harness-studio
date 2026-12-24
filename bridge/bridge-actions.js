// The reads this site shares with other agent sites, through its action bridge.
// When another site's assistant calls this site's network, this module runs in a hidden
// frame on this origin, which has no page. It therefore shares only pure reads that need
// no visitor state: the catalog and the fixed checker. Nothing here can see anyone's
// draft, and no write is shared.
import { StudioCore } from "../studio-core.js";

/**
 * Shares the studio's catalog and checker with every caller. Both are public and
 * stateless: the checker judges only the harness the caller passes in.
 */
class BridgeActions {
  /**
   * Every site on the web. Safe here because both reads return only public rules or a
   * verdict on data the caller supplied.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.readStateAction());
    actions.register(BridgeActions.lintAction());
  }

  /**
   * Describe the shared read of the catalog. A fresh store has an empty draft.
   *
   * :return: The action definition.
   */
  static readStateAction() {
    return {
      name: "get_studio_state",
      description: "Read the studio's catalog (effect classes, limits, starter sectors). The draft in this view is always empty: a caller's visitor has no draft here. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: function readState() {
        const fresh = new StudioCore();
        return { catalog: StudioCore.catalog(), draft: fresh.snapshot(), lint: fresh.lint(), lastExport: null };
      },
    };
  }

  /**
   * Describe the shared checker. It judges only the harness passed in.
   *
   * :return: The action definition.
   */
  static lintAction() {
    return {
      name: "lint_harness",
      description: "Run the studio's fixed, deterministic checker on a harness you pass in: {business, maxSteps, tools: [{name, purpose, effect, approval, undo}]}. Returns ready, error and warning counts and each finding with its rule. Changes nothing and stores nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          harness: {
            type: "object",
            properties: {
              business: {
                type: "object",
                properties: { name: { type: "string", maxLength: 80 }, goal: { type: "string", maxLength: 300 }, sector: { type: "string", maxLength: 40 } },
              },
              maxSteps: { type: "integer", minimum: 1, maximum: 30 },
              tools: {
                type: "array",
                maxItems: 40,
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string", maxLength: 40 },
                    purpose: { type: "string", maxLength: 200 },
                    effect: { type: "string", enum: StudioCore.EFFECTS },
                    approval: { type: "string", enum: StudioCore.APPROVALS },
                    undo: { type: "string", maxLength: 200 },
                  },
                },
              },
            },
          },
        },
      },
      execute: function lint(args) {
        return new StudioCore().lint(args.harness || { tools: [] });
      },
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
