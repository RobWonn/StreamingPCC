import argparse
import csv
import json
from math import fsum, isfinite
from pathlib import Path
from statistics import mean

from .protocol import ABLATIONS, COUNTS, MODELS, VERSION


def binomial_p(k, n):
    term = 0.99**n
    terms = [term]
    for i in range(k):
        term *= ((n - i) / (i + 1)) * (0.01 / 0.99)
        terms.append(term)
    return min(1.0, fsum(terms))


def check(row, test, ablation=False):
    arms = ABLATIONS if ablation else ("bounded",)
    for arm in arms:
        if arm not in row:
            raise ValueError(f"Missing {arm} for {row['path']}")
        b = row[arm]
        if not (
            b["viol"] in (0, 1)
            and 0 <= b["peak_error"] <= 1
            and 0 <= b["extrapolated_bad"] <= b["extrapolated"] <= b["size"] // 100
            and b["size"] <= 16380
        ):
            raise ValueError(f"Invalid commitment record for {row['path']}")
        if ablation and not ABLATIONS[arm][1] and b["extrapolated"]:
            raise ValueError(f"Unexpected extrapolation in {arm}")
        if test and not 0 <= b["coverage"] <= 100:
            raise ValueError("Invalid coverage")
    if not test:
        return
    for arm in ABLATIONS if ablation else ("native", "bounded"):
        item = row[arm]
        if (
            not all(x is None or isfinite(x) for x in item.values())
            or not 0 <= item["tb_n"] <= 39
            or not 0 <= item["tb_sum"] <= 100 * item["tb_n"]
            or not 0 <= item["held"] <= 100
            or not 0 <= item["f2"] <= 1
        ):
            raise ValueError(f"Invalid metrics for {row['path']}")
    if ablation and len({row[k]["unseen_cd"] is None for k in ABLATIONS}) != 1:
        raise ValueError(f"Inconsistent unseen targets for {row['path']}")


def read(folder, split, partial, ablation=False):
    expected = {k: list(v) for k, v in ABLATIONS.items()} if ablation else None
    records = {}
    header = None
    shards = set()
    for path in sorted(folder.glob(f"{split}-*.jsonl")):
        with path.open() as stream:
            meta = json.loads(next(stream))
            shard = meta.pop("shard")
            if (
                meta["version"] != VERSION
                or meta.get("ablation") != expected
                or meta["model"] != folder.name
                or meta["split"] != split
                or not 0 <= shard < meta["shards"]
                or shard in shards
                or not 0 < meta["n"] <= COUNTS[split]
                or (header and meta != header)
            ):
                raise ValueError(f"Incompatible shard {path}")
            header = meta
            shards.add(shard)
            for line in stream:
                row = json.loads(line)
                i = row["i"]
                if (
                    not 0 <= i < meta["n"]
                    or i % meta["shards"] != shard
                    or i in records
                    or not row["path"].startswith(f"episodes-{split}/")
                ):
                    raise ValueError(f"Invalid or repeated episode {i} in {path}")
                check(row, split == "test", ablation)
                records[i] = row
    if not records or (not partial and len(records) != COUNTS[split]):
        raise ValueError(
            f"{folder.name} {split} has {len(records)} of {COUNTS[split]} episodes"
        )
    if len({r["path"] for r in records.values()}) != len(records):
        raise ValueError("Repeated episode path")
    return [records[i] for i in sorted(records)], header


def average(values):
    values = list(values)
    return mean(values) if values else None


def test_metrics(rows):
    result = {}
    for metric in ("cd", "f2", "unseen_cd", "held"):
        column = "held_pct" if metric == "held" else metric
        result[column] = average(r[metric] for r in rows if r[metric] is not None)
    pairs = sum(r["tb_n"] for r in rows)
    result["valid_pairs"] = pairs
    result["take_back_pct"] = fsum(r["tb_sum"] for r in rows) / pairs if pairs else None
    return result


