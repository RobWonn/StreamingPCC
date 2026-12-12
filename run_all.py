import argparse
import subprocess
import sys
from pathlib import Path

from commitstream.protocol import MODELS

REPOS = {
    "pcn": "PCN-PyTorch",
    "snowflake": "SnowflakeNet",
    "crapcn": "CRA-PCN",
    "pointr": "PoinTr",
    "pointattn": "PointAttN",
    "seedformer": "seedformer",
    "geoformer": "GeoFormer",
    "svdformer": "SVDFormer_PointSea",
    "symm": "SymmCompletion",
    "odgnet": "ODGNet",
    "adapointr": "PoinTr",
    "p2c": "Partial2Complete",
    "simba": "Simba",
}


def main():
    parser = argparse.ArgumentParser(description="Run the main experiment or Table 3.")
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--repos", type=Path, default=Path("third_party"))
    parser.add_argument("--checkpoints", type=Path, default=Path("checkpoints"))
    parser.add_argument("--output", type=Path, default=Path("runs"))
    parser.add_argument("--models", choices=MODELS, nargs="+")
    parser.add_argument(
        "--ablation", action="store_true", help="Run Table 3 on AdaPoinTr"
    )
    parser.add_argument("--limit", type=int)
    parser.add_argument("--deterministic", action="store_true")
    args = parser.parse_args()
    flags = ["--output", str(args.output)]
    if args.ablation:
        if args.models not in (None, ["adapointr"]):
            parser.error("--ablation uses AdaPoinTr only")
        args.models = ["adapointr"]
        flags.append("--ablation")
    elif not args.models:
        args.models = list(MODELS)
    jobs = []
    for name in args.models:
        repo = args.repos / REPOS[name]
        weights = args.checkpoints / ("p2c" if name == "p2c" else f"{name}.pth")
        if not repo.is_dir() or not weights.exists():
            parser.error(f"Expected {repo} and {weights} for {name}")
        jobs.append((name, repo, weights))
    for name, repo, weights in jobs:
        command = [
            sys.executable,
            "-m",
            "commitstream.evaluate",
            "--model",
            name,
            "--data",
            str(args.data),
            "--repo",
            str(repo),
            "--weights",
            str(weights),
            *flags,
        ]
        if args.limit is not None:
            command.extend(["--limit", str(args.limit)])
        if args.deterministic:
            command.append("--deterministic")
        subprocess.run(command, check=True)
    command = [
        sys.executable,
        "-m",
        "commitstream.report",
        *flags,
        "--models",
        *args.models,
    ]
    if args.limit is not None:
        command.append("--partial")
    subprocess.run(command, check=True)


if __name__ == "__main__":
    main()
