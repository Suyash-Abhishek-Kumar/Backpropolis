# The training engine

Plain TypeScript with no libraries. It can be read top to bottom in this order:

| File | What it does |
|---|---|
| `random.ts` | Seeded random numbers. The same key always gives the same numbers |
| `datasets.ts` | Makes or loads examples, splits them, and picks each step's batch |
| `network.ts` | The maths: forward, loss and backward for every block |
| `optimizer.ts` | SGD, momentum and Adam: turns gradients into new weights |
| `snapshots.ts` | Saved weights to rewind to, thinned out when memory runs low |
| `session.ts` | One training run: step, pause, rewind, change settings, measure |
| `trainer.ts` | Wraps a session for the sandbox: trains in short bursts and sums up what to draw |
| `worker.ts` | Runs the trainer in the background, so the page never freezes |
| `protocol.ts` | The messages the page and the worker send each other |

**How rewind works.** Nothing random is remembered between steps. The batch and the dropout pattern depend only on the seed and the step number, so replaying from a snapshot gives exactly the same weights. Keep it that way: never call `Math.random()` here.

**How it is checked.** `network.test.ts` compares 108 small networks with answers from PyTorch, and compares gradients with a numerical estimate. `src/export/pytorch.test.ts` also trains exported scripts next to this engine, when PyTorch is installed in `.venv`. If you add a block, add it to `scripts/make_fixtures.py` too.

Numbers are stored with 64-bit precision. That uses twice the memory of 32-bit, but makes the checks far stricter, and speed is about the same in plain JavaScript.
