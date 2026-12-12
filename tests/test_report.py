import json
import tempfile
import unittest
from pathlib import Path

from commitstream.protocol import VERSION
from commitstream.report import binomial_p, read, summarize


class ReportTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name) / "pcn"
        self.folder.mkdir()
        self.header = {
            "model": "pcn",
            "split": "val",
            "version": VERSION,
            "shard": 0,
            "shards": 1,
            "n": 1,
        }
        self.row = {
            "i": 0,
            "path": "episodes-val/chair/a.npz",
            "bounded": {
                "viol": 0,
                "peak_error": 0.0,
                "size": 1,
                "extrapolated": 0,
                "extrapolated_bad": 0,
            },
        }
        self.path = self.folder / "val-000-of-001.jsonl"
        self.path.write_text(
            json.dumps(self.header) + "\n" + json.dumps(self.row) + "\n"
        )

    def test_truncated_and_duplicate_shards(self):
        self.assertEqual(read(self.folder, "val", True)[0], [self.row])
        with self.assertRaises(ValueError):
            read(self.folder, "val", False)
        (self.folder / "val-copy.jsonl").write_text(self.path.read_text())
        with self.assertRaises(ValueError):
            read(self.folder, "val", True)

    def test_resume(self):
        from commitstream.evaluate import resume

        complete = self.path.read_bytes()
        self.path.write_bytes(complete + b'{"i":')
        self.assertEqual(resume(self.path, self.header, [self.row]), 1)
        self.assertEqual(self.path.read_bytes(), complete)
        with self.assertRaises(ValueError):
            resume(self.path, {**self.header, "n": 2}, [self.row])

    def test_binomial(self):
        self.assertAlmostEqual(binomial_p(1, 2), 0.9999)
        self.assertAlmostEqual(binomial_p(0, 4631) / 6.117671897894959e-21, 1.0)

    def test_weighting_and_partial_results(self):
        test = []
        for pairs in (1, 3):
            metrics = {
                "cd": 1.0,
                "f2": 0.75,
                "held": 0.25,
                "tb_n": pairs,
                "tb_sum": 100.0,
                "unseen_cd": None,
            }
            test.append(
                {
                    "native": metrics,
                    "bounded": {**metrics, **self.row["bounded"], "coverage": 90.0},
                }
            )
        result = summarize("pcn", [self.row], test)
        self.assertEqual(result["native_take_back_pct"], 50.0)
        self.assertIsNone(result["validation_binomial_p"])
        self.assertIsNone(result["passes_pointwise"])
        self.assertIsNone(result["native_unseen_cd"])
