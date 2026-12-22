"""Ask PyTorch for the right answers, so our engine can be checked against them.

Usage: python scripts/make_fixtures.py
Writes shared/fixtures/pytorch.json. Only needed when a block or case is added.
"""
import itertools
import json
from pathlib import Path

import torch
from torch import nn

torch.set_default_dtype(torch.float64)
ACTIVATIONS = {"relu": nn.ReLU, "tanh": nn.Tanh, "sigmoid": nn.Sigmoid}
LOSSES = {
    "mse": (nn.MSELoss, "curve", 1, 1),
    "binary-cross-entropy": (nn.BCEWithLogitsLoss, "moons", 2, 1),
    "cross-entropy": (nn.CrossEntropyLoss, "blobs", 2, 3),
}
STEPS, BATCH, RATE = 5, 6, 0.05


def flat(model, read=lambda p: p):
    return torch.cat([read(p).reshape(-1) for p in model.parameters()]).tolist()


def make_optimizer(kind, parameters, decay):
    if kind == "adam":
        return torch.optim.Adam(parameters, lr=RATE, weight_decay=decay)
    return torch.optim.SGD(parameters, lr=RATE, momentum=0.9 if kind == "momentum" else 0, weight_decay=decay)


cases = []
options = itertools.product(LOSSES, ACTIVATIONS, ["sgd", "momentum", "adam"], [0, 0.1], [False, True])
for number, (loss_kind, activation, optimizer_kind, decay, softmax) in enumerate(options):
    torch.manual_seed(number)
    loss_class, dataset, inputs, outputs = LOSSES[loss_kind]
    layers = [nn.Linear(inputs, 5), ACTIVATIONS[activation](), nn.Linear(5, 4, bias=False)]
    layers += [nn.Softmax(dim=1)] if softmax else [ACTIVATIONS[activation]()]
    model = nn.Sequential(*layers, nn.Linear(4, outputs))
    loss_function = loss_class()
    optimizer = make_optimizer(optimizer_kind, model.parameters(), decay)

    x = torch.randn(BATCH, inputs)
    if loss_kind == "cross-entropy":
        y = torch.randint(0, outputs, (BATCH,))
    elif loss_kind == "mse":
        y = torch.randn(BATCH, 1)
    else:
        y = torch.randint(0, 2, (BATCH, 1)).double()

    case = {
        "dataset": dataset, "loss": loss_kind, "activation": activation, "softmax": softmax,
        "outputs": outputs, "optimizer": optimizer_kind, "learningRate": RATE, "weightDecay": decay,
        "x": x.reshape(-1).tolist(), "y": y.reshape(-1).tolist(), "start": flat(model),
        "losses": [],
    }
    for step in range(STEPS):
        optimizer.zero_grad()
        prediction = model(x)
        loss = loss_function(prediction, y)
        loss.backward()
        if step == 0:
            case["prediction"] = prediction.reshape(-1).tolist()
            case["gradients"] = flat(model, lambda p: p.grad)
        optimizer.step()
        case["losses"].append(loss.item())
    case["end"] = flat(model)
    cases.append(case)

target = Path(__file__).parent.parent / "shared/fixtures/pytorch.json"
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps({"torch": torch.__version__, "cases": cases}))
print(len(cases), "cases,", target.stat().st_size, "bytes")
