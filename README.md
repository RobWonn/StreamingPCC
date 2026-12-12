# CommitStream

CommitStream maintains an append-only set of 3D points across a sequence of partial observations. This repository evaluates the fixed `bounded-v1` policy against native predictions for 13 backbones on OrbitScan-v2 and reproduces the four AdaPoinTr variants in Table 3.

![A table leg predicted at frame 15 partly disappears in later AdaPoinTr outputs. CommitStream retains the orange committed points as the scan advances to frame 40.](docs/leg-replay.gif)

[Table 1](reference/comparison.csv) · [Table 3](reference/table3.csv) · [Checkpoint and split hashes](reference/checkpoints.json) · [Backbone setup](BACKBONES.md)

Both tables were regenerated from archived episode records. The release includes inference, streaming, evaluation and aggregation. Data, checkpoints, third-party model code, training and cluster tools are excluded.

## Try the operator

Run commands from the repository root. Install a PyTorch build suitable for your hardware and the remaining requirements. The example and CPU tests work without checkpoints or benchmark data.

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

```python
import torch
from commitstream.operator import CommitStream

stream = CommitStream(seed=0)
observed = torch.tensor([[0.0, 0.0, 0.0]])
predicted = torch.tensor([[0.004, 0.0, 0.0], [0.2, 0.0, 0.0]])
for _ in range(2):
    output = stream.step(predicted, observed)
print(output.shape, stream.bank.shape)
```

The example emits two points and commits one on the second frame. Start a new stream for each episode. Pass the current native prediction and **all observations so far** as float32 tensors of shape `[N, 3]` on one device. The bank represents the state after the update. The output combines the previous bank with current predictions farther than 15 mm from that bank. Empty observation prefixes produce empty outputs. The operator has no access to ground truth or visibility masks.

For full runs, build the optional radius search kernel on the target GPU. Set `NVCC` if the compiler is outside your search path. Rebuild for a different GPU architecture. Without the shared library, the evaluator uses a slower chunked PyTorch implementation.

```bash
python -m commitstream.build
python -m unittest discover -s tests -v
```

## Prepare the data

Use the original OrbitScan-v2 indices and the matching FedMEPC-MultiAgent-v2 ground truth. The root passed to `--data` contains both directories.

```text
data/
  OrbitScan-v2/
    index-val.json
    index-test.json
    episodes-val/<category>/<object>.npz
    episodes-test/<category>/<object>.npz
  FedMEPC-MultiAgent-v2/
    <gt_path>
```

Each index has an `episodes` array. Entries contain `path` relative to `OrbitScan-v2` and `category`. Validation has 4,631 episodes and test has 4,663. Even a short run reads the complete index. Each episode file contains the following arrays in the original coordinate system.

| Key | Content |
| --- | --- |
| `points` | Concatenated observations in frame order, shape `[N, 3]` |
| `frame_sizes` | 40 integer counts that sum to N |
| `vis_masks` | Ground-truth visibility, uint8 `[40, 2048]` packed with NumPy's default bit order |
| `category`, `gt_path` | Scalar strings for the category and relative target file |

Each target file has a `points` array of shape `[16384, 3]`. The mask columns refer to that exact point ordering. Distances use the dataset scale, with 0.01 corresponding to 1 cm.

## Run the main experiment

Follow [the backbone setup](BACKBONES.md) for source trees and weights. The runner isolates each model in its own process. Start with a small run, then use a separate output directory for the complete experiment.

```bash
python run_all.py --models pcn adapointr --limit 2 --output runs/smoke
python run_all.py --output runs/full
```

For a single model with custom paths, use the evaluator and reporter directly.

```bash
python -m commitstream.evaluate --model pcn --data data \
  --repo third_party/PCN-PyTorch --weights checkpoints/pcn.pth --output runs/pcn
python -m commitstream.report --models pcn --output runs/pcn
```

To evaluate saved native predictions, replace the model source and checkpoint with `--predictions`. The directory contains `val/00000.npy`, `test/00000.npy` and subsequent files. Each file holds float32 predictions in benchmark coordinates with shape `[40, 16384, 3]`, or `[40, 2048, 3]` for P2C. File numbers are zero-based positions **after** independently shuffling each index with `numpy.random.RandomState(12345).shuffle`. Keep the cache immutable and use the same resolved directory for all shards. The header identifies the cache by a hash of its path.

```bash
python -m commitstream.evaluate --model adapointr --predictions predictions/adapointr \
  --data data --limit 2 --output runs/replay
python -m commitstream.report --models adapointr --partial --output runs/replay
```

- The default device is CUDA. CPU replay is available with `--device cpu`. Third-party backbones generally require CUDA.
- The default evaluates both splits. Use `--split val` or `--split test` to run them separately. For parallel evaluation, run one process per GPU with the same `--shards K` and a distinct `--shard j` from 0 to K − 1. Each worker handles indices with `i % K == j`.
- Each worker writes one JSONL file per split under `<output>/<model>/`. Repeat the command to resume. Use one writer per shard and a fresh output directory when changing inputs, settings or code.
- The reporter checks episode coverage, duplicate paths, split indices and run metadata. Run it after both splits finish. Complete runs produce `comparison.csv`. Use `--partial` for a `preview.csv` with both splits represented. Incomplete runs leave the validation decision blank.
- The reference runs used default PyTorch kernels. Different GPUs and parallel reductions can change predictions. For GeoFormer and SVDFormer in particular, `--deterministic` requests deterministic PyTorch operations and warns about unsupported operations. Exact replay is easiest from saved predictions.

