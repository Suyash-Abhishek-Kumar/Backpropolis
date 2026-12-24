# Block catalog

What exists in neural networks, and which parts of it become blocks in this project. Companion to [DESIGN.md](DESIGN.md).

## Is there a complete list?

No. A layer can be any function you can compute, and to train it with backpropagation you also need useful gradients through it. People invent new ones constantly, so the list has no end.

It is still manageable, because nearly everything is built from a small set of primitive operations:

| Primitive group | Examples |
|---|---|
| Elementwise math | add, multiply, exp, log, max(0, x) |
| Matrix multiply | the core of dense layers and attention |
| Reductions | sum, mean, max |
| Reshaping | reshape, transpose, concatenate, slice |
| Indexing | embedding lookup, gather, scatter |
| Sliding window | convolution, pooling |
| Randomness | dropout masks, noise, sampling |

A dense layer is matrix multiply + add. Softmax is exp, sum and divide. Attention is matrix multiply, scale, softmax, matrix multiply. This is why blocks in this project can be opened up to show smaller blocks inside.

## Stages

| Mark | Meaning |
|---|---|
| **V1** | In the first release |
| **V2** | Images: convolutional networks and deeper training tricks |
| **V3** | Sequences, attention and simulations |
| **Later** | Reasonable for the sandbox one day, not planned |
| **Ref** | Listed so the map is fuller; no plan to build it |

## 1. Data

| Block | What it does | Stage |
|---|---|---|
| Toy 2D dataset | XOR, circles, moons, spirals, blobs | **V1** |
| Toy regression | Fit a noisy curve | **V1** |
| MNIST | 28×28 handwritten digits | **V1** |
| Train/validation/test split | Holds data back for honest testing (a setting on Dataset) | **V1** |
| Batching and shuffling | Feeds data in small groups (a setting on Dataset) | **V1** |
| Normalize | Scales inputs to a similar range (a setting on Dataset) | **V1** |
| Fashion-MNIST, CIFAR-10 | Harder image sets | V2 |
| Augmentation | Random flips, crops, noise | V2 |
| CSV or folder from disk | The user's own data | V2, app only |
| Text and tokenizer | Turns text into token numbers | V3 |
| Time series window | Cuts a series into input/target pairs | V3 |
| Audio, video, graphs, point clouds | Other data types | Later |

## 2. Layers with learned weights

| Block | What it does | Stage |
|---|---|---|
| Dense (Linear) | Every input connects to every output | **V1** |
| Conv2D | Slides small filters over an image | V2 |
| Conv1D / Conv3D | Same idea for sequences / volumes | V3 / Later |
| Depthwise, grouped, dilated conv | Cheaper or wider-reaching variants | Later |
| Transposed conv | Upsamples, used in generators | Later |
| Embedding | Looks up a learned vector for each token | V3 |
| Bilinear | Multiplies two inputs through a weight tensor | Ref |
| KAN layer | Learns curves on edges instead of plain weights | Ref |

## 3. Activations

| Block | Typical use | Stage |
|---|---|---|
| ReLU | Default for hidden layers | **V1** |
| Sigmoid | Squashes to 0..1; gates and binary output | **V1** |
| Tanh | Squashes to -1..1 | **V1** |
| Step | 0 or 1, as in the original perceptron. Passes no gradient back, so it can't be trained; for hand-set weights | **V1** |
| Softmax | Turns scores into probabilities | **V1** |
| Leaky ReLU, ELU | Avoid "dead" ReLU units | V2 |
| GELU, SiLU/Swish | Common in transformers | V3 |
| GLU, SwiGLU | Gated versions used in many language models | Later |
| PReLU, SELU, Softplus, Mish, Maxout | Other variants | Later |

## 4. Shape and combination

| Block | What it does | Stage |
|---|---|---|
| Flatten | Image to a flat list (automatic for MNIST in V1) | V2 |
| Add | Sums two paths; makes residual connections | V2 |
| Concatenate | Joins two paths | V2 |
| Reshape, transpose, slice, split | Rearrange tensors | V3 |
| Multiply / gate | One path controls another | V3 |
| Matrix multiply | Raw operation for building attention by hand | V3 |
| Mixture of experts router | Sends each input to a few sub-networks | Ref |

## 5. Pooling and resizing

| Block | What it does | Stage |
|---|---|---|
| Max pool, average pool | Shrink an image | V2 |
| Global average pool | One number per channel | V2 |
| Upsample / interpolate | Enlarge an image | Later |
| Attention pooling | Learned weighted average | Ref |

## 6. Normalization

| Block | Normalizes across | Stage |
|---|---|---|
| BatchNorm | The batch | V2 |
| LayerNorm | The features of one sample | V3 |
| RMSNorm | Like LayerNorm, without centering | Later |
| GroupNorm, InstanceNorm | Groups of channels, single channels | Later |
| Weight / spectral normalization | The weights instead of the activations | Ref |

## 7. Regularization

| Block | What it does | Stage |
|---|---|---|
| Dropout | Randomly zeroes activations during training | **V1** |
| Weight decay (L2) | Pulls weights toward zero (a setting on Optimizer) | **V1** |
| Early stopping | Stops when validation gets worse | V2 |
| L1 penalty | Pushes weights to exactly zero | V2 |
| Label smoothing, mixup, stochastic depth | Other techniques | Later |

## 8. Recurrent and sequence layers

| Block | What it does | Stage |
|---|---|---|
| Simple RNN | Carries a memory from step to step | V3 |
| LSTM, GRU | Gated memory that lasts longer | V3 |
| Bidirectional wrapper | Reads both ways | Later |
| State space layers (S4, Mamba) | Long sequences at lower cost | Ref |

