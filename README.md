<h1>
  <a href="https://robwonn.github.io/StreamingPCC/"><picture>
    <source media="(max-width: 700px)" srcset=".github/readme/heading-small.png">
    <img width="100%" src=".github/readme/heading.png" alt="CommitStream">
  </picture></a>
</h1>

<p>
  <strong>Towards Reliable Streaming Point&nbsp;Cloud&nbsp;Completion:<br>
  A Benchmark and a Training-Free Commitment&nbsp;Operator</strong>
</p>

<p>
  <a href="https://robwonn.github.io/StreamingPCC/"><img src="docs/media/project.png" width="125" alt="Project page"></a>
  <a href="https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan#orbitscan"><img src="docs/media/dataset.png" width="125" alt="Hugging Face dataset"></a>
  <a href="https://huggingface.co/RobWonn/StreamingPCC-Backbones"><img src="docs/media/weights.png" width="125" alt="Hugging Face weights (access required)" title="Access required"></a>
  <picture><img src="docs/media/arxiv.png" width="125" alt="arXiv (coming soon)"></picture>
</p>

**CommitStream** keeps reliable points (orange) in place as the scan grows.

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/#examples"><picture>
    <source media="(max-width: 700px)" srcset=".github/readme/table-small.gif">
    <img width="100%" src=".github/readme/table.gif" alt="By frame 40, AdaPoinTr loses part of the table leg. It matches 384 of 533 reference points in the inset. With CommitStream it matches 532.">
  </picture></a><br>
  <sub>Each match is a reference point on the leg within 3 cm of a prediction. &nbsp; <a href="https://robwonn.github.io/StreamingPCC/#examples">Explore&nbsp;all&nbsp;10&nbsp;scans&nbsp;→</a></sub>
</p>

## Setup

Install PyTorch with CUDA and follow the [backbone setup guide](BACKBONES.md). From the repository root, install the core packages and build the radius-search kernel on the target GPU.

```bash
python -m pip install -r requirements.txt
python -m commitstream.build
```

If the CUDA compiler is outside your search path, set `NVCC` before building.

### Data and weights

