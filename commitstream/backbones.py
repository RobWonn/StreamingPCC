from types import SimpleNamespace

import torch
from torch.nn.modules.utils import consume_prefix_in_state_dict_if_present

from .imports import repository

CATEGORIES = ("plane", "cabinet", "car", "chair", "lamp", "sofa", "table", "watercraft")


def checkpoints(name, path):
    if name == "p2c":
        return {cat: path / cat / "ckpt-best.pth" for cat in CATEGORIES}
    return {name: path}


def restore(net, path, name, device):
    state = torch.load(path, map_location="cpu", weights_only=True)
    state = state.get("model", state.get("base_model", state))
    consume_prefix_in_state_dict_if_present(state, "module.")
    if name in ("pointr", "adapointr") and any(k.startswith("encoder.") for k in state):
        names = {"encoder": "base_model"}
        if name == "pointr":
            names["decode_head"] = "foldingnet"
        mapped = {}
        for key, value in state.items():
            prefix, sep, rest = key.partition(".")
            if prefix != "update":
                mapped[names.get(prefix, prefix) + sep + rest] = value
        state = mapped
    net.load_state_dict(state)
    return net.to(device).eval()


def pointr(name):
    from easydict import EasyDict as Config

    if name == "pointr":
        from models.PoinTr import PoinTr

        return PoinTr(
            Config(
                NAME="PoinTr", num_pred=14336, num_query=224, knn_layer=1, trans_dim=384
            )
        )
    from models.AdaPoinTr import AdaPoinTr

    common = {"embed_dim": 384, "num_heads": 6, "k": 8, "n_group": 2, "mlp_ratio": 2.0}
    encoder = Config(
        **common,
        depth=6,
        block_style_list=["attn-graph"] + ["attn"] * 5,
        combine_style="concat",
    )
    decoder = Config(
        **common,
        depth=8,
        self_attn_block_style_list=["attn-graph"] + ["attn"] * 7,
        cross_attn_block_style_list=["attn-graph"] + ["attn"] * 7,
        self_attn_combine_style="concat",
        cross_attn_combine_style="concat",
    )
    return AdaPoinTr(
        Config(
            NAME="AdaPoinTr",
            num_query=512,
            num_points=16384,
            center_num=[512, 256],
            global_feature_dim=1024,
            encoder_type="graph",
            decoder_type="fc",
            encoder_config=encoder,
            decoder_config=decoder,
        )
    )


def pointattn(net, points):
    from pointnet2_ops import pointnet2_utils as ops

    x = points.transpose(1, 2).contiguous()
    features, coarse = net.encoder(x)
    xyz = torch.cat([x, coarse], dim=2)
    idx = ops.furthest_point_sample(xyz.transpose(1, 2).contiguous(), 512)
    fine, local = net.refine(None, ops.gather_operation(xyz, idx), features)
    dense, _ = net.refine1(local, fine, features)
    return dense.transpose(1, 2).contiguous()


def views(name, path, device):
    from config_pcn import cfg
    from models.SVDFormer import Model

    if name == "geoformer":
        from models.model_utils import PCViews
    else:
        from models.SVDFormer import PCViews

    net = restore(Model(cfg), path, name, device)
    renderer = PCViews(TRANS=-cfg.NETWORK.view_distance, RESOLUTION=224)
    if name == "geoformer":
        normalize = renderer.normalize_points_wo_scale

        def safe_colors(points):
            colors = normalize(points)
            constant = (points == points[:, :1]).all(2).all(1)
            replace = constant & ~torch.isfinite(colors).all(2).all(1)
            return torch.where(replace[:, None, None], 0.5, colors)

        renderer.normalize_points_wo_scale = safe_colors

    def predict(points):
        x = (points * 0.5).contiguous()
        image = (
            renderer.get_CCM(x)
            if name == "geoformer"
            else renderer.get_img(x).unsqueeze(1)
        )
        return net(x, image)[-1] / 0.5

    return predict


def build(name):
    if name in ("pointr", "adapointr"):
        return pointr(name)
    if name == "pcn":
        from models.pcn import PCN

        return PCN(num_dense=16384, latent_dim=1024, grid_size=4)
    if name == "snowflake":
        from models.model_completion import SnowflakeNet

        return SnowflakeNet(
            dim_feat=512,
            num_pc=256,
            num_p0=512,
            radius=1,
            bounding=True,
            up_factors=[1, 4, 8],
        )
    if name == "crapcn":
        from models.crapcn import CRAPCN

        return CRAPCN()
    if name == "pointattn":
        from models.PointAttN import Model

        return Model(SimpleNamespace(dataset="pcn"))
    if name == "seedformer":
        from model import seedformer_dim128

        return seedformer_dim128(up_factors=[1, 4, 8])
    if name == "p2c":
        from models.P2C import P2C

        return P2C(
            SimpleNamespace(
                num_group=64,
                group_size=32,
                mask_ratio=[20, 40, 4],
                feat_dim=1024,
                n_points=2048,
                shape_recon_weight=1,
                shape_matching_weight=1000,
                latent_weight=0.1,
                nbr_ratio=2.0,
                support=16,
                neighborhood_size=32,
                manifold_weight=0.01,
            )
        )

    from easydict import EasyDict as Config

    if name == "odgnet":
        from models.UpTrans import UpTrans

        return UpTrans(
            Config(
                num_pred=16384,
                num_seeds=1024,
                seed_fea=128,
                dim_feat=512,
                num_dicts=256,
                upscales=[1, 4, 4],
                l2_loss=0,
            )
        )
    symmetry = Config(up_factors="2, 8", include_input=False, coarse_up_factor=2)
    if name == "symm":
        from models.SymmCompletion import SymmCompletion

        return SymmCompletion(symmetry)
    if name == "simba":
        from importlib import import_module

        import_module("models.SymmGT")
        from models.Simba import Simba

        diffusion = Config(
            timesteps=100,
            beta_schedule="linear",
            linear_start=0.001,
            linear_end=0.05,
            parameterization="eps",
            training_mode="proxy_generation",
            ddim_num_steps=25,
            ddim_discretize="uniform",
            ddim_eta=0.0,
            ddim_clip_denoised=True,
            clip_denoised=True,
            v_posterior=0.0,
            cosine_s=0.008,
        )
        return Simba(
            Config(
                NAME="Simba",
                pretrain=None,
                base_model=Config(NAME="SymmGT", **symmetry),
                up_factors="2,2,4",
                include_input=False,
                coarse_up_factor=2,
                diffusion_cfg=diffusion,
            )
        )
    raise ValueError(name)


def load(name, repo, paths, device):
    root = repo.resolve() / {"seedformer": "codes", "geoformer": "src"}.get(name, "")
    with repository(root, name):
        if name == "p2c":
            nets = {
                cat: restore(build(name), path, name, device)
                for cat, path in paths.items()
            }
            return lambda x, cat: (
                nets["plane" if cat == "airplane" else cat](x * 0.5) / 0.5
            )
        if name in ("geoformer", "svdformer"):
            forward = views(name, paths[name], device)
            return lambda x, cat: forward(x)
        net = restore(build(name), paths[name], name, device)
    if name == "pointattn":
        return lambda x, cat: pointattn(net, x * 0.5) / 0.5
    if name in ("pointr", "adapointr"):
        return lambda x, cat: net(x)[-1]
    scale = 0.4 if name == "simba" else 0.5
    stage = 1 if name == "odgnet" else -1
    return lambda x, cat: net(x * scale)[stage] / scale
