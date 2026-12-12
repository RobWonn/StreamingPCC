<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/"><img src="docs/media/cover.png" width="100%" alt="CommitStream"></a>
</p>

<h3 align="center">Towards Reliable Streaming Point Cloud Completion:<br>A Benchmark and a Training-Free Commitment Operator</h3>

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/"><img src="docs/media/project.png" width="139" alt="Project page"></a>
  <a href="https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan"><img src="docs/media/dataset.png" width="139" alt="Hugging Face dataset"></a>
  <a href="https://huggingface.co/RobWonn/StreamingPCC-Backbones"><img src="docs/media/weights.png" width="139" alt="Hugging Face weights (access required)" title="Access required"></a>
  <img src="docs/media/arxiv.png" width="139" alt="arXiv (coming soon)">
</p>

**CommitStream** keeps reliable points fixed as a scan grows. A frozen backbone updates the rest of the shape at each frame without retraining.

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/#examples"><img src="docs/media/comparison.gif" width="100%" alt="A 40-frame scan with two synchronized completions. AdaPoinTr loses part of the enlarged table leg by frame 40. CommitStream preserves it in orange."></a>
  <sub>Watch the same table leg at frames 15 and 40. Orange points stay fixed. <a href="https://robwonn.github.io/StreamingPCC/#examples">Step through the replay →</a></sub>
</p>

<p align="center">
  <a href="#setup">Setup</a> &nbsp;·&nbsp;
  <a href="#data-and-weights">Data</a> &nbsp;·&nbsp;
  <a href="#run-experiment"><strong>Run experiment</strong></a> &nbsp;·&nbsp;
  <a href="#protocol">Protocol</a>
</p>

## Streaming comparisons

Across **4,663 clean test sequences**, all 13 backbones retain more correct geometry (Held) and retract fewer supported points (take-back). AdaPoinTr also reduces final-frame Chamfer distance (CD) by 1.5% with CommitStream.

| AdaPoinTr | Native | + CommitStream |
| :--- | ---: | ---: |
| Held ↑ | 5.82% | **42.56%** |
| Take-back ↓ | 1.73% | **0.11%** |
| CD ↓ | 7.27 | **7.16** |

