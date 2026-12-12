<a href="https://robwonn.github.io/StreamingPCC/"><img src="docs/media/cover.png" alt="CommitStream: Towards Reliable Streaming Point Cloud Completion: A Benchmark and a Training-Free Commitment Operator" width="100%"></a>

# CommitStream

**Towards Reliable Streaming Point Cloud Completion: A Benchmark and a Training-Free Commitment Operator**

A table leg can appear in one completion and disappear in the next. CommitStream preserves supported geometry as a frozen model updates its prediction from a growing scan.

[**Project page**](https://robwonn.github.io/StreamingPCC/) · [**Hugging Face · Dataset**](https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan) · [**Hugging Face · Weights**](https://huggingface.co/RobWonn/StreamingPCC-Backbones) (access required) · **arXiv** (coming soon)

[Visual comparisons](#streaming-comparisons) · [OrbitScan acquisition](#orbitscan) · [Run experiment](#run-experiment)

---

## Streaming comparisons

<a href="https://robwonn.github.io/StreamingPCC/"><img src="docs/leg-replay.gif" alt="Table-leg completion over 40 frames, comparing AdaPoinTr with and without CommitStream" width="100%"></a>

<sub>Follow the highlighted table leg as new scans arrive. On the <a href="https://robwonn.github.io/StreamingPCC/">project page</a> both views share one timeline, with play/pause, frame stepping and a frame counter.</sub>

| Airplane · AdaPoinTr | Watercraft · PointAttN |
| :---: | :---: |
| [![Airplane scan and streaming completions](docs/media/airplane.webp)](docs/airplane.gif) | [![Watercraft scan and streaming completions](docs/media/watercraft.webp)](docs/watercraft.gif) |
| **Chair · PoinTr** | **Lamp · SnowflakeNet** |
| [![Chair scan and streaming completions](docs/media/chair.webp)](docs/chair.gif) | [![Lamp scan and streaming completions](docs/media/lamp.webp)](docs/lamp.gif) |
| **Cabinet · AdaPoinTr** | **Sofa · AdaPoinTr** |
| [![Cabinet scan and streaming completions](docs/media/cabinet.webp)](docs/cabinet.gif) | [![Sofa scan and streaming completions](docs/media/sofa.webp)](docs/sofa.gif) |

---

## OrbitScan

A narrow-view camera circles each object over 40 frames. Each view adds a small patch of surface to the cumulative scan. OrbitScan contains 30,936 sequences across eight object categories.

<img src="docs/orbitscan.gif" alt="A moving camera accumulates eight objects’ partial point clouds over 40 frames" width="100%">

- **OrbitScan recipes** · [OrbitScan](https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan)
- **Main results across 13 backbones** · [`reference/comparison.csv`](reference/comparison.csv)

---

## Setup

Install a CUDA-enabled PyTorch build for your hardware, the requirements below and the dependencies of the backbone you plan to run. Build the radius-search kernel on the target GPU.

```bash
python -m pip install -r requirements.txt
python -m commitstream.build
```

Set `NVCC` if the CUDA compiler is outside your search path. The tested environment and source revisions are listed in [BACKBONES.md](BACKBONES.md).

## Data and weights

Download the public OrbitScan recipes and reconstruct the validation and test scans from your local ShapeNetCore v2 meshes. Use a separate Python 3.12 environment for the sampler. It checks the original point order for every object. The [dataset card](https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan) includes a 210 KiB recipe archive for trying the two validation and two test episodes below.

```bash
hf download RobWonn/StreamingPCC-OrbitScan --repo-type dataset --revision 25479f03df0baf52dd254a07f1d3bdcf9b6b04b5 --local-dir data \
  --include 'OrbitScan-v2/index-val.json' 'OrbitScan-v2/index-test.json' 'recipes/val-*.tar' 'recipes/test-*.tar' recipes-manifest.json restore.py mesh-requirements.txt
python3.12 -m venv .orbit-env
.orbit-env/bin/python -m pip install -r data/mesh-requirements.txt
.orbit-env/bin/python data/restore.py --data data --shapenet /path/to/ShapeNetCore.v2 --split val test
```

If you already have the ordered FedMEPC targets under `data/FedMEPC-MultiAgent-v2/complete/`, omit `--shapenet`. Download the 11 fine-tuned evaluation weights from the repository root.

```bash
hf download RobWonn/StreamingPCC-Backbones --revision 72cda1400079802d7a779cdea5a5513771e31281 --include 'checkpoints/*.pth' SHA256SUMS --local-dir .
sha256sum -c SHA256SUMS
```

```text
data/
  OrbitScan-v2/
    index-val.json
    index-test.json
    episodes-val/<category>/<object>.npz
    episodes-test/<category>/<object>.npz
  FedMEPC-MultiAgent-v2/<gt_path>
checkpoints/<model>.pth
third_party/<backbone>/
```

Each episode provides `points`, `frame_sizes`, `vis_masks`, `category` and `gt_path`. Each ground-truth file provides `points` with shape `[16384, 3]`. For all 13 models, add the two official zero-shot weights and prepare the source trees following [BACKBONES.md](BACKBONES.md).

## Run experiment

Start with two validation and two test episodes on AdaPoinTr, then run the full comparison in a separate output directory.

```bash
python run_all.py --models adapointr --limit 2 --output runs/smoke
python run_all.py --output runs/full
```

The first command writes `runs/smoke/preview.csv`. The second runs all 13 backbones and writes `runs/full/comparison.csv`. Select individual backbones with `--models` or override paths with `--data`, `--repos` and `--checkpoints`. The paper's full results are in [reference/comparison.csv](reference/comparison.csv).

To rerun the streaming policy and metrics from saved native predictions:

```bash
python -m commitstream.evaluate --model adapointr --data data --predictions predictions/adapointr --output runs/replay
python -m commitstream.report --models adapointr --output runs/replay
```

Store the float32 predictions as `val/00000.npy`, `test/00000.npy`, etc., under the prediction directory. Each file holds 40 frames of 16,384 points, or 2,048 for P2C. Episode numbering follows the zero-based order after shuffling each split with `numpy.random.RandomState(12345).shuffle`. For multiple GPUs, pass a common `--shards K` and distinct `--shard j` to each evaluator and aggregate after all shards finish.

To regenerate the main table from the archived episode measurements, download the archive from the [results release](https://github.com/RobWonn/StreamingPCC/releases/tag/tables-v1) and run:

```bash
tar -xzf CommitStream-tables-v1.tar.gz
python -m commitstream.report --output tables-v1/runs
```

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

The validation statistic is the lower binomial tail at episode risk 0.01, evaluated separately for each fixed policy and backbone at level 0.05. It is a retrospective, pointwise diagnostic. The splits were inspected during development. Test shares 35 object identifiers with training and three with validation. Excluding both sets and retaining the first episode per remaining object leaves 4,621 test objects. No simultaneous or independent post-selection guarantee is claimed.

On these clean synthetic episodes, observations lie on the target. The supported path is therefore within the error radius by construction, and the count constraint caps the remaining fraction at 1%. Zero episode violations can coexist with errors among extrapolations. This bound does not extend to noisy observations.

## Attribution

[NOTICE](NOTICE) contains the OrbitScan attribution and license for the adapted portions. Obtain third-party models, checkpoints and data under their respective terms.


---

<sub><b>CommitStream</b> · <a href="https://robwonn.github.io/StreamingPCC/">Project page</a> · <a href="https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan">Data</a> · <a href="https://huggingface.co/RobWonn/StreamingPCC-Backbones">Weights</a> · <a href="reference/comparison.csv">Results table</a></sub>
