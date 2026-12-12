window.PROJECT = {
  "hero": {
    "frames": 40,
    "initial": 15,
    "columns": 8,
    "rows": 5,
    "width": 400,
    "height": 250,
    "left": "media/native.webp",
    "right": "media/method.webp",
    "leftLabel": "AdaPoinTr",
    "rightLabel": "AdaPoinTr + CommitStream",
    "detail": "Follow the highlighted leg from frame 15 to frame 40. Pale blue predictions are editable. Orange points have been committed.",
    "alt": "Measured table completion and a magnified view of the selected leg.",
    "input": "media/input.webp",
    "inputLabel": "Incoming scan"
  },
  "gallery": [
    {
      "label": "Airplane",
      "model": "AdaPoinTr",
      "poster": "media/airplane.webp",
      "video": "media/airplane.mp4",
      "alt": "The incoming airplane scan, the native AdaPoinTr completion and the same model with CommitStream. Insets magnify the same region."
    },
    {
      "label": "Watercraft",
      "model": "PointAttN",
      "poster": "media/watercraft.webp",
      "video": "media/watercraft.mp4",
      "alt": "The incoming watercraft scan, the native PointAttN completion and the same model with CommitStream. Insets magnify the same region."
    },
    {
      "label": "Chair",
      "model": "PoinTr",
      "poster": "media/chair.webp",
      "video": "media/chair.mp4",
      "alt": "The incoming chair scan, the native PoinTr completion and the same model with CommitStream. Insets magnify the same region."
    },
    {
      "label": "Lamp",
      "model": "SnowflakeNet",
      "poster": "media/lamp.webp",
      "video": "media/lamp.mp4",
      "alt": "The incoming lamp scan, the native SnowflakeNet completion and the same model with CommitStream. Insets magnify the same region."
    },
    {
      "label": "Cabinet",
      "model": "AdaPoinTr",
      "poster": "media/cabinet.webp",
      "video": "media/cabinet.mp4",
      "alt": "The incoming cabinet scan, the native AdaPoinTr completion and the same model with CommitStream. Insets magnify the same region."
    },
    {
      "label": "Sofa",
      "model": "AdaPoinTr",
      "poster": "media/sofa.webp",
      "video": "media/sofa.mp4",
      "alt": "The incoming sofa scan, the native AdaPoinTr completion and the same model with CommitStream. Insets magnify the same region."
    }
  ],
  "scan": {
    "poster": "media/orbitscan.webp",
    "video": "media/orbitscan.mp4",
    "alt": "An OrbitScan camera traces a 40-frame orbit around each of eight objects. Newly observed surface points accumulate into a partial scan."
  },
  "results": [
    {
      "name": "PCN",
      "held0": 4.028467581165452,
      "held1": 35.67868297877866,
      "take0": 0.5501904778081463,
      "take1": 0.37977277123059444
    },
    {
      "name": "SnowflakeNet",
      "held0": 4.488697729931466,
      "held1": 41.517790677637386,
      "take0": 1.1179895426505986,
      "take1": 0.20392694936292344
    },
    {
      "name": "CRA-PCN",
      "held0": 6.640575281900547,
      "held1": 42.22133910639784,
      "take0": 1.0266215807430203,
      "take1": 0.19240066951847845
    },
    {
      "name": "PoinTr",
      "held0": 26.676971503720033,
      "held1": 44.97081504314751,
      "take0": 0.21188453447131947,
      "take1": 0.12033165563465241
    },
    {
      "name": "PointAttN",
      "held0": 3.8411024121279245,
      "held1": 42.59669177650988,
      "take0": 1.0620515669976716,
      "take1": 0.1412679664981326
    },
    {
      "name": "SeedFormer",
      "held0": 9.381546857253799,
      "held1": 42.31584228709055,
      "take0": 0.5122972630288875,
      "take1": 0.12457838861369164
    },
    {
      "name": "GeoFormer",
      "held0": 8.444340342565457,
      "held1": 45.41210067246905,
      "take0": 0.3581976881844314,
      "take1": 0.07033317830306907
    },
    {
      "name": "SVDFormer",
      "held0": 3.8944210381684217,
      "held1": 43.320743185656845,
      "take0": 0.7044241237900467,
      "take1": 0.10691096938763352
    },
    {
      "name": "SymmCompletion",
      "held0": 9.854060655314317,
      "held1": 43.61602079910641,
      "take0": 0.45474689516398753,
      "take1": 0.10220619573873732
    },
    {
      "name": "ODGNet",
      "held0": 11.135993941055714,
      "held1": 42.71343929712445,
      "take0": 0.4667970391350803,
      "take1": 0.0943950246260844
    },
    {
      "name": "AdaPoinTr",
      "held0": 5.820166090439645,
      "held1": 42.55667409129448,
      "take0": 1.7275029082109041,
      "take1": 0.11292377095113708
    },
    {
      "name": "P2C",
      "held0": 0.8803752114869976,
      "held1": 11.232199620239887,
      "take0": 7.57423839122736,
      "take1": 5.098939857994776
    },
    {
      "name": "Simba",
      "held0": 2.2978970135263443,
      "held1": 45.08988046679069,
      "take0": 0.29700894979144726,
      "take1": 0.13082992180754996
    }
  ],
  "resultLabels": {
    "held": "Held (%) ↑",
    "take": "Take-back (%) ↓"
  },
  "resources": [
    {
      "label": "Project page",
      "href": "https://robwonn.github.io/StreamingPCC/"
    },
    {
      "label": "GitHub code (access required)",
      "href": "https://github.com/RobWonn/StreamingPCC"
    },
    {
      "label": "Hugging Face · Dataset",
      "href": "https://huggingface.co/datasets/RobWonn/StreamingPCC-OrbitScan"
    },
    {
      "label": "Hugging Face · Weights (access required)",
      "href": "https://huggingface.co/RobWonn/StreamingPCC-Backbones"
    },
    {
      "label": "Results CSV",
      "href": "comparison.csv"
    }
  ],
  "dataName": "OrbitScan"
};
