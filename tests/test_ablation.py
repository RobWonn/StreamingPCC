import json
import tempfile
import unittest
from pathlib import Path

import torch

from commitstream.metrics import evaluate_ablation, evaluate_episode
from commitstream.protocol import ABLATIONS, VERSION
from commitstream.report import check, read, summarize_ablation


class AblationTests(unittest.TestCase):
    def setUp(self):
        obs = torch.tensor([[0.0, 0.0, 0.0], [1.0, 0.0, 0.0]])
        gt = torch.cat([obs, torch.tensor([[2.0, 0.0, 0.0]])])
        ever = torch.tensor([True, True, False])
        points = torch.cat(
            [obs[:1].repeat(99, 1), torch.tensor([[1.012, 0.0, 0.0], [2.0, 0.0, 0.0]])]
        )
        self.inputs = points.repeat(5, 1, 1), obs, [2] * 5, gt, ever, 17
        self.row = evaluate_ablation(*self.inputs)
        self.row.update(i=0, path="episodes-test/chair/a.npz")

    def test_switches_and_full_equivalence(self):
        self.assertEqual(
            self.row["full"], evaluate_episode(*self.inputs, True)["bounded"]
        )
        for name, size, extra in [
            ("support", 99, 0),
            ("support_c", 100, 0),
            ("support_e", 100, 1),
            ("full", 101, 1),
        ]:
            self.assertEqual(self.row[name]["size"], size)
            self.assertEqual(self.row[name]["extrapolated"], extra)
        check(self.row, True, ablation=True)

    def test_extrapolation_needs_three_matches(self):
        raw, *others = self.inputs
        raw[1, -1, 0] += 0.1
        row = evaluate_ablation(raw, *others)
        self.assertEqual(row["support_e"]["extrapolated"], 0)
        self.assertEqual(row["full"]["extrapolated"], 0)
        self.assertEqual(row["full"]["size"], 100)

    def test_incomplete_or_invalid_rows(self):
        self.row["support"]["extrapolated"] = 1
        self.row["support"]["size"] = 100
        with self.assertRaises(ValueError):
            check(self.row, True, ablation=True)
        del self.row["support"]
        with self.assertRaises(ValueError):
            check(self.row, True, ablation=True)

    def test_shard_isolation(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp) / "adapointr"
            folder.mkdir()
            header = {
                "model": "adapointr",
                "split": "test",
                "version": VERSION,
                "n": 1,
                "shard": 0,
                "shards": 1,
                "ablation": ABLATIONS,
            }
            path = folder / "test-000-of-001.jsonl"
            path.write_text(json.dumps(header) + "\n" + json.dumps(self.row) + "\n")
            rows, _ = read(folder, "test", True, ablation=True)
            results = summarize_ablation(rows)
            self.assertEqual([r["variant"] for r in results], list(ABLATIONS))
            self.assertEqual(results[-1]["held_pct"], self.row["full"]["held"])
            with self.assertRaises(ValueError):
                read(folder, "test", True)
            with self.assertRaises(ValueError):
                read(folder, "test", False, ablation=True)
