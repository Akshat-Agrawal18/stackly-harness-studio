// What this site shares with other agent sites, through its action bridge. The bridge has
// no page and sees nobody's desk, so it shares one stateless read: words in, a setup out.
import { shape } from "../desk-core.js";

export function registerActions(actions) {
  actions.register({
    name: "suggest_desk",
    description: "Turn a few plain words about how someone studies into a desk setup: which of Notes, Jobs, Timer and Days to open, and night colours, big text or one column. Keyword rules, not a model. Reads and stores nothing about anyone.",
    effect: "read",
    availability: "bridge",
    callerOrigins: ["*"],
    inputSchema: { type: "object", additionalProperties: false, required: ["words"], properties: { words: { type: "string", maxLength: 300 } } },
    execute: ({ words }) => ({ setup: shape(words) }),
  });
}
