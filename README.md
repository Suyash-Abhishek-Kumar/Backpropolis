# Backpropolis

Learn how neural networks work by watching one learn, one step at a time.

Backpropolis will be a visual tool for building neural networks from blocks, inspired by Unreal Engine's Blueprints. You'll connect blocks, train the network, pause at any moment, and see the numbers behind every weight.

**Status: early prototype.** The name is a working title. So far there is one screen, where small ready-made networks learn four problems: XOR, circles, moons and spirals.

![A network with two hidden layers after learning to separate two spirals](docs/images/spirals.png)

## What the prototype does

- Steps through training in five phases: example, forward, loss, backward, update.
- Shows live values, weights and gradients on every wire.
- Explains each phase in plain language, using the real numbers.
- Shows the exact calculation behind any wire or neuron you click.
- Rewinds to any earlier step.
- Plots the loss on training and unseen points, and what the network would guess for every input.

Everything runs in your browser. There is no server and no account.

### Things to try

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
| `npm test` | Checks the maths against PyTorch's answers, plus training and rewind |
| `npm run build` | Checks types and builds the site into `web/dist` |

To keep Node.js inside the project folder instead of installing it system-wide, see [Development environment](docs/DESIGN.md#development-environment).

## What's planned

- [x] XOR prototype
- [x] Training engine for any network built from the first eight blocks
- [ ] Drag-and-drop editor
- [ ] Live view of any wire or block
- [ ] Questbook: tutorials and broken networks to fix, plus PyTorch code export
- [ ] First public web release
- [ ] Later: image networks, transformers, simulations, and an app that uses your own GPU

The [design document](docs/DESIGN.md) explains the full plan, and the [block catalog](docs/BLOCK_CATALOG.md) lists the building blocks of neural networks and which ones are planned.

## Built with

TypeScript, React and Vite. The neural network maths is written from scratch in [`web/src/engine`](web/src/engine/README.md), without a machine learning library, so it can be read and learned from. PyTorch is only used to check that the answers are right.

`web/public/data/mnist-6000.bin` is a 6,000-digit subset of the [MNIST database](http://yann.lecun.com/exdb/mnist/) by Yann LeCun, Corinna Cortes and Christopher J.C. Burges.
