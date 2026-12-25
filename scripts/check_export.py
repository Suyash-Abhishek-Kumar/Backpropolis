"""Run exported scripts in real PyTorch and compare them with our engine.

Used by web/src/export/pytorch.test.ts: cases come in as JSON, results go out as JSON.
"""
import contextlib
import gzip
import io
import json
import re
import sys
import types
from pathlib import Path

import torch


class LocalMNIST:
    """Stands in for torchvision, with the digits already in this project."""

    def __init__(self, _folder, train, download):
        packed = Path(__file__).parent.parent / "web/public/data/mnist-6000.bin"
        raw = torch.frombuffer(bytearray(gzip.decompress(packed.read_bytes())), dtype=torch.uint8)
        part = slice(0, 5000) if train else slice(5000, 6000)
        self.targets, self.data = raw[:6000][part].long(), raw[6000:].reshape(-1, 28, 28)[part]


datasets = types.ModuleType("torchvision.datasets")
datasets.MNIST = LocalMNIST
sys.modules["torchvision"] = types.ModuleType("torchvision")
sys.modules["torchvision.datasets"] = datasets


def run(code):
    names = {"__name__": "__main__"}
    printed = io.StringIO()
    with contextlib.redirect_stdout(printed):
        exec(compile(code, "network.py", "exec"), names)
    return names, printed.getvalue()


def flat(model):
    return torch.cat([p.detach().reshape(-1) for p in model.parameters()]).tolist()


def check(case):
    if case["train"]:
        names, printed = run(case["code"])
        return {"printed": printed, "shapes": [list(names["x_train"].shape), list(names["y_train"].shape)]}
    # Everything except the training, then our weights and our batches instead.
    names, _ = run(re.sub(r"EPOCHS = \d+", "EPOCHS = 0", case["code"]))
    model, loss_function, optimizer = names["model"], names["loss_function"], names["optimizer"]
    result = {"start": flat(model), "sample": names["x_train"][:5].reshape(-1).tolist(), "steps": []}
    model.double()
    at = 0
    with torch.no_grad():
        for p in model.parameters():
            p.copy_(torch.tensor(case["weights"][at:at + p.numel()], dtype=torch.float64).reshape(p.shape))
            at += p.numel()
    assert at == len(case["weights"]), "a different number of weights"
    kind = names["y_train"].dtype
    kind = torch.float64 if kind.is_floating_point else kind
    model.train(case["trainMode"])
    for step in case["steps"]:
        x = torch.tensor(step["x"], dtype=torch.float64).reshape(len(step["y"]), -1)
        y = torch.tensor(step["y"], dtype=kind).reshape(-1, *names["y_train"].shape[1:])
        loss = loss_function(model(x), y)
        optimizer.zero_grad()
        loss.backward()
        optimizer.step()
        result["steps"].append({"loss": loss.item(), "weights": flat(model)})
    return result


results = []
for case in json.load(sys.stdin):
    try:
        results.append(check(case))
    except Exception as e:
        results.append({"error": f"{type(e).__name__}: {e}"})
json.dump(results, sys.stdout)
