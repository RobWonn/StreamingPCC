import argparse
import hashlib
import json
import os
from pathlib import Path

import numpy as np
import torch

from .backbones import checkpoints, load
from .data import digest, episode, index, sample
from .metrics import evaluate_ablation, evaluate_episode
from .neighbors import LIBRARY
from .operator import FRAMES
from .protocol import ABLATIONS, COUNTS, MODELS, VERSION


def predict(host, obs, ends, category, seed):
    torch.manual_seed(seed)
    inputs = torch.stack([sample(obs[:end]) for end in ends])
    return torch.cat([host(x, category) for x in inputs.split(1)]).contiguous()


def resume(file, header, entries):
    if not file.exists():
        return 0
    with file.open("rb+") as stream:
        line = stream.readline()
        if not line.endswith(b"\n"):
            stream.truncate(0)
            return 0
        if json.loads(line) != header:
            raise ValueError(
                f"Run settings changed in {file}. Use another output directory."
            )
        done = 0
        while True:
            offset = stream.tell()
            line = stream.readline()
            if not line.endswith(b"\n"):
                stream.truncate(offset)
                return done
            row = json.loads(line)
            i = header["shard"] + done * header["shards"]
            if i >= header["n"] or row["i"] != i or row["path"] != entries[i]["path"]:
                raise ValueError(f"Unexpected episode in {file}")
            done += 1


@torch.inference_mode()
def run(args):
    if args.deterministic:
        os.environ.setdefault("CUBLAS_WORKSPACE_CONFIG", ":4096:8")
        torch.use_deterministic_algorithms(True, warn_only=True)
    torch.manual_seed(0)
    paths = checkpoints(args.model, args.weights) if args.weights else {}
    hashes = {key: digest(path) for key, path in paths.items()}
    host = load(args.model, args.repo, paths, args.device) if paths else None
    root = args.output / "ablation" if args.ablation else args.output
    folder = root / args.model
    folder.mkdir(parents=True, exist_ok=True)
    for split in args.split:
        entries, index_sha = index(args.data, split)
        n = min(args.limit or len(entries), len(entries))
        file = folder / f"{split}-{args.shard:03d}-of-{args.shards:03d}.jsonl"
        header = {
            "version": VERSION,
            "model": args.model,
            "split": split,
            "index_sha256": index_sha,
            "weights": hashes,
            "predictions": hashlib.sha256(
                os.fsencode(args.predictions.resolve())
            ).hexdigest()
            if args.predictions
            else None,
            "deterministic": args.deterministic,
            "kernel": "cuda"
            if args.device == "cuda" and LIBRARY.is_file()
            else "torch",
            "device": args.device,
            "torch": str(torch.__version__),
            "shard": args.shard,
            "shards": args.shards,
            "n": n,
        }
        if args.ablation:
            header["ablation"] = {k: list(v) for k, v in ABLATIONS.items()}
        done = resume(file, header, entries)
        with file.open("a", buffering=1) as writer:
            if not file.stat().st_size:
                writer.write(json.dumps(header) + "\n")
            for i in range(args.shard + done * args.shards, n, args.shards):
                entry = entries[i]
                obs, ends, gt, ever = episode(args.data, entry, args.device)
                if args.predictions:
                    path = args.predictions / split / f"{i:05d}.npy"
                    raw = torch.as_tensor(
                        np.load(path, allow_pickle=False), device=args.device
                    )
                else:
                    raw = predict(host, obs, ends, entry["category"], i)
                expected = 2048 if args.model == "p2c" else 16384
                if raw.shape != (FRAMES, expected, 3) or raw.dtype != torch.float32:
                    raise ValueError(
                        f"Expected float32 [{FRAMES}, {expected}, 3] for {entry['path']}"
                    )
                raw[: ends.count(0)].zero_()
                if not torch.isfinite(raw).all():
                    raise ValueError(f"Non-finite prediction for {entry['path']}")
                if args.ablation:
                    row = evaluate_ablation(raw, obs, ends, gt, ever, i)
                else:
                    row = evaluate_episode(raw, obs, ends, gt, ever, i, split == "test")
                row.update(i=i, path=entry["path"])
                writer.write(json.dumps(row, allow_nan=False) + "\n")
                done += 1
                if done == 1 or done % 100 == 0:
                    print(args.model, split, args.shard, done, flush=True)
        print("Finished", file, done, flush=True)


def main():
    p = argparse.ArgumentParser(
        description="Evaluate native and bounded predictions together."
    )
    p.add_argument("--model", choices=MODELS, required=True)
    p.add_argument("--data", type=Path, default=Path("data"))
    p.add_argument("--repo", type=Path)
    source = p.add_mutually_exclusive_group(required=True)
    source.add_argument("--weights", type=Path)
    source.add_argument("--predictions", type=Path)
    p.add_argument("--output", type=Path, default=Path("runs"))
    p.add_argument("--device", choices=["cuda", "cpu"], default="cuda")
    p.add_argument("--split", choices=COUNTS, nargs="+")
    p.add_argument(
        "--ablation",
        action="store_true",
        help="Run the four AdaPoinTr test variants in Table 3",
    )
    p.add_argument("--limit", type=int)
    p.add_argument(
        "--deterministic",
        action="store_true",
        help="Prefer deterministic PyTorch operations and warn on unsupported operations",
    )
    p.add_argument("--shard", type=int, default=0)
    p.add_argument("--shards", type=int, default=1)
    args = p.parse_args()
    if args.ablation and (
        args.model != "adapointr" or args.split not in (None, ["test"])
    ):
        p.error("--ablation uses --model adapointr and the test split only")
    args.split = args.split or (["test"] if args.ablation else list(COUNTS))
    if bool(args.repo) != bool(args.weights):
        p.error("Pass --repo with --weights, or use --predictions alone")
    if not 0 <= args.shard < args.shards or (
        args.limit is not None and args.limit <= 0
    ):
        p.error("Invalid shard index, shard count or episode limit")
    if args.device == "cuda" and not LIBRARY.exists():
        print(
            "Using torch.cdist. For faster evaluation run python -m commitstream.build"
        )
    run(args)


if __name__ == "__main__":
    main()