## 9. Attention and transformers

| Block | What it does | Stage |
|---|---|---|
| Scaled dot-product attention | Each token gathers information from others | V3 |
| Multi-head attention | Several attentions in parallel | V3 |
| Causal mask | Stops a token seeing the future | V3 |
| Positional encoding | Tells the network about order | V3 |
| Transformer block | Attention + MLP + normalization + residuals, as a group | V3 |
| Cross-attention | Attends to a second input | Later |
| RoPE, grouped-query, sliding window | Modern variants | Ref |

## 10. Losses

| Block | Use it for | Stage |
|---|---|---|
| MSE | Predicting numbers | **V1** |
| Binary cross-entropy (from raw scores) | Two classes | **V1** |
| Cross-entropy (from raw scores) | Many classes | **V1** |
| MAE, Huber | Numbers with outliers | V2 |
| RL losses (policy gradient, Q-learning) | Simulations | V3 |
| KL divergence | Comparing distributions | Later |
| Contrastive, triplet | Learning similarity | Later |
| Focal, Dice | Unbalanced classes, segmentation | Later |
| Adversarial, diffusion noise prediction | Generative models | Later |
| CTC | Speech and handwriting alignment | Ref |

## 11. Training

These are not layers. They decide how the weights change.

| Block or setting | What it does | Stage |
|---|---|---|
| SGD | Steps against the gradient | **V1** |
| Momentum | Keeps rolling in a steady direction | **V1** |
| Adam | Adapts the step size for each weight | **V1** |
| Weight initialization | Starting values: zeros, random, Xavier, He (a setting on Dense) | **V1** |
| AdamW | Adam with weight decay done separately | V2 |
| Learning rate schedule | Warmup, step decay, cosine | V2 |
| Gradient clipping | Caps very large gradients | V2 |
| Freeze layer | Stops a layer learning, for transfer learning | V2 |
| RMSprop, Adagrad | Earlier adaptive methods | Later |
| Gradient accumulation, mixed precision | Save memory | Later, app only |
| L-BFGS, Muon, Shampoo | Other approaches | Ref |
| Multi-GPU training | Spreads work over several GPUs | Ref |

## 12. Seeing and measuring

| Block or panel | What it shows | Stage |
|---|---|---|
| Probe | Values, histogram or picture on any wire | **V1** |
| Loss curve | Training vs validation loss | **V1** |
| Accuracy | Share of correct answers | **V1** |
| Decision boundary | What the network predicts across the 2D plane | **V1** |
| Gradient size per layer | Reveals vanishing and exploding gradients | **V1** |
| Confusion matrix | Which classes get mixed up | V2 |
| Filter and feature map viewer | What a CNN looks for | V2 |
| Attention map | Which tokens look at which | V3 |
| Saliency / Grad-CAM | Which pixels mattered | Later |
| Loss landscape | 3D surface around the current weights | Later |

## 13. Simulation and reinforcement learning

| Block | What it does | Stage |
|---|---|---|
| Environment | CartPole, gridworld, simple car | V3 |
| Policy output | Turns scores into an action | V3 |
| Replay buffer | Remembers past experience | V3 |
| Reward | Scores behaviour; the user can edit it | V3 |
| Neuroevolution | Trains by mutation and selection, no gradients | V3 |
| PPO, SAC | Stronger algorithms | Later |

## 14. Complete architectures

These are not blocks. They are graphs made from blocks, and ship as templates.

| Architecture | Made from | Stage |
|---|---|---|
| Perceptron, MLP | Dense + activation | **V1** |
| LeNet-style CNN | Conv + pool + dense | V2 |
| ResNet | Conv + BatchNorm + Add | V2 |
| Autoencoder | Two MLPs with a narrow middle | V2 |
| Char-level RNN, tiny GPT | Embedding + recurrent or attention blocks | V3 |
| DQN agent | MLP + environment + replay buffer | V3 |
| VAE, GAN, U-Net, diffusion model | Generative templates | Later |
| Graph neural networks | Message passing over nodes and edges | Later |

## 15. Other families

Real branches of the field that work differently enough that they don't fit this design: spiking networks, Hopfield networks, Boltzmann machines, reservoir computing, capsule networks, neural ODEs, self-organizing maps, hypernetworks, physics-informed networks. All **Ref**.

## V1 in detail

Everything marked **V1** fits into eight blocks, because many items are settings or panels.

| # | Block | Inputs | Outputs | Settings |
|---|---|---|---|---|
| 1 | **Dataset** | none | `x`, `target` | which dataset, samples, noise, split, batch size, normalize, seed |
| 2 | **Dense** | `x` | `y` | units, bias, initialization |
| 3 | **Activation** | `x` | `y` | ReLU, sigmoid, tanh, step |
| 4 | **Dropout** | `x` | `y` | drop rate |
| 5 | **Softmax** | scores | probabilities | none |
| 6 | **Loss** | `prediction`, `target` | `loss` | MSE, binary cross-entropy, cross-entropy |
| 7 | **Optimizer** | `loss` | none | SGD, momentum, Adam; learning rate; weight decay |
| 8 | **Probe** | any wire | none | numbers, histogram, image, decision boundary |

**Softmax warning.** Cross-entropy here takes raw scores and applies softmax itself, as PyTorch does. Wiring Softmax into it applies softmax twice, which still runs but usually trains worse. The editor warns about this. Softmax is for reading probabilities, usually through a Probe.
