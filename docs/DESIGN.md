# Backpropolis: design document

Status: draft for review. Milestones 0 (prototype), 1 (training engine) and 2 (editor) are built in `web/`, and milestone 3 (live view) is partly built; everything else is still to come. "Backpropolis" is a working title; the project folder is `NeuralNets`.

**Contents**

1. [The idea](#1-the-idea)
2. [Who it is for](#2-who-it-is-for)
3. [What a session feels like](#3-what-a-session-feels-like)
4. [The screens](#4-the-screens)
5. [Blocks and wires](#5-blocks-and-wires)
6. [Training you can step through](#6-training-you-can-step-through)
7. [The questbook](#7-the-questbook)
8. [Web version and app version](#8-web-version-and-app-version)
9. [How it is built](#9-how-it-is-built)
10. [Testing](#10-testing)
11. [Roadmap](#11-roadmap)
12. [Risks](#12-risks)
13. [Decisions](#13-decisions)

## 1. The idea

Build a neural network by connecting blocks, then watch it learn from the inside.

Many visual tools use blocks to replace typing. This one uses them to make training **visible**. You can pause halfway through a training step, follow one number through the network, see the gradient come back, and rewind to try something else. Unreal's Blueprints are the inspiration: the graph is both the program and its debugger.

**The main hook:** "This network won't learn. Find out why."

**Goals**

- Make the forward pass, loss, backpropagation and weight updates things you can see and step through.
- Teach through a questbook of tutorials, concepts and broken networks that need a diagnosis.
- Show the equivalent PyTorch code, so users can move on to real code.
- Run in a browser with nothing to install.

**Not goals**

- Training large models.
- Replacing PyTorch for professional work.
- Accounts, cloud storage or anything that needs a paid server.
- Turning existing Python code back into a graph.

## 2. Who it is for

| User | What they have | What they want | What serves them |
|---|---|---|---|
| **The student** | Some maths, maybe some Python | A strong base | The questbook, hints, step mode |
| **The tinkerer** | Knows the theory | To test their intuition | Sandbox, templates, probes, rewind |

The student sets the default experience. Anything extra the tinkerer needs stays one click away.

## 3. What a session feels like

A student opens the questbook, sees that "The straight line" has just unlocked, and clicks it.

```mermaid
flowchart LR
    A[Open quest] --> B[See a network<br/>that fails]
    B --> C[Press play<br/>and watch]
    C --> D[Inspect wires<br/>and gradients]
    D --> E{Found the<br/>cause?}
    E -- not yet --> H[Step, rewind<br/>or take a hint]
    H --> D
    E -- yes --> F[Change the graph]
    F --> G{Passes on<br/>test data?}
    G -- no --> C
    G -- yes --> I[Read the explanation<br/>and see the code]
    I --> J[Next quests<br/>unlock]
```

The network has two dense layers and still draws only a straight line between two rings of dots. The student sees that there is no activation between the layers, adds one, and watches the boundary bend into a closed loop.

## 4. The screens

Every screen is a page with its own address and one job, so none of them has to show everything at once.

| Page | Job |
|---|---|
| `/` | Show a network learning, and lead to the next quest |
| `/questbook` | The quest map, described in [section 7](#7-the-questbook) |
| `/questbook/<quest>` | Play one quest |
| `/progress` | What has been learned, and moving progress to another browser |
| `/sandbox` | Pick a network |
| `/sandbox/build`, `/train`, `/code` | Three views of the same network. Training carries on between them |
| `/watch` | Step through a small network, phase by phase |
| `/about` | How it works |

The site menu is on every page except the workspaces (quests and the three sandbox views), which have a slim bar of their own.

### The editor

The drawing shows every part together. A quest shows its charts only once training has started. In the sandbox, **Build** has the blocks and settings, **Train** has the playback controls and results, and **Code** has the script.

```text
+--------------------------------------------------------------------------+
| [< Questbook]  The straight line                  [Start over]  [Undo]  |
+-----------+------------------------------------------+-------------------+
| BLOCKS    |                                          | INSPECTOR         |
|           |                                          |                   |
| Dataset   |  [Dataset]--[Dense 8]--[ReLU]--[Dense 1] | Dense 8           |
| Dense     |      |                             |     | units   [ 8 ]     |
| Activation|      +---- target --->[ Loss ]<----+     | init    [He  v]   |
| Dropout   |                          |               |                   |
| Softmax   |                     [Optimizer]          | weights  (chart)  |
| Loss      |                                          | gradient (chart)  |
| Optimizer |                                          | 24 parameters     |
| Probe     |                                          |                   |
+-----------+------------------------------------------+-------------------+
| [<< Rewind] [< Step] [Play/Pause] [Step >]   step 140    speed [--o---]  |
+--------------------------------------+-----------------------------------+
| LOSS CURVE  train ---  validation -- | DECISION BOUNDARY                 |
+--------------------------------------+-----------------------------------+
```

- **Left:** blocks to drag in. Quests may limit which are available.
- **Centre:** the graph. Wires show shapes and come alive during training.
- **Right:** settings and live values for the selected block.
- **Bottom:** playback controls and results.
- **Code:** the same network as PyTorch. Selecting a block highlights its lines.

The editor needs a laptop-sized screen. On a phone, the editor says so, and the other pages still work.

### Visual style

Dark, like a game engine's node editor. The interface stays quiet so that the live network is the brightest thing on screen.

| Element | Look |
|---|---|
| Canvas | Near-black blue `#10141D` with a faint grid |
| Panels and blocks | `#191F2B`, thin `#2F394A` borders |
| Text | Overpass, a typeface based on road signs, to suit the "city" in the name. Off-white `#ECEFF5`; secondary `#A4AFC0` |
| Chapters | One colour each, like lines on a transit map |
| Block header | A colour strip per family: data, layers, activations, training, viewing |
| Values on wires | Blue for negative, orange for positive, brighter for larger |
| Forward and backward | Pulses travel right for values, left for gradients |
| Errors | Red, always with an icon and text |

Colour never carries meaning alone, so the tool still works for colour-blind users. Animations can be turned off.

## 5. Blocks and wires

The full list is in [BLOCK_CATALOG.md](BLOCK_CATALOG.md). Version 1 has eight: Dataset, Dense, Activation, Dropout, Softmax, Loss, Optimizer, Probe.

### A complete network

This one separates two interleaved "moons" of 2D points. `B` is the batch size.

```mermaid
flowchart LR
    D[Dataset<br/>moons] -- "x: B×2" --> L1[Dense 8<br/>24 parameters]
    L1 -- "B×8" --> R[ReLU]
    R -- "B×8" --> L2[Dense 1<br/>9 parameters]
    L2 -- "prediction: B×1" --> LO[Loss<br/>binary cross-entropy]
    D -- "target: B×1" --> LO
    LO -. "loss: one number" .-> O[Optimizer<br/>Adam]
    L2 --> P[Probe<br/>decision boundary]
```

The optimizer trains every weight that feeds into the loss. It needs no wire to each layer.

### What a block is

```mermaid
flowchart TB
    subgraph Block
        direction TB
        I[Input pins] --> F[Forward rule<br/>input to output]
        F --> OUT[Output pins]
        S[Settings<br/>units, rate, type] --> F
        W[Learned weights] --> F
        B[Backward rule<br/>gradients] --> W
        SH[Shape rule<br/>is this wiring valid?] --> I
        CG[Code rule<br/>matching PyTorch]
    end
```

Adding a block to the project means supplying these parts plus a short explanation for students. Blocks without weights, such as ReLU, skip that part.

### Opening a block up

A Dense block can be viewed at three depths. This is how the tool avoids being a black box.

```mermaid
flowchart LR
    subgraph L1["Level 1: block"]
        A[Dense 8]
    end
    subgraph L2["Level 2: operations"]
        M[x × W] --> N[+ b]
    end
    subgraph L3["Level 3: one neuron"]
        X1["x1 · w1"] --> SUM[sum + b]
        X2["x2 · w2"] --> SUM
    end
    L1 --> L2 --> L3
```

### Rules the editor enforces

| Situation | Response |
|---|---|
| Shapes don't match | Wire turns red, with an explanation in plain words |
| Wire would create a loop | Refused |
| Required input missing | Block is outlined; Play is disabled |
| Optimizer has no loss | Play is disabled, with the reason |
| Softmax wired into cross-entropy | Allowed, with a warning |
| Very large layer in the browser | Allowed, with a speed warning |

Dense layers only ask for the number of units. Input size comes from the wire, so many shape errors can't happen at all.

Mistakes that run but learn badly are **allowed** on purpose. Seeing them fail is the lesson.

## 6. Training you can step through

### One training step

```mermaid
sequenceDiagram
    participant U as User
    participant E as Engine
    participant G as Graph view
    U->>E: Step
    E->>G: 1. Batch: these samples go in
    E->>G: 2. Forward: values move left to right
    E->>G: 3. Loss: how wrong was it?
    E->>G: 4. Backward: gradients move right to left
    E->>G: 5. Update: each weight moves a little
    G-->>U: Any phase can be paused and inspected
```

Three speeds:

- **Phase by phase:** stop after each of the five phases.
- **Step by step:** one batch at a time.
- **Play:** continuous. The display samples values several times a second instead of drawing every step.

### Playback states

```mermaid
stateDiagram-v2
    [*] --> Editing
    Editing --> Ready: graph is valid
    Ready --> Editing: graph becomes invalid
    Ready --> Running: play
    Ready --> Paused: step
    Running --> Paused: pause
    Paused --> Running: play
    Paused --> Paused: step or rewind
    Running --> Diverged: loss is not a finite number
    Diverged --> Paused: rewind
    Paused --> Editing: reset or edit the graph
```

Settings that keep the same weights, such as learning rate, can change mid-training. Adding or resizing a block resets the weights, and the editor says so.

### Rewind

Saving every step would use too much memory, so the engine saves occasional snapshots and replays from the nearest earlier one.

```mermaid
flowchart LR
    S0[(Snapshot<br/>step 100)] --> S1[(Snapshot<br/>step 110)] --> S2[(Snapshot<br/>step 120)]
    Q[User rewinds to 117] --> S1
    S1 -- replay 7 steps --> T[Step 117]
```

This works only if replay gives exactly the same result. So each step's batch and dropout pattern depend only on the seed and the step number, and a snapshot only needs the weights and optimizer state. Setting changes are logged and replayed too. Changing a setting after rewinding drops the steps that came after it.

Estimated memory for a 784-64-10 MNIST network: 50,890 parameters at 8 bytes each, tripled by Adam's own state, is about 1.2 MB per snapshot. Snapshots share a 64 MB budget, about 52 of them at that size. When it is full, older ones are thinned out first, so going back a little stays quick and going back far replays more.

## 7. The questbook

The learning path works like the questbook in a Minecraft modpack. Quests sit on a map, lines show what depends on what, and finishing one unlocks the next. Everything is visible from the start, so students can see where they are heading.

### Chapters

```mermaid
flowchart LR
    C0["0. Boot up<br/>using the tool"] --> C1["1. One neuron<br/>weights, loss, learning"]
    C1 --> C2["2. Going deep<br/>layers, backpropagation"]
    C2 --> C3["3. Real learning<br/>overfitting, digits"]
    C3 --> C4["4. Vision<br/>V2"]
    C3 --> C5["5. Sequences<br/>V3"]
    C3 --> C6["6. Agents<br/>V3"]
    classDef later stroke-dasharray: 5 5
    class C4,C5,C6 later
```

Chapters 0 to 3 ship in V1. Later chapters appear on the map as "coming later".

### The V1 quest map

An arrow means "must be finished first". A quest with several arrows coming in needs all of them. Dashed quests are optional side quests.

```mermaid
flowchart TB
    subgraph CH0["Chapter 0: Boot up"]
        Q1([First wire]) --> Q2([Press play]) --> Q3([Step and rewind])
    end
    subgraph CH1["Chapter 1: One neuron"]
        Q4[Weighted sum] --> Q5[How wrong?] --> Q6[Downhill]
        Q6 --> Q7{{"FINAL: Too much energy"}}
        Q6 -.-> S1[Rolling downhill]
    end
    subgraph CH2["Chapter 2: Going deep"]
        Q8{{The straight line}} --> Q9[Follow the blame]
        Q9 --> Q10{{The silent layers}}
        Q10 --> Q11[["BOSS: The spiral"]]
        Q9 -.-> S2{{Copycats}}
        Q9 -.-> S3{{Dead neurons}}
    end
    subgraph CH3["Chapter 3: Real learning"]
        Q12[Hold some back] --> Q13{{The memorizer}}
        Q14[Many answers]
        Q13 --> Q15[["BOSS: Read the digits"]]
        Q14 --> Q15
        Q14 -.-> S4{{Squashed twice}}
    end
    Q3 --> Q4
    Q7 --> Q8
    Q11 --> Q12
    Q11 --> Q14
    classDef side stroke-dasharray: 5 5
    class S1,S2,S3,S4 side
```

### Main line and side quests

- **Main quests** are the ideas the next chapter relies on. They are never skipped, even for experienced users, who can simply finish them quickly.
- **Side quests** branch off the main line for extra depth or difficulty. They never block anything: no main quest may require one.
- **Every main quest in a chapter is mandatory.** A chapter is several main quests in a row, and all of them must be done to reach its final quest.
- **Each chapter ends in a final quest**, which is always on the main line. Finishing it opens the next chapter.

Side quests can also be added after release without changing anyone's progress.

### Quest types

| Type | On the map | What the student does |
|---|---|---|
| **Tutorial** | Rounded | Learns a control by using it |
| **Concept** | Square | Short explanation, then a hands-on task that shows the idea |
| **Challenge** | Hexagon | Diagnoses and fixes a broken network |
| **Boss** | Double border | Builds a network from nothing but the data, using the whole chapter |

### The quests

**Main line**

| # | Quest | Type | Task or problem | Needs |
|---|---|---|---|---|
| 1 | First wire | Tutorial | Connect a Dataset to a Probe and see the dots | none |
| 2 | Press play | Tutorial | Train a ready-made network and watch the loss fall | 1 |
| 3 | Step and rewind (final) | Tutorial | Stop in each phase, then go back. Played on the step-through page, because the editor only stops between steps | 2 |
| 4 | Weighted sum | Concept | Set weights by hand to separate two groups | 3 |
| 5 | How wrong? | Concept | Change a weight and watch the loss respond | 4 |
| 6 | Downhill | Concept | Use the gradient to choose which way to move | 5 |
| 7 | Too much energy (final) | Challenge | Learning rate is far too high; loss jumps or blows up | 6 |
| 8 | The straight line | Challenge | No activation between layers; the boundary can't bend | 7 |
| 9 | Follow the blame | Concept | Trace one gradient backwards through the network | 8 |
| 10 | The silent layers | Challenge | Many sigmoid layers; early gradients almost vanish | 9 |
| 11 | The spiral (final) | Boss | Separate two spirals, starting with only the data | 10 |
| 12 | Hold some back | Concept | Compare training and validation results | 11 |
| 13 | The memorizer | Challenge | Large network, few noisy samples; validation loss rises | 12 |
| 14 | Many answers | Concept | Use softmax to choose between several classes | 11 |
| 15 | Read the digits (final) | Boss | Build an MNIST classifier that passes on test data | 13, 14 |

**Side quests**

| # | Quest | Type | Task or problem | Needs |
|---|---|---|---|---|
| S1 | Rolling downhill | Concept | Add momentum and compare the path it takes | 6 |
| S2 | Copycats | Challenge | All weights start at zero; the hidden neurons stay copies of each other | 9 |
| S3 | Dead neurons | Challenge | ReLU units stuck at zero for every input | 9 |
| S4 | Squashed twice | Challenge | Softmax wired into cross-entropy; every answer is right but the loss stays high | 14 |

### Locking

```mermaid
stateDiagram-v2
    [*] --> Locked
    Locked --> Available: all required quests done
    Available --> InProgress: opened
    InProgress --> Complete: pass rule met
    Complete --> Complete: replay any time
```

- **Locked** quests are dimmed but readable: title, one-line summary, and which quests are still needed. They can't be opened.
- **Available** quests glow. **Complete** ones get a tick and can be replayed.
- Hovering over a quest lights up the whole path leading to it.
- **The sandbox is never locked**, so people who know the theory can play straight away.

**Possible later: experience level.** A setting could turn more quests into side quests for people who know the theory. Only then could a chapter shrink, at the extreme, to just its final quest, which stays mandatory at every level. This probably won't be needed, so it isn't planned; each quest's `optional` flag leaves room for it.

### Rewards

Finishing a quest gives something useful: its network as a sandbox template, and its explanation saved to a personal **codex** of ideas learned. There are no points, streaks or random loot.

### How quests work

- **Passing depends on results**, such as 95% on held-out data, and never on one exact graph. Any fix that works counts. Tutorials check for an action instead.
- **Limits** stop shortcuts. A quest can lock blocks, cap parameters or cap steps.
- **Hints** come in three stages: where to look, what it means, what to try.
- **Explanations** appear after passing, and link what the student saw to the theory.
- **Progress** is saved in the browser and can be exported to a file, since there are no accounts. The app can import it.

Quests are data files, so most new ones need no new code. `requires` creates the lines on the map:

```json
{
  "id": "straight-line",
  "chapter": "going-deep",
  "type": "challenge",
  "title": "The straight line",
  "summary": "This network can only draw straight boundaries. Why?",
  "requires": ["too-much-energy"],
  "optional": false,
  "mapPosition": { "x": 0, "y": 0 },
  "graph": "straight-line.graph.json",
  "allowedBlocks": ["dense", "activation", "probe"],
  "limits": { "maxSteps": 2000, "maxParameters": 200 },
  "pass": { "metric": "testAccuracy", "atLeast": 0.95 },
  "hints": [
    "Look at the shape of the boundary.",
    "What do you get when you stack two straight-line functions?",
    "Put something between the Dense layers."
  ]
}
```

**Sandbox.** The same editor with no limits. Version 1 has a small sandbox with all eight blocks. The large one belongs to the app.

## 8. Web version and app version

**The web version also runs on the student's own computer.** A website can train a network inside the browser using the visitor's CPU, and later their GPU through WebGPU. Nothing is trained on our side, so the site is only static files and can be hosted free. Nothing is sold, so GitHub Pages is a good fit.

The app exists because PyTorch is faster for larger networks, can use more memory, and can read local folders.

| | Web | App |
|---|---|---|
| Install | None | Python package at first |
| Runs on | CPU; WebGPU later | CPU, NVIDIA GPU (CUDA), Apple GPU (MPS) |
| Engine | Our small TypeScript engine | PyTorch |
| Questbook | Full | Same, with imported progress |
| Sandbox | Small networks | Large networks |
| Data | Built-in datasets | Also the user's own train, validation and test folders |
| Saving | Browser storage, file download | Files on disk |

```mermaid
flowchart TB
    subgraph UI["Shared interface: one codebase"]
        ED[Graph editor] --- CH[Questbook] --- VZ[Visualizations]
    end
    UI --> API{{Engine interface}}
    API --> WEB
    API --> APP
    subgraph WEB["Web version"]
        WK[Background worker] --> TS[TypeScript engine]
    end
    subgraph APP["App version"]
        LS[Local Python server] --> PT[PyTorch] --> HW[CPU / CUDA / MPS]
        LS --> FD[(Local folders)]
    end
```

**How the app ships.** At first it is a Python package: install it, run one command, and the same interface opens in the browser, connected to a local PyTorch engine. Jupyter works the same way. A double-click desktop installer can wrap it later. Bundling PyTorch into installers for three operating systems is a lot of work, so it should wait until people want it.

**App safety.** The local server can read files and start training, so:

- It accepts connections only from the same computer, and requires a secret token created at launch.
- It reads only folders the user has chosen.
- Graph files are data and never contain code to run. If a custom Python block is added one day, opening someone else's graph must ask first.

## 9. How it is built

### Tools

| Part | Choice | Why |
|---|---|---|
| Language | TypeScript | Catches mistakes early, which matters when AI writes most of the code |
| Interface | React + Vite | Common and well documented |
| Node editor | React Flow | Dragging, wires, zoom and selection already done. The quest map is plain HTML and SVG, since it never moves |
| State | Zustand | Small and simple |
| Charts | Canvas, drawn directly | Fast enough for live updates |
| Web engine | Our own, in TypeScript | See below |
| App engine | Python, FastAPI, PyTorch | Python is the language the project owner knows best |
| Tests | Vitest, Playwright, pytest | Standard for each part |
| Hosting | GitHub Pages | Free for a public repository, and publishes by itself after each change to `main` |

**Why write our own web engine?** Libraries such as TensorFlow.js and jax-js are built mainly for speed, and their optimizations make it harder to stop and look inside. Our product *is* the inside. With eight blocks, the engine is a small amount of readable code, can pause anywhere, and can give identical replays. It is also a good thing for a student to read. Its limit is speed, so CNNs in V2 may need a WebGPU library behind the same engine interface.

### Development environment

Everything installs inside the project folder, in a Python virtual environment at `.venv`. Node.js, which the web part needs, goes in there too through the `nodeenv` package. Nothing is installed system-wide, and deleting the folder removes it all.

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install nodeenv
nodeenv --python-virtualenv --node=lts
```

`.venv` and `node_modules` stay out of git. Only developers need this; people using the website install nothing.

### Parts and how they connect

```mermaid
flowchart LR
    ED[Editor] -- edits --> GM[(Graph model)]
    GM --> VA[Validator<br/>shapes and rules]
    VA -- problems --> ED
    GM --> CG[Code exporter]
    CG --> PY[PyTorch script]
    VA -- valid graph --> EN[Engine]
    EN -- live values --> VZ[Visualizations]
    EN -- results --> CK[Quest checker]
    CK -- unlocks --> QB[Questbook]
    GM <--> FI[(Graph file<br/>JSON)]
```

Everything depends on the graph model, and the graph model depends on nothing. It knows nothing about React or PyTorch, so each part can be built and tested alone.

### The data

```mermaid
classDiagram
    class Graph {
        version
        seed
        blocks
        wires
    }
    class Block {
        id
        type
        settings
        position
    }
    class Wire {
        fromPin
        toPin
    }
    class BlockDefinition {
        type
        pins
        defaultSettings
        helpText
        shapeRule()
        codeRule()
    }
    class Chapter {
        title
        quests
    }
    class Quest {
        type
        requires
        optional
        allowedBlocks
        limits
        passRule
        hints
    }
    class Progress {
        completedQuests
        codex
    }
    Graph "1" *-- "many" Block
    Graph "1" *-- "many" Wire
    Block --> BlockDefinition : has type
    Chapter "1" *-- "many" Quest
    Quest --> Quest : requires
    Quest --> Graph : starts from
    Progress --> Quest : records
```

Files carry a version number, so old saves can be upgraded when the format changes.

### The engine interface

Both engines offer the same operations, so the interface never needs to know which one is running.

```mermaid
classDiagram
    class Engine {
        <<interface>>
        load(graph)
        step(size)
        play()
        pause()
        rewind(toStep)
        inspect(block)
        predict(inputs)
        onUpdate(callback)
    }
    class BrowserEngine {
        TypeScript in a worker
    }
    class LocalEngine {
        PyTorch on a local server
    }
    Engine <|.. BrowserEngine
    Engine <|.. LocalEngine
```

Training runs in a background worker so the page stays responsive. The step-through page still trains on the page itself, because its networks are tiny and it needs every number of every step. Engines send summaries, such as histograms and averages. Full tensors are sent only for what the user is looking at.

### Folders

```text
NeuralNets/
  .venv/              local tools, not in git
  docs/               design document and block catalog
  web/
    src/graph/        graph model, block definitions, validator
    src/engine/       engine interface, browser engine, worker
    src/export/       PyTorch code exporter
    src/site/         addresses, the shared frame, and the pages around the workspaces
    src/editor/       canvas, palette, inspector
    src/viz/          charts, decision boundary, wire animation
    src/quests/       quest files, map, unlocking, checker
  web/public/data/    MNIST subset
  scripts/            make the MNIST subset and the PyTorch answers
  app/                Python server and PyTorch engine (milestone 6)
  shared/fixtures/    test cases both engines must pass
```

## 10. Testing

A teaching tool with wrong gradients is worse than no tool, so the maths is tested hardest.

| What | How |
|---|---|
| Gradients | Compare against a numerical estimate: nudge each weight, measure the change in loss |
| Both engines agree | Saved test cases with answers from PyTorch; results must match within a small tolerance |
| Rewind | Run 100 steps, rewind to 50, run again; weights must be identical |
| Code export | Run the exported scripts in PyTorch and compare loss and weights with ours for several training steps, using the same start and batches. Also train a few from scratch |
| Challenges and bosses | Automatically check that the starting graph **fails** and a known solution **passes**, over several seeds |
| Quest map | Every `requires` points to a real quest, there are no loops, every quest can be reached, no main quest needs a side quest, and every chapter's final quest is on the main line |
| Interface | Scripted browser run: complete quests 1 to 3 and confirm quest 4 unlocks |

The two engines won't match digit for digit over long runs, because floating point and random numbers differ. Single steps from the same weights should match closely. On a GPU, exact rewind isn't always possible, so the app will store snapshots more often and label replays as approximate.

## 11. Roadmap

Each milestone ends with something that can be run and checked.

```mermaid
flowchart TB
    M0["0. Prototype<br/>XOR, live wires, step button"] --> G{Does stepping<br/>make it click?}
    G -- no --> R[Rethink the visuals<br/>before going on]
    R --> M0
    G -- yes --> M1["1. Engine<br/>8 blocks, tested gradients, rewind"]
    M1 --> M2["2. Editor<br/>drag, connect, shape checks, save,<br/>training in a worker"]
    M2 --> M3["3. Live view<br/>probes, curves, opening blocks up"]
    M3 --> M4["4. Questbook and export<br/>quest map, 15 main quests, PyTorch code"]
    M4 --> V1(["V1: public web release"])
    V1 --> M5["5. Images (V2)<br/>CNN blocks, WebGPU"]
    V1 --> M6["6. App<br/>PyTorch engine, local folders, big sandbox"]
    M5 --> M7["7. Sequences and simulation (V3)<br/>attention, CartPole"]
    M6 --> M7
```

**V1 is done when** a new user can open the site, finish chapters 0 and 1 without outside help, build their own MNIST network in the sandbox, and export a PyTorch script that runs.

Try milestone 0 and V1 on a few real students. Their confusion is the best guide to what to fix.

## 12. Risks

| Risk | What we do about it |
|---|---|
| Scope keeps growing | Nothing outside V1 starts before V1 is public |
| Too much on screen | Show shapes by default; values and gradients appear on request |
| Nineteen quests is a lot of writing | Finish chapters 0 and 1 first and try them on students; side quests can ship after V1 |
| Locks frustrate people who know the theory | Early quests are quick to finish; the sandbox is always open |
| A hard final quest blocks the next chapter | Staged hints, and final quests tested on real students |
| Students guess until it passes | Hints ask about causes; the explanation follows every pass |
| Browser too slow | Small networks, an MNIST subset, training in a worker; WebGPU in V2 |
| Two engines drift apart | Shared test cases that both must pass |
| AI-written code nobody understands | Small modules, strong tests, plain-language notes in each folder |
| Reinforcement learning is unstable | Kept for V3, with simple environments and tuned starting points |

## 13. Decisions

Proposed, and open to change:

| # | Decision | Reason |
|---|---|---|
| 1 | Web first, app after V1 | Easiest to share, and the app reuses its interface |
| 2 | Own TypeScript engine for V1 | Full control over stepping and inspecting |
| 3 | App starts as a Python package | Avoids installer work; suits a Python user |
| 4 | Code export is one-way | Reading arbitrary Python back into a graph is a project of its own |
| 5 | No accounts or server | Free to run, no user data to protect |
| 6 | Open source under the MIT license | Short, widely understood, lets others use and learn from it |
| 7 | All tools live in `.venv` | Keeps the rest of the computer clean |
| 8 | Dark, engine-like theme | Suits the Unreal inspiration and makes live wires stand out |
| 9 | Questbook with visible, locked quests | Shows the whole journey and why each step comes first |
| 10 | Basics are mandatory, extras are side quests | Everyone gets the same base, and nothing inessential blocks progress |

The name is settled: Backpropolis.
