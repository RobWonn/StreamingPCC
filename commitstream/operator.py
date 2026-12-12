import math
from collections import deque

import torch

from .neighbors import near

FRAMES = 40
CAPACITY = 16384
RADIUS = 0.015
SUPPORT = -0.010 * math.log(0.45)
CONSENSUS = -0.020 * math.log(0.45)
STEP = CAPACITY // (FRAMES - 1)
BAND_LIMIT = STEP - 4


class CommitStream:
    def __init__(self, seed=0, *, in_band_consensus=True, extrapolation=True):
        self.seed = seed
        self.in_band_consensus = in_band_consensus
        self.extrapolation = extrapolation
        self.frame = 0
        self.previous = deque(maxlen=3)
        self.bank = None
        self.extrapolated = 0

    @torch.inference_mode()
    def step(self, prediction, observations):
        if self.frame >= FRAMES:
            raise ValueError("Start a new stream after 40 frames")
        for points in (prediction, observations):
            if (
                points.ndim != 2
                or points.shape[1] != 3
                or points.dtype != torch.float32
            ):
                raise ValueError("Expected a float32 point cloud of shape [N, 3]")
        if self.bank is None:
            self.bank = prediction.new_empty((0, 3))
            self.rng = torch.Generator(device=prediction.device).manual_seed(self.seed)
        if (
            prediction.device != observations.device
            or prediction.device != self.bank.device
        ):
            raise ValueError("Use one device for the entire stream")
        if not len(observations) and self.previous:
            raise ValueError("Expected cumulative observations")

        ranks = torch.randperm(
            len(prediction), generator=self.rng, device=prediction.device
        )
        self.frame += 1
        self.last_extra = 0
        if not len(observations):
            return prediction[:0]

        novel = near(prediction, self.bank, RADIUS) > RADIUS
        output = torch.cat((self.bank, prediction[novel]))
        if self.frame > 1:
            support = near(prediction, observations, 0.020)
            worst = torch.full_like(support, torch.inf)
            if (self.in_band_consensus or self.extrapolation) and len(
                self.previous
            ) == 3:
                worst = torch.stack(
                    [near(prediction, p, 0.017) for p in self.previous]
                ).amax(0)
            consistent = worst < CONSENSUS
            band = support < SUPPORT
            if self.in_band_consensus:
                band |= consistent & (support < RADIUS)
            selected = torch.where(novel & band)[0]
            if len(selected) > BAND_LIMIT:
                selected = selected[
                    ranks[selected].topk(BAND_LIMIT, largest=False).indices
                ]

            # U <= floor(S / 99) keeps U / (S + U) at most 1%.
            safe = len(self.bank) - self.extrapolated + len(selected)
            available = min(safe // 99 - self.extrapolated, STEP - len(selected))
            if self.extrapolation and available > 0:
                candidates = torch.where(novel & consistent & (support >= RADIUS))[0]
                self.last_extra = min(len(candidates), available)
                if self.last_extra:
                    chosen = (
                        worst[candidates].topk(self.last_extra, largest=False).indices
                    )
                    selected = torch.cat((selected, candidates[chosen]))
                    self.extrapolated += self.last_extra
            self.bank = torch.cat((self.bank, prediction[selected]))
        self.previous.append(prediction.clone())
        return output
