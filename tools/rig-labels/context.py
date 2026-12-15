"""Scores DF guessing the way the packer uses it, on people the models never saw: each curve's
own guess, then that guess with other people's measurements of the same product, then pooled
over the rest of the site's curves. Every kind's choice is between two DFs, so each step works
on the log odds of the second.

    python context.py [IEM|HP] [model]
"""
import collections
import json
import os
import sys
import time

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold

import labels
from labels import CLASSES, DATA, curves, frequencies, label, labeled, person, product, site

FOLDS = 5
# Each kind's two DFs, as catalog indexes, and the DF each class takes off.
DF_PAIRS = {'IEM': (0, 1), 'HP': (3, 2)}
CLASS_DF = {'711-type': 0, '5128 IEM': 1, 'clone 711 + KB50xx': 3, 'clone 711 + KB006x': 3, '43AG': 3, '5128': 2}
CATEGORY = {'IEM': 'iem', 'HP': 'headphones'}
COMPARED = (frequencies >= 100) & (frequencies <= 10000)
# Site pooling: how many curves' worth of belief the site's mix starts with, split evenly.
POOL_PSEUDO_CURVES = 2.0
POOL_ROUNDS = 30

fields = {index: np.array(field['values']) for index, field in enumerate(json.load(open(os.path.join(DATA, 'fields.json'))))}
conversion_by = {}
for conversion in json.load(open(os.path.join(DATA, 'conversions.json'))):
    entry = conversion.get('entry', conversion)
    conversion_by[(entry['category'], entry['from'])] = np.array(conversion['points']['values'])


def compensated(rows, df, kind_name):
    """Curves with a DF off and its rig conversion on, so every rig reads like a 5128."""
    conversion = conversion_by.get((CATEGORY[kind_name], df), 0)
    return rows - fields[df] + conversion


def consensus_gaps(chosen, df_of, train_mask, kind_name):
    """Per curve, how much closer it sits to other people's measurements of the same product
    read through the second DF than through the first, in dB RMS, and how many people those
    measurements came from. Only measurements in `train_mask` are references."""
    first, second = DF_PAIRS[kind_name]
    as_first = compensated(curves[chosen], first, kind_name)
    as_second = compensated(curves[chosen], second, kind_name)
    truth = np.array([compensated(curves[index], df_of[n], kind_name) for n, index in enumerate(chosen)])
    by_product = collections.defaultdict(list)
    for n, index in enumerate(chosen):
        if train_mask[n]:
            by_product[product[index]].append(n)
    gaps = np.zeros(len(chosen))
    people = np.zeros(len(chosen))
    for n, index in enumerate(chosen):
        others = [m for m in by_product.get(product[index], []) if person[chosen[m]] != person[index]]
        if not others:
            continue
        references = truth[others] - truth[others][:, COMPARED].mean(1, keepdims=True)
        reference = np.median(references, axis=0)
        distance = []
        for candidate in (as_first[n], as_second[n]):
            gap = candidate - reference
            gap = gap - gap[COMPARED].mean()
            distance.append(np.sqrt(np.mean(gap[COMPARED] ** 2)))
        gaps[n] = distance[0] - distance[1]
        people[n] = len({person[chosen[m]] for m in others})
    return gaps, people


def pooled(log_odds, groups, pseudo_curves=POOL_PSEUDO_CURVES):
    """Each group's curves share a mix of the two DFs, learned from them. A curve keeps its own
    evidence and gains its group's mix as a prior, so a lone odd curve in a big site bends to it
    unless its own evidence is strong."""
    result = log_odds.copy()
    for group in np.unique(groups):
        members = groups == group
        own = log_odds[members]
        share = 0.5
        for _ in range(POOL_ROUNDS):
            prior = np.log(share / (1 - share))
            posterior = 1 / (1 + np.exp(-(own + prior)))
            share = (posterior.sum() + pseudo_curves / 2) / (len(own) + pseudo_curves)
        result[members] = own + np.log(share / (1 - share))
    return result


def geometric_pooled(log_odds, groups):
    """The mean of each group's log odds, as the packer pools one measurer's model on a site."""
    result = log_odds.copy()
    for group in np.unique(groups):
        members = groups == group
        result[members] = log_odds[members].mean()
    return result


# A guess the packer keeps on its own, as log odds of 0.7.
SURE_LOG_ODDS = np.log(0.7 / 0.3)


def packer_now(log_odds, same_rig, sites):
    """What the packer does: the curve's same-rig group's pooled odds when they're sure enough,
    or else the whole run's (here, the site's)."""
    group_odds = geometric_pooled(log_odds, same_rig)
    site_odds = geometric_pooled(log_odds, sites)
    return np.where(np.abs(group_odds) >= SURE_LOG_ODDS, group_odds, site_odds)


