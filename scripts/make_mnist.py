"""Make the small MNIST file the website uses.

Usage: python scripts/make_mnist.py FOLDER_WITH_THE_FOUR_MNIST_GZ_FILES

Output (gzip-compressed): N labels, one byte each, then N images of 784 bytes.
The first 5000 come from the MNIST training set, the last 1000 from its test set.
"""
import gzip
import sys
from pathlib import Path

import numpy as np

TRAIN, TEST = 5000, 1000
source = Path(sys.argv[1])
target = Path(__file__).parent.parent / "web/public/data/mnist-6000.bin"


def load(prefix, count):
    images = gzip.decompress((source / f"{prefix}-images-idx3-ubyte.gz").read_bytes())
    labels = gzip.decompress((source / f"{prefix}-labels-idx1-ubyte.gz").read_bytes())
    x = np.frombuffer(images, np.uint8, offset=16).reshape(-1, 784)
    y = np.frombuffer(labels, np.uint8, offset=8)
    # Take the same number of every digit, in a fixed random order.
    rng = np.random.default_rng(0)
    pick = np.concatenate([rng.choice(np.flatnonzero(y == d), count // 10, replace=False) for d in range(10)])
    pick = rng.permutation(pick)
    return x[pick], y[pick]


x1, y1 = load("train", TRAIN)
x2, y2 = load("t10k", TEST)
raw = np.concatenate([y1, y2]).tobytes() + np.concatenate([x1, x2]).tobytes()
target.parent.mkdir(parents=True, exist_ok=True)
target.write_bytes(gzip.compress(raw, 9, mtime=0))
print(target, target.stat().st_size, "bytes")
