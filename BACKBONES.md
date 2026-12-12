# Backbone setup

The operator and cached-prediction evaluator need only [the core requirements](requirements.txt). For online inference, obtain the source trees and final evaluation checkpoints separately. Only use trusted repositories. The adapters import their Python code and load tensor weights with strict key checks.

## Layout

Place each checkout under `third_party/` using the repository basename in the table. For example, PCN uses `third_party/PCN-PyTorch/models/pcn.py`. The PoinTr pair shares `third_party/PoinTr/`. Keep the original directory structure, including SeedFormer's `codes/` and GeoFormer's `src/`.

| Model key | Source lineage | Tested revision | Evaluation weights |
| --- | --- | --- | --- |
| `pcn` | qinglew/PCN-PyTorch | `3b3d1ce97d92` | Epoch 4 |
| `snowflake` | AllenXiangX/SnowflakeNet | `0880ba1e1bf1` | Epoch 3 |
| `crapcn` | EasyRy/CRA-PCN | `e87d11a51343` | Epoch 3 |
| `pointr` | yuxumin/PoinTr | Adapted tree | Epoch 4 |
| `pointattn` | ohhhyeahhh/PointAttN | `a855bdb810a3` | Epoch 4 |
| `seedformer` | hrzhou2/seedformer | `869791c240da` | Epoch 4 |
| `geoformer` | Jinpeng-Yu/GeoFormer | `9e0649d21115` | Epoch 4 |
| `svdformer` | czvvd/SVDFormer_PointSea | `25bd30c55724` | Epoch 4 |
| `symm` | HKUST-SAIL/SymmCompletion | `2b516ed3b4b5` | Epoch 4 |
| `odgnet` | corecai163/ODGNet | `032bca98f89c` | Epoch 3 |
| `adapointr` | yuxumin/PoinTr | Adapted tree | Epoch 4 |
| `p2c` | CuiRuikai/Partial2Complete | `87a72a2f4a0f` | Zero-shot, 3D-EPN |
| `simba` | I2-Multimedia-Lab/Simba | `91d3228e0737` | Zero-shot, stage 2 PCN |

The 11 fine-tuned checkpoints use the OrbitScan training distribution. Generic pretrained weights change the comparison. [The manifest](reference/checkpoints.json) records the exact checkpoint hashes, training steps and index hashes used for the reference table.

- Save each single checkpoint as `checkpoints/<model_key>.pth`. The adapter accepts plain state dictionaries and the `model` and `base_model` checkpoint containers.
- P2C expects `checkpoints/p2c/<category>/ckpt-best.pth` for plane, cabinet, car, chair, lamp, sofa, table and watercraft. The evaluator maps airplane to plane.
- Simba uses the final stage 2 checkpoint with 25 DDIM steps. GeoFormer uses neutral color 0.5 for degenerate inputs when normalization produces nonfinite colors.
- PoinTr and AdaPoinTr were tested with an adapted implementation using PyTorch3D nearest neighbors. The adapter maps control checkpoint keys to the backbone and excludes the unused update head. The adapted tree is not bundled. Compatibility with a stock checkout is unverified. Saved predictions provide an independent route to evaluate both methods.

Override the three roots through `python run_all.py --repos PATH --checkpoints PATH --data PATH`. Individual evaluations accept arbitrary repository and checkpoint paths.

## Tested environment

The release checks used Linux, Python 3.8.19, NumPy 1.24.4, PyTorch 2.4.1 with CUDA 12.1, torchvision 0.19.1, and an RTX 4090. The optional search kernel was compiled with nvcc 12.4. The following packages were present for backbone inference. Install only the dependencies of the chosen model and build GPU extensions for the active PyTorch and CUDA versions.

| Component | Tested versions |
| --- | --- |
| Model utilities | easydict 1.13, einops 0.8.0, timm 0.4.5, scipy 1.10.1, tqdm 4.66.5 |
| Point operations | pointnet2-ops 3.0.0, pytorch3d 0.7.9 |
| Simba | mamba-ssm 2.2.2, causal-conv1d 1.4.0, transformers 4.34.1 |

Some Simba extension builds need the CUDA driver library loaded before Python. On Linux, if the extension reports an unresolved CUDA driver symbol, try prefixing the command with `LD_PRELOAD=libcuda.so.1`.

The adapters bypass training-only loss imports. The main experiment performs no training or model selection. Each baseline retains its own license.