[Compare all 13 backbones](https://robwonn.github.io/StreamingPCC/#results) · [How the operator works](https://robwonn.github.io/StreamingPCC/#method)

Select an object to compare its scan, native prediction and CommitStream output on the same timeline.

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/?example=table#examples"><img width="13%" src="docs/media/replays/table/object.webp" alt="Table · AdaPoinTr" title="Table · AdaPoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=airplane#examples"><img width="13%" src="docs/media/replays/airplane/object.webp" alt="Airplane · AdaPoinTr" title="Airplane · AdaPoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=watercraft#examples"><img width="13%" src="docs/media/replays/watercraft/object.webp" alt="Watercraft · PointAttN" title="Watercraft · PointAttN"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=chair#examples"><img width="13%" src="docs/media/replays/chair/object.webp" alt="Chair · PoinTr" title="Chair · PoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=lamp#examples"><img width="13%" src="docs/media/replays/lamp/object.webp" alt="Lamp · SnowflakeNet" title="Lamp · SnowflakeNet"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=cabinet#examples"><img width="13%" src="docs/media/replays/cabinet/object.webp" alt="Cabinet · AdaPoinTr" title="Cabinet · AdaPoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=sofa#examples"><img width="13%" src="docs/media/replays/sofa/object.webp" alt="Sofa · AdaPoinTr" title="Sofa · AdaPoinTr"></a>
</p>

<details>
<summary>View the original animations on GitHub</summary>

[Table · AdaPoinTr](docs/leg-replay.gif) · [Airplane · AdaPoinTr](docs/airplane.gif) · [Watercraft · PointAttN](docs/watercraft.gif) · [Chair · PoinTr](docs/chair.gif) · [Lamp · SnowflakeNet](docs/lamp.gif) · [Cabinet · AdaPoinTr](docs/cabinet.gif) · [Sofa · AdaPoinTr](docs/sofa.gif)

</details>

## OrbitScan

A camera circles each object over **40 frames**, adding a small patch of surface at each step. OrbitScan contains **30,936 sequences** across eight categories.

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/#scan"><img src="docs/orbitscan.gif" width="640" alt="The camera gathers a new orange patch at each step. Earlier observations appear in blue."></a>
</p>

## Setup

Install a CUDA-enabled PyTorch build for your hardware, the requirements below and the dependencies of the backbone you plan to run. Build the radius-search kernel on the target GPU.

```bash
python -m pip install -r requirements.txt
python -m commitstream.build
```

Follow [the backbone guide](BACKBONES.md) for the tested environment, source revisions and model setup. The full 13-model run also requires the official P2C and Simba weights. Set `NVCC` if the CUDA compiler is outside your search path.

## Data and weights

Download the public OrbitScan recipes and reconstruct the validation and test scans from your local ShapeNetCore v2 meshes. Use a separate Python 3.12 environment for the sampler. It checks the original point order for every object. The [dataset card](https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan) includes a 210 KiB recipe archive for trying the two validation and two test episodes below.

```bash
hf download RobWonn/StreamingPCC-OrbitScan --repo-type dataset --revision 25479f03df0baf52dd254a07f1d3bdcf9b6b04b5 --local-dir data \
  --include 'OrbitScan-v2/index-val.json' 'OrbitScan-v2/index-test.json' 'recipes/val-*.tar' 'recipes/test-*.tar' recipes-manifest.json restore.py mesh-requirements.txt
python3.12 -m venv .orbit-env
.orbit-env/bin/python -m pip install -r data/mesh-requirements.txt
.orbit-env/bin/python data/restore.py --data data --shapenet /path/to/ShapeNetCore.v2 --split val test
```

If you already have the ordered FedMEPC targets under `data/FedMEPC-MultiAgent-v2/complete/`, omit `--shapenet`.

Download the 11 fine-tuned backbones from the repository root. This step requires access to the [weights repository](https://huggingface.co/RobWonn/StreamingPCC-Backbones).

```bash
hf download RobWonn/StreamingPCC-Backbones --revision 72cda1400079802d7a779cdea5a5513771e31281 --include 'checkpoints/*.pth' SHA256SUMS --local-dir .
sha256sum -c SHA256SUMS
```

<details>
<summary>Expected directory structure and point ordering</summary>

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

Each episode provides `points`, `frame_sizes`, `vis_masks`, `category` and `gt_path`. Each ground-truth file provides `points` with shape `[16384, 3]`.

</details>

## Run experiment

Start with two validation and two test episodes on AdaPoinTr, then run the full comparison in a separate output directory.

```bash
python run_all.py --models adapointr --limit 2 --output runs/smoke
python run_all.py --output runs/full
```

The first command writes `runs/smoke/preview.csv`. The second runs all 13 backbones and writes `runs/full/comparison.csv`. Select individual backbones with `--models` or override paths with `--data`, `--repos` and `--checkpoints`. [View the results](https://robwonn.github.io/StreamingPCC/#results) to compare with the paper.

<details>
<summary>Replay saved predictions or evaluate on multiple GPUs</summary>

```bash
python -m commitstream.evaluate --model adapointr --data data --predictions predictions/adapointr --output runs/replay
python -m commitstream.report --models adapointr --output runs/replay
```

Store the float32 predictions as `val/00000.npy`, `test/00000.npy`, etc., under the prediction directory. Each file holds 40 frames of 16,384 points, or 2,048 for P2C. Episode numbering follows the zero-based order after shuffling each split with `numpy.random.RandomState(12345).shuffle`. For multiple GPUs, pass a common `--shards K` and distinct `--shard j` to each evaluator and aggregate after all shards finish.

</details>

<details>
<summary>Regenerate the main results from archived measurements</summary>

Download the [episode records](https://github.com/RobWonn/StreamingPCC/releases/tag/tables-v1) and run the reporter from the repository root.

```bash
tar -xzf CommitStream-tables-v1.tar.gz
python -m commitstream.report --output tables-v1/runs
```

</details>

## Protocol

<details>
<summary>Sampling, point commitment and metric definitions</summary>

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

</details>

## Attribution

[NOTICE](NOTICE) contains the OrbitScan attribution and license for the adapted portions. Obtain third-party models, checkpoints and data under their respective terms.
