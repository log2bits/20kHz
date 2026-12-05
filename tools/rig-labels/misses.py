"""Where a guesser picks the wrong DF, and whether the label or the guess looks wrong.

Rigs that share a DF count as one here. For each site, every curve is compared to other
people's curves of the same product on each DF's rigs. A site whose curves sit closer to
another DF's rigs than their own is worth a look, as is a sure miss that sits closer to the
guess. Run train.py first.

    python misses.py [IEM|HP] [model] [how many sure misses to list]
"""
import collections
import os
import sys

import numpy as np

from labels import CLASS_DFS, CLASSES, DATA, curves, frequencies, label, measurements, person, product, sites, site, url
from train import by_df

SURE = 0.9
LEVEL_BAND = (frequencies > 300) & (frequencies < 1000)
COMPARED_BAND = (frequencies > 1000) & (frequencies < 10000)
MIN_CURVES = 5


def leveled(curve):
    return curve - curve[LEVEL_BAND].mean()


def main():
    kind_name = sys.argv[1] if len(sys.argv) > 1 else 'HP'
    model = sys.argv[2] if len(sys.argv) > 2 else 'MLP'
    listed = int(sys.argv[3]) if len(sys.argv) > 3 else 20
    classes = CLASSES[kind_name]
    chosen = np.load(os.path.join(DATA, f'chosen_{kind_name}.npy'))
    probabilities = np.load(os.path.join(DATA, f'held_out_{kind_name}_{model}.npy'))
    targets = np.array([classes.index(name) for name in label[chosen]])
    df_probabilities, df_targets = by_df(probabilities, targets, classes)
    fields = sorted(set(CLASS_DFS[name] for name in classes))
    guesses = df_probabilities.argmax(1)
    sureness = df_probabilities.max(1)
    df_of = {index: CLASS_DFS[label[index]] for index in chosen}

    curves_on = collections.defaultdict(list)
    for index in chosen:
        curves_on[(product[index], df_of[index])].append(index)

    def gaps(index):
        """Distance from this curve to other people's average curve of the product, per DF."""
        found = {}
        for name in fields:
            others = [other for other in curves_on.get((product[index], name), []) if person[other] != person[index]]
            if others:
                average = np.mean([leveled(curves[other]) for other in others], 0)
                found[name] = np.sqrt(np.mean((leveled(curves[index]) - average)[COMPARED_BAND] ** 2))
        return found

    closest = collections.defaultdict(collections.Counter)
    for index in chosen:
        found = gaps(index)
        if df_of[index] in found and len(found) > 1:
            closest[(sites[site[index]]['name'], url[index], df_of[index])][min(found, key=found.get)] += 1
    print(f'== {kind_name}: curves closer to the rigs of another DF than their own, on products others measured')
    for (name, address, own), counts in sorted(closest.items(), key=lambda item: item[1][item[0][2]] / sum(item[1].values())):
        total = sum(counts.values())
        if total >= MIN_CURVES:
            print(f'  {1 - counts[own] / total:4.0%} of {total:4d}  {name[:24]:24s} {address[:55]:55s} labeled {own}')

    sure_misses = [position for position in np.argsort(-sureness) if guesses[position] != df_targets[position] and sureness[position] >= SURE]
    verdicts = collections.Counter()
    for position in sure_misses:
        found = gaps(chosen[position])
        own, guessed = df_of[chosen[position]], fields[guesses[position]]
        verdicts['no one else measured it on both' if own not in found or guessed not in found else
                 'closer to the guess' if found[guessed] < found[own] else 'closer to its label'] += 1
    print(f'== {len(sure_misses)} misses at {SURE:.0%} sure or more, of {len(chosen)}: {dict(verdicts)}')
    for position in sure_misses[:listed]:
        index = chosen[position]
        print(f'  {sureness[position]:.3f} {measurements["label"][index][:36]:36s} {sites[site[index]]["name"][:22]:22s} '
              f'{df_of[index]} -> {fields[guesses[position]]}  {measurements["url"][index]}')


if __name__ == '__main__':
    main()
