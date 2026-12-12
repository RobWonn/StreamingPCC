MODELS = {
    "pcn": "PCN",
    "snowflake": "SnowflakeNet",
    "crapcn": "CRA-PCN",
    "pointr": "PoinTr",
    "pointattn": "PointAttN",
    "seedformer": "SeedFormer",
    "geoformer": "GeoFormer",
    "svdformer": "SVDFormer",
    "symm": "SymmCompletion",
    "odgnet": "ODGNet",
    "adapointr": "AdaPoinTr",
    "p2c": "P2C",
    "simba": "Simba",
}
COUNTS = {"val": 4631, "test": 4663}
VERSION = "bounded-v1"
ABLATIONS = {
    "support": (False, False),
    "support_c": (True, False),
    "support_e": (False, True),
    "full": (True, True),
}
