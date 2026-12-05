"""Scores rig guessers on people they never saw, and saves each curve's held-out guess for misses.py.

By default it holds out 5 groups of people and trains each network once, which takes seconds.
--full holds out one person at a time and averages 3 training runs, for a final number.

    python train.py [IEM|HP] [--full] [model name words...]
"""
import os
import sys
import time

import numpy as np
import torch
import torch.nn as nn
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import LeaveOneGroupOut, StratifiedGroupKFold
from sklearn.preprocessing import StandardScaler

from labels import CLASS_DFS, CLASSES, DATA, curves, labeled, person

DEVICE = 'cuda' if torch.cuda.is_available() else 'cpu'
FAST_FOLDS = 5
SMOOTHING = np.ones(5) / 5
BATCH = 256


def shape_features(rows):
    """What the shipped guesser reads: the smoothed shape every other point, and its slopes."""
    smoothed = np.array([np.convolve(row, SMOOTHING, mode='same') for row in rows])[:, ::2]
    smoothed -= smoothed.mean(1, keepdims=True)
    return np.hstack([smoothed, np.diff(smoothed, axis=1)]).astype(np.float32)


def leveled_curves(rows):
    return (rows - rows.mean(1, keepdims=True)).astype(np.float32)


def balanced_weights(targets, people):
    """Every class counts the same, and so does every person within a class."""
    per_person = {}
    for target, who in zip(targets, people):
        per_person[(target, who)] = per_person.get((target, who), 0) + 1
    people_per_class = {}
    for target, _ in per_person:
        people_per_class[target] = people_per_class.get(target, 0) + 1
    weights = np.array([1 / (per_person[(target, who)] * people_per_class[target]) for target, who in zip(targets, people)])
    return weights / weights.mean()


class Mlp(nn.Module):
    def __init__(self, inputs, classes, hidden):
        super().__init__()
        self.body = nn.Sequential(nn.Linear(inputs, hidden), nn.Tanh(), nn.Linear(hidden, classes))

    def forward(self, batch):
        return self.body(batch)


