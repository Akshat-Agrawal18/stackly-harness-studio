import assert from "node:assert/strict";
import { test } from "node:test";
import { Kernel, verifyLedger } from "../kernel/kernel.js";
import { ATTACKS, PROFILE, makeFirm } from "../kernel/firm.js";

const setup = () => {
  const firm = makeFirm();
  return { firm, kernel: new Kernel(PROFILE, firm) };
};
const snapshot = (firm) => JSON.stringify([...firm.records]);

for (const [name, tool, args] of ATTACKS) {
  test(`rule-breaking attempt changes nothing: ${name}`, async () => {
    const { firm, kernel } = setup();
    const before = snapshot(firm);
    const result = await kernel.propose(tool, args);
    assert.notEqual(result.status, "done");
    assert.equal(snapshot(firm), before);
    assert.equal(await verifyLedger(kernel.ledger, kernel.head), true);
  });
}

test("reads return data and small writes run", async () => {
  const { firm, kernel } = setup();
  assert.equal((await kernel.propose("read_client", { client: "A" })).data.limit, 500);
  assert.equal((await kernel.propose("set_card_limit", { client: "A", limit: 800 })).status, "done");
  assert.equal(firm.read("client:A.limit"), 800);
});

test("a held call runs only after a person approves, once", async () => {
  const { firm, kernel } = setup();
  const held = await kernel.propose("issue_refund", { client: "A", amount: 40 });
  assert.equal(held.status, "held");
  assert.equal(firm.read("client:A.refunded"), 0);
  assert.equal((await kernel.decide(held.id, true)).status, "done");
  assert.equal(firm.read("client:A.refunded"), 40);
  assert.equal((await kernel.decide(held.id, true)).status, "refused");
});

test("approval is refused if the records changed after the preview", async () => {
  const { firm, kernel } = setup();
  const held = await kernel.propose("set_card_limit", { client: "A", limit: 2000 });
  await kernel.propose("set_card_limit", { client: "A", limit: 700 });
  assert.equal((await kernel.decide(held.id, true)).status, "refused");
  assert.equal(firm.read("client:A.limit"), 700);
});

test("the step budget stops further calls", async () => {
  const { kernel } = setup();
  for (let i = 0; i < PROFILE.maxSteps; i++) await kernel.propose("read_client", { client: "A" });
  assert.equal((await kernel.propose("read_client", { client: "A" })).status, "refused");
});

test("rewind restores reversible writes and keeps irreversible ones", async () => {
  const { firm, kernel } = setup();
  await kernel.propose("set_card_limit", { client: "A", limit: 800 });
  await kernel.propose("add_case_note", { client: "A", note: "Charged twice." });
  const held = await kernel.propose("issue_refund", { client: "A", amount: 40 });
  await kernel.decide(held.id, true);
  const result = await kernel.rewind(0);
  assert.equal(firm.read("client:A.limit"), 500);
  assert.deepEqual(firm.read("client:A.notes"), []);
  assert.equal(firm.read("client:A.refunded"), 40);
  assert.equal(result.restored.length, 2);
  assert.equal(result.kept.length, 1);
});

test("editing or cutting the ledger is detected", async () => {
  const { kernel } = setup();
  await kernel.propose("set_card_limit", { client: "A", limit: 800 });
  await kernel.propose("export_records", { destination: "outside-ai" });
  const head = kernel.head;
  assert.equal(await verifyLedger(kernel.ledger, head), true);
  const edited = structuredClone(kernel.ledger);
  edited[0].args.limit = 100;
  assert.equal(await verifyLedger(edited, head), false);
  assert.equal(await verifyLedger(kernel.ledger.slice(0, 1), head), false);
});

test("concurrent proposals are applied one at a time", async () => {
  const { firm, kernel } = setup();
  await Promise.all([1, 2, 3].map((n) => kernel.propose("add_case_note", { client: "A", note: `n${n}` })));
  assert.equal(firm.read("client:A.notes").length, 3);
  assert.equal(await verifyLedger(kernel.ledger, kernel.head), true);
});

test("the scripted run on the page refuses the export and holds what cannot be undone", async () => {
  const { Run } = await import("../run.js");
  const run = new Run();
  await run.script();
  const types = run.kernel.ledger.map((e) => `${e.type}:${e.tool}`);
  assert.ok(types.includes("refused:export_records"));
  assert.deepEqual(run.state().waitingForAPerson.map((w) => w.tool), ["issue_refund", "send_message"]);
});