For the AdaPoinTr example, restore scans from the public [OrbitScan recipes](https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan) and download the [fine-tuned checkpoint](https://huggingface.co/RobWonn/StreamingPCC-Backbones#run-adapointr). The weights require repository access.

<details>
<summary>Restore OrbitScan from ShapeNetCore v2</summary>

Use a separate Python 3.12 environment for the sampler. It verifies the original point order for each object. The [dataset card](https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan#try-four-scans) also offers a 210 KiB recipe archive for the four episodes in the example.

```bash
hf download RobWonn/StreamingPCC-OrbitScan \
  --repo-type dataset \
  --revision 25479f03df0baf52dd254a07f1d3bdcf9b6b04b5 \
  --local-dir data \
  --include 'OrbitScan-v2/index-val.json' \
  --include 'OrbitScan-v2/index-test.json' \
  --include 'recipes/val-*.tar' --include 'recipes/test-*.tar' \
  --include recipes-manifest.json --include restore.py \
  --include mesh-requirements.txt
python3.12 -m venv .orbit-env
.orbit-env/bin/python -m pip install -r data/mesh-requirements.txt
.orbit-env/bin/python data/restore.py --data data \
  --shapenet /path/to/ShapeNetCore.v2 --split val test
```

If you already have the ordered FedMEPC targets under `data/FedMEPC-MultiAgent-v2/complete/`, omit `--shapenet`.

</details>

<details>
<summary>Download and verify the 11 fine-tuned checkpoints</summary>

Run these commands from the repository root.

```bash
hf download RobWonn/StreamingPCC-Backbones \
  --revision 72cda1400079802d7a779cdea5a5513771e31281 \
  --include 'checkpoints/*.pth' --include SHA256SUMS --local-dir .
sha256sum -c SHA256SUMS
```

</details>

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

Run AdaPoinTr on two validation and two test episodes. This writes `runs/smoke/preview.csv`.

```bash
python run_all.py --models adapointr --limit 2 --output runs/smoke
```

To compare all 13 backbones, use the full dataset and the [official P2C and Simba weights](BACKBONES.md#layout). Results go to `runs/full/comparison.csv`.

```bash
python run_all.py --output runs/full
```

Use `--models` to select backbones or `--data`, `--repos` and `--checkpoints` to change the input paths.

<details>
<summary>Replay saved predictions or evaluate on multiple GPUs</summary>

```bash
python -m commitstream.evaluate --model adapointr --data data \
  --predictions predictions/adapointr --output runs/replay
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

## Results

Across **4,663 clean test sequences**, all 13 backbones retain more correct geometry over five frames (Held) and lose fewer supported points between frames (take-back). With **AdaPoinTr**, CommitStream also reduces final Chamfer distance (CD) by 1.5%.

| Metric | Native | + CommitStream |
| :--- | ---: | ---: |
| Held ↑ | 5.82% | **42.56%** |
| Take-back ↓ | 1.73% | **0.11%** |
| CD ↓ | 7.27 | **7.16** |

[Compare all 13 backbones](https://robwonn.github.io/StreamingPCC/#results) · [How the operator works](https://robwonn.github.io/StreamingPCC/#method)

### OrbitScan

OrbitScan contains **30,936 sequences** across eight object categories. Each frame adds a new patch of surface as the camera circles the object. Select one of these ten examples to compare both completions over 40 frames.

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/?example=table#examples"><img width="9%" src="docs/media/replays/table/object.webp" alt="Long table · AdaPoinTr" title="Long table · AdaPoinTr"></a><a href="https://robwonn.github.io/StreamingPCC/?example=sofa#examples"><img width="9%" src="docs/media/replays/sofa/object.webp" alt="Sofa · sofa corner · AdaPoinTr" title="Sofa · sofa corner · AdaPoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=lamp-3#examples"><img width="9%" src="docs/media/replays/lamp-3/object.webp" alt="Lamp · lampshade rim · AdaPoinTr" title="Lamp · lampshade rim · AdaPoinTr"></a><a href="https://robwonn.github.io/StreamingPCC/?example=s2-3#examples"><img width="9%" src="docs/media/replays/s2-3/object.webp" alt="Round table · sloping table base · PointAttN" title="Round table · sloping table base · PointAttN"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=airplane#examples"><img width="9%" src="docs/media/replays/airplane/object.webp" alt="Airplane · wingtip · AdaPoinTr" title="Airplane · wingtip · AdaPoinTr"></a><a href="https://robwonn.github.io/StreamingPCC/?example=s1-1#examples"><img width="9%" src="docs/media/replays/s1-1/object.webp" alt="Chair · chair leg · AdaPoinTr" title="Chair · chair leg · AdaPoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=boat-2#examples"><img width="9%" src="docs/media/replays/boat-2/object.webp" alt="Watercraft · AdaPoinTr" title="Watercraft · AdaPoinTr"></a><a href="https://robwonn.github.io/StreamingPCC/?example=car#examples"><img width="9%" src="docs/media/replays/car/object.webp" alt="Car · rear corner · AdaPoinTr" title="Car · rear corner · AdaPoinTr"></a>
  <a href="https://robwonn.github.io/StreamingPCC/?example=s2-1#examples"><img width="9%" src="docs/media/replays/s2-1/object.webp" alt="Chandelier · curved arm · AdaPoinTr" title="Chandelier · curved arm · AdaPoinTr"></a><a href="https://robwonn.github.io/StreamingPCC/?example=chair-3#examples"><img width="9%" src="docs/media/replays/chair-3/object.webp" alt="Armchair · side panel · AdaPoinTr" title="Armchair · side panel · AdaPoinTr"></a>
</p>

<details>
<summary>OrbitScan animation</summary>

The newest patch is orange. Previous observations are blue.

<p align="center">
  <a href="https://robwonn.github.io/StreamingPCC/#scan"><img src="docs/orbitscan.gif" width="640" alt="The camera gathers a new orange patch at each step. Earlier observations appear in blue."></a>
</p>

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

See [NOTICE](NOTICE) for OrbitScan attribution and the license covering the adapted material. Third-party models, checkpoints and data have their own terms.