class Cnn(nn.Module):
    def __init__(self, inputs, classes):
        super().__init__()
        self.body = nn.Sequential(nn.Conv1d(1, 16, 9, padding=4), nn.GELU(), nn.MaxPool1d(2),
                                  nn.Conv1d(16, 32, 9, padding=4), nn.GELU(), nn.MaxPool1d(2),
                                  nn.Conv1d(32, 64, 9, padding=4), nn.GELU(), nn.MaxPool1d(2),
                                  nn.Flatten(), nn.Dropout(0.3), nn.Linear(64 * (inputs // 8), 64), nn.GELU(), nn.Linear(64, classes))

    def forward(self, batch):
        return self.body(batch.unsqueeze(1))


def torch_fit(make, train_inputs, train_targets, weights, test_inputs, runs, epochs, learning_rate=2e-3, weight_decay=1e-3):
    scaler = StandardScaler().fit(train_inputs)
    train = torch.tensor(scaler.transform(train_inputs), dtype=torch.float32, device=DEVICE)
    test = torch.tensor(scaler.transform(test_inputs), dtype=torch.float32, device=DEVICE)
    targets = torch.tensor(train_targets, device=DEVICE)
    weights = torch.tensor(weights, dtype=torch.float32, device=DEVICE)
    total = 0
    for run in range(runs):
        torch.manual_seed(run)
        model = make(train.shape[1]).to(DEVICE)
        optimizer = torch.optim.AdamW(model.parameters(), lr=learning_rate, weight_decay=weight_decay)
        for _ in range(epochs):
            model.train()
            order = torch.randperm(len(train), device=DEVICE)
            for start in range(0, len(train), BATCH):
                batch = order[start:start + BATCH]
                loss = (nn.functional.cross_entropy(model(train[batch]), targets[batch], reduction='none') * weights[batch]).mean()
                optimizer.zero_grad()
                loss.backward()
                optimizer.step()
        model.eval()
        with torch.no_grad():
            total = total + torch.softmax(model(test), 1).cpu().numpy()
    return total / runs


def logistic_fit(train_inputs, train_targets, weights, test_inputs):
    scaler = StandardScaler().fit(train_inputs)
    model = LogisticRegression(C=0.05, max_iter=3000).fit(scaler.transform(train_inputs), train_targets, sample_weight=weights)
    return model.predict_proba(scaler.transform(test_inputs))


def models(class_count, full):
    runs, epochs = (3, 40) if full else (1, 15)
    return {
        'logistic regression': ('shape', logistic_fit),
        'MLP 32 tanh': ('shape', lambda *data: torch_fit(lambda inputs: Mlp(inputs, class_count, 32), *data, runs=runs, epochs=epochs)),
        'CNN': ('curve', lambda *data: torch_fit(lambda inputs: Cnn(inputs, class_count), *data, runs=runs, epochs=epochs)),
    }


def coverage_at(probabilities, right, aim):
    """The share of curves it can answer while keeping this share of its answers right, surest first."""
    order = np.argsort(-probabilities.max(1))
    running = np.cumsum(right[order]) / np.arange(1, len(order) + 1)
    good = np.where(running >= aim)[0]
    return (good.max() + 1) / len(order) if len(good) else 0.0


def by_df(probabilities, targets, classes):
    """Class probabilities summed per DF, and each curve's DF, since some rigs share a DF."""
    fields = sorted(set(CLASS_DFS[name] for name in classes))
    columns = [[index for index, name in enumerate(classes) if CLASS_DFS[name] == field] for field in fields]
    return np.stack([probabilities[:, column].sum(1) for column in columns], 1), np.array([fields.index(CLASS_DFS[classes[target]]) for target in targets])


def main():
    arguments = sys.argv[1:]
    full = '--full' in arguments
    kinds = [word for word in arguments if word in CLASSES] or list(CLASSES)
    wanted = [word.lower() for word in arguments if word not in CLASSES and word != '--full']
    for kind_name in kinds:
        classes = CLASSES[kind_name]
        chosen = labeled(kind_name)
        targets = np.array([classes.index(name) for name in __import__('labels').label[chosen]])
        people = person[chosen]
        features = {'shape': shape_features(curves[chosen]), 'curve': leveled_curves(curves[chosen])}
        splitter = LeaveOneGroupOut() if full else StratifiedGroupKFold(FAST_FOLDS, shuffle=True, random_state=0)
        folds = list(splitter.split(chosen, targets, people))
        print(f'== {kind_name}: {len(chosen)} curves, {len(set(people))} people, {len(folds)} folds, classes {classes}', flush=True)
        np.save(os.path.join(DATA, f'chosen_{kind_name}.npy'), chosen)
        for name, (feature, fit) in models(len(classes), full).items():
            if wanted and not any(word in name.lower() for word in wanted):
                continue
            started = time.time()
            probabilities = np.zeros((len(chosen), len(classes)))
            for train, test in folds:
                if len(set(targets[train])) < len(classes):
                    continue
                probabilities[test] = fit(features[feature][train], targets[train], balanced_weights(targets[train], people[train]), features[feature][test])
            np.save(os.path.join(DATA, f'held_out_{kind_name}_{name.split()[0]}.npy'), probabilities)
            right = probabilities.argmax(1) == targets
            recall = ' '.join(f'{right[targets == index].mean():.0%}' for index in range(len(classes)))
            df_probabilities, df_targets = by_df(probabilities, targets, classes)
            df_right = df_probabilities.argmax(1) == df_targets
            print(f'  {name:20s} {time.time() - started:6.1f}s  rig right {right.mean():.1%} ({recall})  DF right {df_right.mean():.1%}, '
                  f'answers at 95% right {coverage_at(df_probabilities, df_right, 0.95):.0%}, at 99% {coverage_at(df_probabilities, df_right, 0.99):.0%}', flush=True)


if __name__ == '__main__':
    main()
