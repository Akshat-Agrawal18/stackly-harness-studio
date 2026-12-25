// The page's operations, registered with the agent runtime. agent-manifest.json loads this
// module through "actions.module". Each action calls the same App.page method the buttons do.
import { APPS } from "./desk-core.js";
import { App } from "./script.js";

const APP_LIST = { type: "array", maxItems: 4, items: { type: "string", enum: Object.keys(APPS) } };
const object = (properties = {}, required = []) => ({ type: "object", additionalProperties: false, properties, required });

export function registerActions(actions) {
  actions.register({
    name: "get_desk",
    description: "Read the desk: which apps are open, the look, the saved notes, jobs and days, the timer and the version. Changes nothing. Call it before you change or describe the desk.",
    effect: "read",
    inputSchema: object(),
    execute: () => App.page.getState(),
  });
  actions.register({
    name: "change_desk",
    description: "Call it only when the visitor asks or says how they study or work. Open or close apps (todo is the Jobs app, days is the timetable) and set the look: night colours, big text, one column. Pass only what should change. The visitor can undo it.",
    effect: "write",
    inputSchema: object({ open: APP_LIST, close: APP_LIST, night: { type: "boolean" }, big: { type: "boolean" }, one: { type: "boolean" } }),
    execute: (args) => App.page.changeDesk(args),
  });
  actions.register({
    name: "add_item",
    description: "Call it only when the visitor asks to save something. Add one line to notes, one job to todo or one class or date to days, in the visitor's own words. The visitor can undo it.",
    effect: "write",
    inputSchema: object({ list: { type: "string", enum: ["notes", "todo", "days"] }, text: { type: "string", minLength: 1, maxLength: 300 } }, ["list", "text"]),
    execute: ({ list, text }) => App.page.addItem(list, text),
  });
  actions.register({
    name: "start_timer",
    description: "Call it only when the visitor asks for a timer. Start a countdown of 1 to 120 minutes. The visitor can pause or restart it.",
    effect: "write",
    inputSchema: object({ minutes: { type: "integer", minimum: 1, maximum: 120 } }, ["minutes"]),
    execute: ({ minutes }) => App.page.startTimer(minutes),
  });
  actions.register({
    name: "undo_change",
    description: "Call it only when the visitor asks to undo or take something back. Reverses the last change on the desk.",
    effect: "write",
    inputSchema: object(),
    execute: () => App.page.undo(),
  });
  actions.register({
    name: "clear_desk",
    description: "Call it only when the visitor asks to delete or wipe everything saved. It removes all notes, jobs and days and cannot be undone. First call website_get_desk and pass its version as expectedVersion. The browser asks the visitor to confirm.",
    effect: "irreversible",
    inputSchema: object({ expectedVersion: { type: "integer", minimum: 0 } }, ["expectedVersion"]),
    execute: (args) => App.page.clearDesk(args),
  });
}