def report(name, log_odds, truth, people):
    said = log_odds > 0
    right = said == truth
    per_person = np.mean([right[people == who].mean() for who in np.unique(people)])
    surest = np.argsort(-np.abs(log_odds))
    running = np.cumsum(right[surest]) / np.arange(1, len(right) + 1)

    def answered(aim):
        good = np.where(running >= aim)[0]
        return (good.max() + 1) / len(right) if len(good) else 0

    precision = (said & truth).sum() / max(said.sum(), 1)
    print(f'  {name:36s} right {right.mean():6.1%}  per person {per_person:6.1%}  second DF recall {right[truth].mean():5.1%} '
          f'precision {precision:5.1%}  answers at 99% right {answered(0.99):4.0%}, 99.5% {answered(0.995):4.0%}', flush=True)
    return right


def shape_log_odds(kind_name, chosen, people, model_name, fits):
    """Held-out log odds of the second DF from the curve alone."""
    import train
    classes = CLASSES[kind_name]
    targets = np.array([classes.index(name) for name in label[chosen]])
    features = {'shape': train.shape_features(curves[chosen]), 'curve': train.leveled_curves(curves[chosen])}
    feature, fit = fits[model_name]
    folds = list(StratifiedGroupKFold(FOLDS, shuffle=True, random_state=0).split(chosen, targets, people))
    probabilities = np.zeros((len(chosen), len(classes)))
    for train_rows, test_rows in folds:
        probabilities[test_rows] = fit(features[feature][train_rows], targets[train_rows],
                                       train.balanced_weights(targets[train_rows], people[train_rows]), features[feature][test_rows])
    second = DF_PAIRS[kind_name][1]
    in_second = np.array([CLASS_DF[name] == second for name in classes])
    share = np.clip(probabilities[:, in_second].sum(1), 1e-6, 1 - 1e-6)
    return np.log(share / (1 - share)), folds


def with_product_log_odds(kind_name, chosen, own, folds):
    """The curve's own odds and its product's other measurements, weighed by a small model
    held out by the same folds."""
    df_of = np.array([CLASS_DF[name] for name in label[chosen]])
    truth = df_of == DF_PAIRS[kind_name][1]
    gaps = np.zeros(len(chosen))
    references = np.zeros(len(chosen))
    for train_rows, test_rows in folds:
        mask = np.zeros(len(chosen), bool)
        mask[train_rows] = True
        fold_gaps, fold_people = consensus_gaps(chosen, df_of, mask, kind_name)
        gaps[test_rows], references[test_rows] = fold_gaps[test_rows], fold_people[test_rows]
    has = references > 0
    stacked_inputs = np.column_stack([own, gaps, gaps * np.log1p(references), has])
    combined = np.zeros(len(chosen))
    for train_rows, test_rows in folds:
        stage = LogisticRegression(C=1.0, max_iter=2000, class_weight='balanced').fit(stacked_inputs[train_rows], truth[train_rows])
        combined[test_rows] = stage.decision_function(stacked_inputs[test_rows])
    return combined, gaps, references


def main():
    import train
    arguments = sys.argv[1:]
    kinds = [word for word in arguments if word in CLASSES] or list(CLASSES)
    import more_models
    fits = more_models.models(4, True)
    wanted = [word.lower() for word in arguments if word not in CLASSES]
    for kind_name in kinds:
        chosen = labeled(kind_name)
        truth = np.array([CLASS_DF[name] for name in label[chosen]]) == DF_PAIRS[kind_name][1]
        people = person[chosen]
        groups = site[chosen]
        families = np.array([labels.products[product[index]].get('family', -product[index] - 1) for index in chosen])
        same_rig = np.array([f'{site[index]}|{person[index]}|{family}' for index, family in zip(chosen, families)])
        for model_name in fits:
            if wanted and not any(word in model_name.lower() for word in wanted):
                continue
            started = time.time()
            own, folds = shape_log_odds(kind_name, chosen, people, model_name, more_models.models(len(CLASSES[kind_name]), True))
            print(f'== {kind_name}: {len(chosen)} curves, {len(set(people))} people, {truth.mean():.1%} second DF, {model_name} ({time.time() - started:.0f}s)')
            combined, gaps, references = with_product_log_odds(kind_name, chosen, own, folds)
            print(f'  {(references > 0).mean():.0%} of curves have another person\'s measurement of the product')
            report('curve alone', own, truth, people)
            report('curve alone, packer now', packer_now(own, same_rig, groups), truth, people)
            report('curve alone, site mean', geometric_pooled(own, groups), truth, people)
            report('same-rig group, site mix prior', pooled(geometric_pooled(own, same_rig), groups), truth, people)
            report('curve alone, site mix prior', pooled(own, groups), truth, people)
            report('with product', combined, truth, people)
            report('with product, site mix prior', pooled(combined, groups), truth, people)
            np.save(os.path.join(DATA, f'context_{kind_name}_{model_name.split()[0]}.npy'), np.column_stack([chosen, own, gaps, references, combined]))


if __name__ == '__main__':
    main()
