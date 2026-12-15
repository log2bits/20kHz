# Rig labels

Scripts I use to check the rig labels in the measurement database and to try rig and DF
guessers before building them into the packer.

```bash
cd web && npm run wasm && cd ..
node tools/rig-labels/dump.mjs
cd tools/rig-labels && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python train.py HP
.venv/bin/python misses.py HP MLP
```

- `dump.mjs` writes the packed database's catalog and curves to `data/`.
- `labels.py` gives each measurement a rig class from the rig its site states.
- `train.py` scores guessers on people they never saw. It takes seconds by default. `--full`
  holds out one person at a time for a final number.
- `context.py` scores DF guesses the way the packer makes them: a curve alone, with its run's mix
  of rigs as the prior, and with other people's measurements of the product. `more_models.py`
  adds ResNet, InceptionTime, ROCKET and boosted trees to `train.py`'s models.
- `product_weights.py` fits how much other people's measurements of a product count against
  the guesser's odds, the way the packer adds them, and scores it held out by person.
- `misses.py` lists sites whose curves sit closer to another DF's rigs than their own, and the
  surest misses.
