import torch

from .neighbors import distances, near
from .operator import CAPACITY, RADIUS, CommitStream
from .protocol import ABLATIONS


def accuracy(prediction, observations, gt, ever):
    if len(prediction) > CAPACITY:
        keep = distances(prediction, observations).topk(CAPACITY).indices
        prediction = prediction[keep]
    full = torch.cat((observations, prediction))
    a, b = distances(full, gt), distances(gt, full)
    p = (a < 0.02).float().mean().item()
    r = (b < 0.02).float().mean().item()
    return {
        "cd": 500 * (a.mean() + b.mean()).item(),
        "f2": 2 * p * r / (p + r) if p + r else 0.0,
        "unseen_cd": 1000 * b[~ever].mean().item() if (~ever).any() else None,
    }


def metrics(outputs, obs, ends, gt, ever):
    first = next(t for t, end in enumerate(ends) if end)
    held, rates = [], []
    prev_dgt = None
    for t in range(first, len(outputs)):
        current = outputs[t]
        dgt = near(current, gt, 0.030)
        if t > first:
            prev = outputs[t - 1]
            supported = near(prev, obs[: ends[t]], 0.040) < 0.040
            confirmed = supported & (prev_dgt < 0.030)
            removed = near(prev, current, 0.030) > 0.030
            rates.append(torch.stack([(removed & confirmed).sum(), confirmed.sum()]))
        prev_dgt = dgt
        if t < first + 4:
            continue
        persistent = torch.ones(len(current), device=gt.device, dtype=torch.bool)
        for previous in outputs[t - 4 : t]:
            persistent &= near(current, previous, 0.002) < 0.002
        subset = current[persistent]
        if not len(subset):
            continue
        precision = (dgt[persistent] < 0.020).float().mean()
        recall = (near(gt, subset, 0.020) < 0.020).float().mean()
        held.append(200 * precision * recall / (precision + recall).clamp_min(1e-12))
    counts = torch.stack(rates).cpu().tolist() if rates else []
    tb = [100 * r / n for r, n in counts if n]
    return dict(
        **accuracy(outputs[-1], obs, gt, ever),
        held=torch.stack(held).sum().item() / (len(outputs) - 4) if held else 0.0,
        tb_sum=sum(tb),
        tb_n=len(tb),
    )


def risk(bank, sizes, extras, gt):
    # Every earlier state is a prefix of the final bank.
    errors = (near(bank, gt, RADIUS) > RADIUS).long()
    cumulative = torch.cat((errors.new_zeros(1), errors.cumsum(0)))
    count = errors.new_tensor(sizes)
    bad = cumulative[count]
    extra_bad = cumulative[count] - cumulative[count - errors.new_tensor(extras)]
    return {
        "viol": int((100 * bad > count).any()),
        "peak_error": (bad / count.clamp_min(1)).max().item(),
        "size": len(bank),
        "extrapolated": sum(extras),
        "extrapolated_bad": int(extra_bad.sum()),
    }


def evaluate_stream(stream, raw, obs, ends, gt, ever, test):
    sizes, extras, outputs = [], [], []
    for prediction, end in zip(raw, ends):
        output = stream.step(prediction, obs[:end])
        sizes.append(len(stream.bank))
        extras.append(stream.last_extra)
        if test:
            outputs.append(output)
    bounded = risk(stream.bank, sizes, extras, gt)
    if test:
        bounded["coverage"] = (
            100 * (near(gt[ever], stream.bank, 0.03) < 0.03).float().mean().item()
        )
        bounded.update(metrics(outputs, obs, ends, gt, ever))
    return bounded


@torch.inference_mode()
def evaluate_episode(raw, obs, ends, gt, ever, seed, test):
    bounded = evaluate_stream(CommitStream(seed), raw, obs, ends, gt, ever, test)
    row = {"bounded": bounded}
    if test:
        row["native"] = metrics(raw, obs, ends, gt, ever)
    return row


@torch.inference_mode()
def evaluate_ablation(raw, obs, ends, gt, ever, seed):
    row = {}
    for name, (consensus, extra) in ABLATIONS.items():
        stream = CommitStream(seed, in_band_consensus=consensus, extrapolation=extra)
        row[name] = evaluate_stream(stream, raw, obs, ends, gt, ever, True)
    return row
