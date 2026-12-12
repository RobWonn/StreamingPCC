import unittest

import torch

from commitstream.metrics import metrics, risk
from commitstream.neighbors import LIBRARY, near
from commitstream.operator import BAND_LIMIT, CommitStream


def cloud(*xs):
    return torch.tensor([[x, 0.0, 0.0] for x in xs], dtype=torch.float32)


class StreamTests(unittest.TestCase):
    def test_empty_prefix_and_update_order(self):
        stream = CommitStream()
        x = cloud(0, 0.2)
        self.assertEqual(len(stream.step(x, x[:0])), 0)
        self.assertEqual(len(stream.bank), 0)
        self.assertTrue(torch.equal(stream.step(x, x[:1]), x))
        self.assertTrue(torch.equal(stream.bank, x[:1]))
        self.assertTrue(
            torch.equal(stream.step(cloud(0.005, 0.3), x[:1]), cloud(0, 0.3))
        )
        with self.assertRaises(ValueError):
            stream.step(x, x[:0])

    def test_consensus_and_budget(self):
        for supported in [98, 99]:
            stream = CommitStream()
            x = cloud(*([0] * supported), 0.2)
            for t in range(4):
                stream.step(x, x[:1])
                if t < 3:
                    self.assertEqual(stream.extrapolated, 0)
            self.assertEqual(stream.extrapolated, supported // 99)
            self.assertLessEqual(100 * stream.extrapolated, len(stream.bank))

    def test_band_requires_three_previous_predictions(self):
        stream = CommitStream()
        for _ in range(3):
            stream.step(cloud(0.012), cloud(0))
            self.assertEqual(len(stream.bank), 0)
        stream.step(cloud(0.012), cloud(0))
        self.assertTrue(torch.equal(stream.bank, cloud(0.012)))

    def test_sampling_and_append_only_state(self):
        x = torch.linspace(0.0, 0.006, 600)[:, None].expand(-1, 3).contiguous() / 2
        banks = []
        for _ in range(2):
            stream = CommitStream(seed=17)
            stream.step(x, x)
            stream.step(x, x)
            self.assertEqual(len(stream.bank), BAND_LIMIT)
            banks.append(stream.bank.clone())
            stream.step(x + 1, torch.cat([x, x + 1]))
            self.assertTrue(torch.equal(stream.bank[:BAND_LIMIT], banks[-1]))
        self.assertTrue(torch.equal(*banks))

    def test_horizon(self):
        stream = CommitStream()
        for _ in range(40):
            stream.step(cloud(0), cloud(0))
        with self.assertRaises(ValueError):
            stream.step(cloud(0), cloud(0))

    def test_radius(self):
        x = cloud(-0.02, 0.005, 0.1)
        y = cloud(-0.018, 0.0)
        torch.testing.assert_close(
            near(x, y, 0.01), torch.tensor([0.002, 0.005, torch.inf])
        )
        self.assertTrue(near(x, y[:0], 0.01).isinf().all())

    @unittest.skipUnless(
        torch.cuda.is_available() and LIBRARY.is_file(), "CUDA kernel unavailable"
    )
    def test_cuda_radius(self):
        g = torch.Generator().manual_seed(3)
        x = torch.randn(321, 3, generator=g) * 0.05
        y = torch.randn(611, 3, generator=g) * 0.05
        for r in (0.002, 0.015, 0.04):
            torch.testing.assert_close(near(x.cuda(), y.cuda(), r).cpu(), near(x, y, r))

    def test_strict_risk_on_every_prefix(self):
        bank = cloud(0.02, *([0] * 99))
        self.assertEqual(risk(bank, [0, 100], [0, 0], cloud(0))["viol"], 0)
        self.assertEqual(risk(bank, [99, 100], [0, 0], cloud(0))["viol"], 1)
        self.assertEqual(
            risk(bank.flip(0), [99, 100], [0, 1], cloud(0))["extrapolated_bad"], 1
        )

    def test_temporal_windows(self):
        x = cloud(0)
        ever = torch.tensor([True])
        result = metrics([x] * 5, x, [1] * 5, x, ever)
        self.assertEqual(
            (result["held"], result["tb_n"], result["tb_sum"]), (100.0, 4, 0.0)
        )
        self.assertIsNone(result["unseen_cd"])
        outputs = [x, cloud(0.1), x, x, x, x]
        result = metrics(outputs, x, [1] * 6, x, ever)
        self.assertEqual(
            (result["held"], result["tb_n"], result["tb_sum"]), (0.0, 4, 100.0)
        )
