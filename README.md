# Backpropolis

Learn how neural networks work by watching one learn, one step at a time.

**[Try it in your browser](https://suyash-abhishek-kumar.github.io/Backpropolis/)**. It's free, with nothing to install and no account.

![The home page, where a network has just learned to tell two spirals apart](docs/images/home.png)

Backpropolis is a visual tool for building neural networks from blocks, inspired by Unreal Engine's Blueprints. You connect blocks, train the network, pause at any moment, and see the numbers behind every weight.

| Page | Address | What it's for |
|---|---|---|
| Questbook | `/questbook` | A map of 19 quests that teach neural networks step by step. 15 make up the main line and four are optional side quests |
| A quest | `/questbook/downhill` | Every quest has its own page |
| Progress | `/progress` | The quests you've finished and what each one taught |
| Sandbox | `/sandbox` | Carry on with your network, or pick one to start from |
| Build, Train, Code | `/sandbox/build` and so on | Wire up your network, train it, and take it away as PyTorch |
| Watch it learn | `/watch` | Step through the training of a small network, with every number visible |
| How it works | `/about` | How the site is built and checked |

## The questbook

![The quest map, with the first four quests done](docs/images/questbook.png)

- The map shows every quest from the start. Finishing one unlocks the next, and dashed ones are optional.
- Chapter 0 can be played: wire up some data, train a network, then stop inside a single training step.
- Chapter 1 can be played: set one neuron by hand, watch the loss, walk downhill, then fix a network whose learning rate is too high.
- Chapter 2 can be played: make a boundary bend, trace a gradient backwards, wake up silent layers, then build a network that separates two spirals.
- Chapter 3 can be played: spot overfitting, cure it, turn scores into probabilities, then build a network that reads handwritten digits.
- Quests check results, so any solution that works counts. Hints come in three stages.
- Progress is kept in the browser, and you can save it to a file and open it elsewhere.

## The sandbox

![Training a small network to separate two moons](docs/images/sandbox.png)

- Eight blocks: Dataset, Dense, Activation, Dropout, Softmax, Loss, Optimizer and Probe.
- Every wire shows what it carries, such as "8 values". Sizes come from the wiring, so a Dense block only asks how many units it has.
- Mistakes are explained in plain words, such as "There are 3 classes, so the prediction needs 3 values". Wires that would make a loop are refused.
- Training runs in the background, so even a 50,000-parameter network on MNIST digits leaves the page smooth.
- Rewind to any earlier step. Change the learning rate mid-training and carry on from there.
- Click any block to look inside it during the current step: each neuron's inputs, weights and sum, the gradients, and what an activation passes back. Big layers show the spread of their weights and gradients instead.
- Wires come alive while you train: each one shows the values it carries, white dots run right with the values, and pink dots run back left with the gradients. A wire with no gradient gets no pink dot. Click a wire to see its numbers.
- Probe blocks keep one wire's values in view, in a bigger chart on the canvas.
- Type in a Dense block's starting weights by hand, and use a Step activation, to try the classic pen-and-paper XOR.
- The **Code** page shows the same network as a PyTorch script, to copy or download.
- Undo and redo. Your work is kept in the browser, and you can save it to a file and open it again.
- Starting points: moons, three blobs, a noisy curve, MNIST digits, XOR by hand, or an empty canvas.

### Things to try in the sandbox

1. Start from **Moons**, open the **Train** page, press **Train** and watch the moons get separated.
2. On the **Build** page, delete the **Activation** block and wire the two Dense blocks together. Train again: without it, the network can only draw a straight line.
3. Set the optimizer's learning rate to 5 and see what happens. Then rewind and lower it.
4. Start from **XOR by hand**. The weights are typed in: hidden neuron 1 is OR, neuron 2 is NAND, and the output is AND. Click a Dense block to check the sums, then change the output's bias from −1.5 to −0.5 and press Train: it never fixes itself, because no gradient gets back through a step.
5. Start from **Handwritten digits** and train at **Fast**. It gets about 90% of unseen digits right within a minute.

## Watch it learn

![A network with two hidden layers after learning to separate two spirals](docs/images/spirals.png)

- **Change the network** lets you build your own: up to three hidden layers of eight neurons, each layer with its own activation. The page remembers it.
- Steps through training in five phases: example, forward, loss, backward, update.
- Shows live values, weights and gradients on every wire.
- Explains each phase in plain language, using the real numbers.
- Shows the exact calculation behind any wire or neuron you click.
- Rewinds to any earlier step.
- Plots the loss on training and unseen points, and what the network would guess for every input.

Everything runs in your browser. There is no server and no account.

### Things to try here

1. Press **Next phase** five times and follow the numbers forward, then back.
2. Click a wire during **Backward** to see how its gradient is calculated.
3. Set the speed to **Fast**, press **Play**, and watch the boundary bend.
4. Switch the **problem** to Spirals and watch two hidden layers untangle it.
5. On XOR, raise the **learning rate** to 1 or more and try a few random starts. Many never recover.

## Run it

You need [Node.js](https://nodejs.org/) (a current LTS version). From the project folder:

```bash
cd web
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site locally |
| `npm test` | Checks the maths against PyTorch's answers, plus training and rewind. With PyTorch in `.venv`, it also runs exported scripts |
| `npm run test:browser` | Plays all four chapters and tries every page in a real browser. Needs Playwright's browser: `npx playwright install chromium` |
| `npm run build` | Checks types and builds the site into `web/dist` |

### Publishing

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) tests, builds and publishes the site to GitHub Pages after every change to `main`. It needs one setting, once: in the repository's **Settings → Pages**, choose **GitHub Actions** as the source. To publish by hand, use **Run workflow** on the Actions tab. Re-running an old run publishes that run's old version.

GitHub Pages serves the site from a folder, so the build is told its name: `BASE_PATH=/Backpropolis/ npm run build`. The build writes an HTML file for every page, so each address also works when opened directly.

To keep Node.js inside the project folder instead of installing it system-wide, see [Development environment](docs/DESIGN.md#development-environment).

## What's planned

- [x] XOR prototype
- [x] Training engine for any network built from the first eight blocks
- [x] Drag-and-drop editor, with training in the background
- [x] Live view of any wire or block
- [x] Questbook: a map of 15 main quests, with tutorials and broken networks to fix
- [x] PyTorch code export
- [x] A page for everything, each with its own address
- [x] First public web release, on GitHub Pages
- [ ] Later: image networks, transformers, simulations, and an app that uses your own GPU

The [design document](docs/DESIGN.md) explains the full plan, and the [block catalog](docs/BLOCK_CATALOG.md) lists the building blocks of neural networks and which ones are planned.

## Built with

TypeScript, React, Vite and [React Flow](https://reactflow.dev). The neural network maths is written from scratch in [`web/src/engine`](web/src/engine/README.md), without a machine learning library, so it can be read and learned from. PyTorch is only used to check that the answers are right.

`web/public/data/mnist-6000.bin` is a 6,000-digit subset of the [MNIST database](http://yann.lecun.com/exdb/mnist/) by Yann LeCun, Corinna Cortes and Christopher J.C. Burges.
