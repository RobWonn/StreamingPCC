import os
import subprocess

import torch

from .neighbors import LIBRARY


def main():
    major, minor = torch.cuda.get_device_capability()
    source = LIBRARY.with_name("neighbors.cu")
    subprocess.run(
        [
            os.environ.get("NVCC", "nvcc"),
            "-O3",
            f"-arch=sm_{major}{minor}",
            "-Xcompiler",
            "-fPIC",
            "--shared",
            str(source),
            "-o",
            str(LIBRARY),
        ],
        check=True,
    )


if __name__ == "__main__":
    main()
