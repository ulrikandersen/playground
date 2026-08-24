# Shared scratchpad — PoC

A canvas of untyped text boxes that you and an agent both write on. No schema, no
layout rules, no export. The point is to find out whether collaborating this way
feels good enough to keep building.

## Run it

```bash
npm install
export ANTHROPIC_API_KEY=sk-ant-...   # or put it in .env and source it
npm run dev                            # vite on :5173, api on :8787
```

The key stays on the server. The browser only ever talks to `/api/ask`.

## Using it

| | |
|---|---|
| double-click empty canvas | new box, focused — typing goes straight in |
| drag the grip | move a box (the strip at the top of it) |
| click the grip | select a box without landing in its text |
| shift-drag / shift-click | select several |
| Escape | deselect |
| Backspace | delete the selection (not while you're typing in a box) |
| select + **Ask** | prompt bar — sends the selection plus your question |
| **Sweep** | deletes every agent box. No confirmation. |

## What's in the build

`Box` is the whole model:

```ts
type Box = { id, text, author: 'human' | 'agent', x, y, parentId? }
```

No types, no edges, no ordering. Positions carry no meaning — they exist so the
canvas doesn't overlap itself.

The agent has one tool, `add_box(text, nearId)`. It cannot edit or delete a human
box because there is no tool for it: `/api/ask` returns nothing but new box text,
and the canvas only ever appends. `nearId` is checked against the ids that were
actually sent (server and client both), so an id the model invents anchors
nothing instead of moving something real.

Agent boxes are dashed, tinted and read-only, permanently. There is no "accept"
that turns one into yours — if you want it, retype it. That's what stops the pile
from quietly becoming authoritative.

State lives in memory and is dumped to `localStorage` on every change, so a
refresh doesn't lose the session. That's the whole persistence story.

## Deliberately absent

Types, edges, auto-layout, export, a spec view, linting, multiplayer, undo. None
of it can be evaluated until the basic loop feels right.

## What you're testing

Use it on a real feature for an hour, then answer:

- Did you ask the agent things, or did you forget it was there?
- Was agent output worth reading, or did you sweep it reflexively?
- Did the canvas beat just writing a list?
- Did you want structure, and where specifically?

If the answer to the third question is no, the honest move is to stop and use a
doc.

## Notes for whoever picks this up

- `server/index.ts` is one route. The model is `claude-opus-5` at `effort: 'low'`
  — a scratchpad reply has to land while the thought is still warm. The system
  prompt is the part worth tuning; it's doing all the work of keeping output
  short and question-shaped.
- The agent loop runs up to 3 turns and caps at 12 boxes per ask, so a chatty
  answer can't bury the canvas.
- Box text is an uncontrolled `<textarea>`: React re-rendering the canvas on
  every keystroke is slower than a fast typist, and a controlled value drops
  characters when it falls behind.
- `styles.css` forces `visibility: visible` on React Flow nodes. React Flow hides
  a node whenever it wants to re-measure it, and Chromium silently drops typed
  characters into a hidden element. Removing that rule costs you every third
  keystroke.
