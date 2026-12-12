import sys
from contextlib import contextmanager
from types import ModuleType

import torch


class TrainingLoss(torch.nn.Module):
    def forward(self, *args, **kwargs):
        raise RuntimeError("Training losses are unavailable during evaluation")


class Chamfer3D(torch.nn.Module):
    def forward(self, x, y):
        distances = ((x.unsqueeze(2) - y.unsqueeze(1)) ** 2).sum(-1)
        a, i = distances.min(2)
        b, j = distances.min(1)
        return a, b, i.int(), j.int()


def module(name, path=None, **kwargs):
    mod = ModuleType(name)
    mod.__dict__.update(kwargs)
    if path is not None:
        mod.__path__ = [str(path)]
    sys.modules[name] = mod
    return mod


@contextmanager
def repository(root, name):
    names = {
        "models",
        "model",
        "utils",
        "extensions",
        "datasets",
        "tools",
        "metrics",
        "config_pcn",
    }

    def local(key):
        return key.split(".")[0] in names or key == "torchvision.models.utils"

    if not (root / "models").is_dir():
        raise FileNotFoundError(root / "models")
    original = sys.path[:]
    saved = {k: sys.modules.pop(k) for k in list(sys.modules) if local(k)}
    try:
        if name not in ("pcn", "p2c"):
            from pointnet2_ops import pointnet2_utils as ops
        sys.path.insert(0, str(root))
        module("models", root / "models")
        module("extensions", root / "extensions")
        module(
            "extensions.chamfer_dist",
            ChamferDistanceL1=TrainingLoss,
            ChamferDistanceL2=TrainingLoss,
        )
        if name in ("symm", "simba"):
            module("extensions.Pointnet2", root)
            module("extensions.Pointnet2.pointnet2", root)
            sys.modules["extensions.Pointnet2.pointnet2.pointnet2_utils"] = ops
        if name == "simba":
            module("utils", root / "utils")
        if name == "p2c":
            module("extensions.pointops", root)
            module(
                "extensions.pointops.functions",
                pointops=module("extensions.pointops.functions.pointops"),
            )
        if name == "pointattn":
            module("utils", root / "utils")
            module("utils.model_utils", calc_cd=TrainingLoss)
            module(
                "utils.mm3d_pn2",
                furthest_point_sample=ops.furthest_point_sample,
                gather_points=ops.gather_operation,
            )
        if name in ("svdformer", "geoformer"):
            for key in ("metrics", "metrics.CD", "metrics.CD.chamfer3D"):
                module(key, root)
            module("metrics.CD.chamfer3D.dist_chamfer_3D", chamfer_3DDist=Chamfer3D)
            module(
                "torchvision.models.utils",
                load_state_dict_from_url=torch.hub.load_state_dict_from_url,
            )
        yield
    finally:
        sys.path[:] = original
        for key in list(sys.modules):
            if local(key):
                del sys.modules[key]
        sys.modules.update(saved)
