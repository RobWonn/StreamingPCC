import ctypes as ct
from functools import lru_cache
from pathlib import Path

import torch

LIBRARY = Path(__file__).with_name("neighbors_cuda.so")


@lru_cache(None)
def _kernel():
    function = ct.CDLL(str(LIBRARY)).nearest
    ptr = ct.c_void_p
    function.argtypes = [ptr, ptr, ct.c_int, ct.c_int, ct.c_float, ptr, ptr, ptr, ptr]
    function.restype = ct.c_int
    return function


def distances(x, y, chunk=4096):
    return torch.cat([torch.cdist(part, y).min(1).values for part in x.split(chunk)])


def near(x, y, radius):
    if x.device != y.device or x.dtype != torch.float32 or y.dtype != torch.float32:
        raise ValueError("Expected float32 clouds on the same device")
    if x.ndim != 2 or y.ndim != 2 or x.shape[1] != 3 or y.shape[1] != 3 or radius <= 0:
        raise ValueError("Expected [N, 3] clouds and a positive radius")
    if not len(x) or not len(y):
        return x.new_full((len(x),), torch.inf)
    if not x.is_cuda or not LIBRARY.is_file():
        d = torch.cat(
            [
                torch.cdist(chunk, y, compute_mode="donot_use_mm_for_euclid_dist").amin(
                    1
                )
                for chunk in x.split(1024)
            ]
        )
        return d.masked_fill(d > radius, torch.inf)
    x, y = x.contiguous(), y.contiguous()
    with torch.cuda.device(x.device):
        head = x.new_empty(65536, dtype=torch.int32)
        links = head.new_empty(len(y))
        out = x.new_empty(len(x))
        error = _kernel()(
            x.data_ptr(),
            y.data_ptr(),
            len(x),
            len(y),
            radius,
            head.data_ptr(),
            links.data_ptr(),
            out.data_ptr(),
            torch.cuda.current_stream().cuda_stream,
        )
    if error:
        raise RuntimeError(f"CUDA nearest-neighbor error {error}")
    return out