## Reproduce Table 3

Run the four admission variants on the AdaPoinTr test split with the same weights and repository layout as Table 1.

```bash
python run_all.py --ablation --output runs/full
```

To replay cached AdaPoinTr predictions, use the same shuffled `test/*.npy` files described above.

```bash
python -m commitstream.evaluate --ablation --model adapointr \
  --data data --predictions predictions/adapointr --output runs/replay
python -m commitstream.report --ablation --output runs/replay
```

The evaluator reads or generates each episode's raw predictions once. All variants start with empty state and the same sampling seed. They share the support threshold, the 416-point in-band limit and the 420-point total limit per update.

| CSV variant | Paper row | In-band consensus (C) | Bounded extrapolation (E) |
| --- | --- | --- | --- |
| `support` | Support | Off | Off |
| `support_c` | Support + C | On | Off |
| `support_e` | Support + E | Off | On |
| `full` | Full (C + E) | On | On |

C extends direct support to points less than 15 mm from observations when they match all three previous raw predictions. E permits matches at least 15 mm from observations, up to 1% of the committed set. E still requires all three matches when C is off. The default `CommitStream()` enables both. For example, `CommitStream(in_band_consensus=False, extrapolation=True)` runs Support + E.

Each output directory keeps Table 3 shards under `ablation/adapointr/` and the four summary rows in `table3.csv`. A quick check with `python run_all.py --ablation --limit 2 --output runs/check` writes `table3-preview.csv`. With the two separate commands, pair `--limit` with `--partial` on the reporter. Use a fresh directory for full runs. For multiple GPUs, pass `--shards K --shard j` to each evaluator and run the reporter once after all workers finish.

Compare the full run with [reference/table3.csv](reference/table3.csv). Each row covers 4,663 test episodes, including 4,653 with unseen targets. Take-back pools valid frame pairs. The `full` row uses the same policy and metrics as the AdaPoinTr row of Table 1. The ablation uses fixed thresholds and requires no validation pass.

## Protocol

The evaluator seeds sampling with the shuffled episode index. It samples 2,048 points from each cumulative prefix without replacement, repeating short inputs. All 40 inputs are prepared before batch-size-one inference. Native and CommitStream share these predictions. The streaming operator uses a separate generator seeded with the same index.

After frame 1, at most 416 new points per frame enter through observation support. A point qualifies within `−0.010 ln(0.45)` of observations, or within 15 mm if it matches **each** of the three previous raw predictions within `−0.020 ln(0.45)`. Consistent candidates outside the 15 mm band are ranked by their worst match. At most 420 points enter per update, with at most 16,380 commitments over 39 updates. For cumulative supported and extrapolated counts S and U, the policy enforces `99 U ≤ S` at every update.

| Report field | Definition |
| --- | --- |
| `held_pct` ↑ | F-score at 2 cm for points within 2 mm of each of the previous four outputs, against the complete target. Average over frames 5–40, counting empty windows as zero, then over episodes. |
| `take_back_pct` ↓ | Fraction of previous points lost beyond 3 cm in the current output, among those within 4 cm of current observations and 3 cm of ground truth. Average over all frame pairs with a nonempty denominator. |
| `cd` ↓ and `f2` ↑ | Final bidirectional mean Euclidean Chamfer distance × 1,000 and F-score at 2 cm as a fraction. Both arms add all observations after keeping up to 16,384 predicted points farthest from observations. |
| `unseen_cd` ↓ | Final mean distance from never-visible targets to the augmented output × 1,000. The reference excludes 10 test episodes with no unseen targets. |
| `coverage_pct` ↑ | Percentage of ever-visible targets within 3 cm of the final bank. |
| `val_violations`, `test_violations` | Episodes in which **more than 1%** of committed points fall farther than 15 mm from ground truth at any update. |
| `extrapolated_error_pct` | Percentage of all extrapolated commitments farther than 15 mm from ground truth, pooled over test episodes. |

The validation statistic is the lower binomial tail at episode risk 0.01, evaluated separately for each fixed policy and backbone at level 0.05. It is a retrospective, pointwise diagnostic. The splits were inspected during development and three object identifiers occur in both splits. No simultaneous or independent post-selection guarantee is claimed.

On these clean synthetic episodes, observations lie on the target. The supported path is therefore within the error radius by construction, and the count constraint caps the remaining fraction at 1%. Zero episode violations can coexist with errors among extrapolations. This bound does not extend to noisy observations.

## Attribution

[NOTICE](NOTICE) contains the OrbitScan attribution and license for the adapted portions. Obtain third-party models, checkpoints and data under their respective terms.
