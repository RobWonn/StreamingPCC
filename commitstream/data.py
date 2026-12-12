import hashlib
import json
from pathlib import Path

import numpy as np
import torch

from .operator import CAPACITY, FRAMES
from .protocol import COUNTS


def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            sha.update(chunk)
    return sha.hexdigest()


def relative(path):
    path = Path(path)
    if path.is_absolute() or ".." in path.parts:
        raise ValueError(f"Expected a relative dataset path, got {path}")
    return path


def index(root, split):
    path = root / "OrbitScan-v2" / f"index-{split}.json"
    entries = json.loads(path.read_text())["episodes"]
    if len(entries) != COUNTS[split] or len({x["path"] for x in entries}) != len(
        entries
    ):
        raise ValueError(f"Invalid episode index in {path}")
    np.random.RandomState(12345).shuffle(entries)
    return entries, digest(path)


def episode(root, entry, device):
    with np.load(
        root / "OrbitScan-v2" / relative(entry["path"]), allow_pickle=False
    ) as z:
        if str(z["category"]) != entry["category"]:
            raise ValueError("Category mismatch")
        sizes = z["frame_sizes"]
        points = z["points"]
        masks = z["vis_masks"]
        target = root / "FedMEPC-MultiAgent-v2" / relative(str(z["gt_path"]))
    with np.load(target, allow_pickle=False) as z:
        gt = z["points"]
    if (
        sizes.shape != (FRAMES,)
        or sizes.dtype.kind not in "iu"
        or np.any(sizes < 0)
        or not len(points)
        or points.shape != (sizes.sum(), 3)
        or gt.shape != (CAPACITY, 3)
        or masks.shape != (FRAMES, CAPACITY // 8)
        or not np.isfinite(points).all()
        or not np.isfinite(gt).all()
    ):
        raise ValueError(f"Invalid episode {entry['path']}")
    ever = np.unpackbits(masks, axis=1).any(axis=0)
    if not ever.any():
        raise ValueError("Missing visibility mask")
    return (
        torch.as_tensor(points, dtype=torch.float32, device=device),
        sizes.cumsum().tolist(),
        torch.as_tensor(gt, dtype=torch.float32, device=device),
        torch.as_tensor(ever, device=device),
    )


def sample(points, n=2048):
    size = len(points)
    if not size:
        return points.new_zeros((n, 3))
    if size > n:
        return points[torch.randperm(size, device=points.device)[:n]]
    return points.repeat((n + size - 1) // size, 1)[:n]
