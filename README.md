# Stackly: a desk that changes to fit how you study

A study desk in your browser that changes to fit how you study. **[See what it does and get it](https://akshat-apps.vercel.app/stackly-desk)**

Live: https://stackly-desk.vercel.app

My entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/).

**Everyone should have their own operating system.** I'm building a customised AI-native operating
system for people who can't code, students first. You say how you work in plain words and the
computer is shaped around you, instead of you choosing between macOS and Windows.

That is the aim. This site is one web page that shows the first tiny piece of the idea. It is not an
operating system, no student has tried it, and Stackly is just me: idea stage, not registered, no users.

## What works

- Tap a picture to open notes, jobs, a timer or your days.
- Type a few words ("I have an exam and I study at night") and the desk changes. No AI and no key
  needed, but it only knows simple words.
- Undo takes back the last change.
- What you write is saved in your browser.
- With your own model key, the AI helper can change the desk, save things and start a timer. It has
  to ask you before it deletes anything.

## What doesn't yet

- It can't touch your computer.
- I haven't tested the AI helper with a real model. I tested the wiring with a stand-in.
- Talking to it only works in some browsers, and some send your voice to their own service.

## How it meets the open agentic web spec

| Spec requirement | Where |
| --- | --- |
| Public network definition (JSON) | `stackly_desk.network.json` (built from `stackly_desk.hocon`) |
| Manifest | `agent-manifest.json` |
| Runtime that runs in the browser | `runtime/` (unchanged copy of the reference runtime, Apache-2.0) |
| Interface for users | `index.html`, `script.js`, and the chat the runtime mounts |
| Bring your own key | AI model settings on the page; the site holds no key |
| Site actions with effect classes | `site-actions.js`: read, 4 reversible writes, 1 irreversible `clear_desk` |
| Person in control | the page asks before `clear_desk`; the model can't skip it |
| Callable by other agent sites | `bridge/` shares one stateless read, `suggest_desk`: words in, a desk setup out |

Another agent site can ask which desk would suit a student. It gets a suggestion back and never sees
anyone's desk.

## Install it

Open the live page and press **Install it as an app** (Chrome, Edge, Android), or on an iPhone use **Share → Add to Home Screen**. It then opens without the internet.

If you press **Count me** at the bottom of the page, it sends a random number once a day so I can count visitors, nothing you type. It is off until you do, and it respects Do Not Track.

## Run it

Needs Node 22+. From this folder:

```shell
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs . --port 8080
node --test "tests/*.test.mjs"
```

Open http://127.0.0.1:8080/. The desk works straight away. For the AI helper, open AI model settings
and add a key. What you say and what is on the desk, including notes, go to the provider you pick.

## Rebuild the network

```shell
node <agentic-web>/skills/agentify-website/scripts/build_network.mjs stackly_desk.hocon --manifest agent-manifest.json
```

The network file, including the agent's instructions, is public by design.

## Credits and licence

Apache-2.0 (see `LICENSE`). The desk screens and word rules come from an earlier prototype of mine.
`runtime/` is the Cognizant AI Lab reference runtime, also Apache-2.0 (`runtime/LICENSE.txt`). Built
with the agentify-website skill from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web). I built it with
Claude's help.