def summarize_ablation(test):
    results = []
    for name, (consensus, extra) in ABLATIONS.items():
        rows = [row[name] for row in test]
        results.append(
            dict(
                variant=name,
                in_band_consensus=consensus,
                extrapolation=extra,
                n_test=len(rows),
                n_unseen=sum(r["unseen_cd"] is not None for r in rows),
                **test_metrics(rows),
                coverage_pct=mean(r["coverage"] for r in rows),
                test_violations=sum(r["viol"] for r in rows),
            )
        )
    return results


def summarize(model, val, test):
    counts = [sum(r["bounded"]["viol"] for r in group) for group in (val, test)]
    complete = len(val) == COUNTS["val"] and len(test) == COUNTS["test"]
    p = binomial_p(counts[0], len(val)) if complete else None
    result = {
        "model": MODELS[model],
        "n_val": len(val),
        "n_test": len(test),
        "n_unseen": sum(r["native"]["unseen_cd"] is not None for r in test),
        "val_violations": counts[0],
        "test_violations": counts[1],
        "val_max_error_pct": 100 * max(r["bounded"]["peak_error"] for r in val),
        "test_max_error_pct": 100 * max(r["bounded"]["peak_error"] for r in test),
        "validation_binomial_p": p,
        "passes_pointwise": p <= 0.05 if complete else None,
    }
    for arm in ("native", "bounded"):
        stats = test_metrics([row[arm] for row in test])
        result.update({f"{arm}_{key}": value for key, value in stats.items()})
    bounded = [row["bounded"] for row in test]
    total = sum(r["extrapolated"] for r in bounded)
    wrong = sum(r["extrapolated_bad"] for r in bounded)
    held, tb = result["native_held_pct"], result["native_take_back_pct"]
    return dict(
        **result,
        held_factor=result["bounded_held_pct"] / held if held else None,
        take_back_reduction_pct=100 * (1 - result["bounded_take_back_pct"] / tb)
        if tb and result["bounded_take_back_pct"] is not None
        else None,
        coverage_pct=mean(r["coverage"] for r in bounded),
        mean_state=mean(r["size"] for r in bounded),
        mean_extrapolations=total / len(test),
        extrapolated_error_pct=100 * wrong / total if total else None,
    )


def collect(root, models, partial=False):
    identities = {}
    results = []
    for name in models:
        splits = {}
        source = None
        for split in COUNTS:
            rows, meta = read(root / name, split, partial)
            current = (
                meta["weights"],
                meta["predictions"],
                meta["deterministic"],
                meta["kernel"],
                meta["device"],
                meta["torch"],
            )
            if source and current != source:
                raise ValueError(f"Different validation and test sources for {name}")
            source = current
            for r in rows:
                key = (split, r["i"])
                value = (meta["index_sha256"], r["path"])
                if identities.setdefault(key, value) != value:
                    raise ValueError(f"Inconsistent dataset for {key}")
            splits[split] = rows
        results.append(summarize(name, splits["val"], splits["test"]))
    return results


def main():
    p = argparse.ArgumentParser(
        description="Aggregate paired validation and test shards."
    )
    p.add_argument("--output", type=Path, default=Path("runs"))
    p.add_argument("--models", nargs="+", choices=MODELS)
    p.add_argument(
        "--ablation", action="store_true", help="Aggregate Table 3 on AdaPoinTr"
    )
    p.add_argument("--partial", action="store_true")
    args = p.parse_args()
    if args.ablation:
        if args.models not in (None, ["adapointr"]):
            p.error("--ablation reports AdaPoinTr only")
        folder = args.output / "ablation" / "adapointr"
        test, _ = read(folder, "test", args.partial, ablation=True)
        rows = summarize_ablation(test)
        path = args.output / ("table3-preview.csv" if args.partial else "table3.csv")
    else:
        rows = collect(args.output, args.models or list(MODELS), args.partial)
        path = args.output / ("preview.csv" if args.partial else "comparison.csv")
    with path.open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    print(path)


if __name__ == "__main__":
    main()
