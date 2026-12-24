# Stackly Harness Studio

Live: https://stackly-harness-studio.vercel.app

An open agentic website for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).
**Everyone should have their own operating system.** Stackly aims to build an AI-native operating
system that non-technical people can shape around their own work and preferences. That is the aim,
and none of it exists yet.

It starts with custom AI harnesses for companies: fitting an agent's tools and guardrails to one
organisation is the first step towards fitting a whole computer to one person. This studio is a small
first slice of that step: someone describes what they want an AI agent to do. Two agents draft the
**harness** (the tools the agent may use, each marked read, write or irreversible, plus a step
budget). A fixed, deterministic checker, not a model, decides whether the draft may be exported as
JSON. A second part runs a fictional firm's harness so you can watch it refuse and hold actions.

Status: idea-stage prototype by Stackly. No customers, no registered company, nothing deployed for a client.

## How it meets the open agentic web spec

| Spec requirement | Where |
| --- | --- |
| Public network definition (JSON) | `harness_studio.network.json` (built from `harness_studio.hocon`) |
| Manifest | `agent-manifest.json` |
| Runtime that runs in the browser | `runtime/` (unchanged copy of the reference runtime, Apache-2.0) |
| Interface for users | `index.html`, `script.js`, and the chat the runtime mounts |
| Pluggable inference, BYOK | AI model settings panel; the site holds no key |
| Local site actions with effect classes | `site-actions.js`: 6 reads/writes and 1 irreversible `export_harness` |
| User-owned writes | the browser asks before `export_harness`; the model cannot skip it |
| Callable by other agent sites | `bridge/` shares two stateless reads (`get_studio_state`, `lint_harness`) |
| Fail closed, accurate outcomes | stale versions refused; "download started" is never reported as "saved" |

## The kernel

In the "Run a harness" section, an agent cannot touch the (fictional) firm's records directly.
Each call goes through `kernel/kernel.js`:

- Tools not in the harness, wrong or extra arguments, and calls past the step budget are refused.
- The firm's rules are data in `kernel/firm.js`; each one blocks a call or holds it for a person.
- Irreversible calls are always held. Only a button on the page can approve; no agent tool can.
- Every call and refusal goes into a hash-chained record, so edits can be detected.
- Rewind restores reversible writes and lists what it could not undo.

`tests/kernel.test.mjs` includes the rule-breaking attempts that the page also runs. The kernel
runs in the browser against a sandbox: it shows the design, it does not protect a real server.

## The two agents

- `harness_architect` (front): talks to the visitor, edits the draft, exports on confirmation.
- `harness_reviewer`: read-only. It can read the draft and run the checker, and has no write tool.

The checker rules live in `studio-core.js`: a harness needs tools and at least one read tool;
every write tool names an undo; every irreversible tool requires human approval.

## Run it

Needs Node 22+. From this folder:

```shell
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs . --port 8080
node --test "tests/*.test.mjs"
```

Open http://127.0.0.1:8080/, expand AI model settings, and add a key (hosted Otari, OpenRouter or any CORS-enabled OpenAI-compatible provider).
Your messages and the page's draft go to the provider you pick. Delete the saved setup afterwards.

## Rebuild the network

```shell
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs harness_studio.hocon --manifest agent-manifest.json
```

## Limits

- Static hosting only; no server, no storage, nothing is sent to Stackly.
- It drafts a specification. It does not connect to a business's systems or deploy an agent. The run section uses the fictional firm's harness, not your draft.
- Starter tools are illustrations written by Stackly, not data about real businesses.
- The network file, including agent instructions, is public by design.

## Licence

Apache-2.0 (see `LICENSE`). `runtime/` is the Cognizant AI Lab reference runtime, also Apache-2.0
(`runtime/LICENSE.txt`). Built with the agentify-website skill from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web).
