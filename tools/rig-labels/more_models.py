"""More per-curve guessers to try against train.py's, from the time series classification
literature: a ResNet and an InceptionTime-style network, random convolution features
(ROCKET-style) with a linear model on top, gradient boosted trees, and a bigger MLP."""
import numpy as np
import torch
import torch.nn as nn
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

import train
from train import DEVICE, torch_fit

ROCKET_KERNELS = 2000
ROCKET_LENGTH = 9


class MlpDeep(nn.Module):
    def __init__(self, inputs, classes, hidden=128):
        super().__init__()
        self.body = nn.Sequential(nn.Linear(inputs, hidden), nn.GELU(), nn.Dropout(0.2), nn.Linear(hidden, hidden), nn.GELU(),
                                  nn.Dropout(0.2), nn.Linear(hidden, classes))

    def forward(self, batch):
        return self.body(batch)


class ResidualBlock(nn.Module):
    def __init__(self, inputs, outputs):
        super().__init__()
        self.body = nn.Sequential(nn.Conv1d(inputs, outputs, 7, padding=3), nn.BatchNorm1d(outputs), nn.ReLU(),
                                  nn.Conv1d(outputs, outputs, 5, padding=2), nn.BatchNorm1d(outputs), nn.ReLU(),
                                  nn.Conv1d(outputs, outputs, 3, padding=1), nn.BatchNorm1d(outputs))
        self.shortcut = nn.Sequential(nn.Conv1d(inputs, outputs, 1), nn.BatchNorm1d(outputs))

    def forward(self, batch):
        return torch.relu(self.body(batch) + self.shortcut(batch))


class ResNet(nn.Module):
    """Wang et al.'s ResNet for time series, smaller."""

    def __init__(self, inputs, classes, width=32):
        super().__init__()
        self.blocks = nn.Sequential(ResidualBlock(1, width), ResidualBlock(width, 2 * width), ResidualBlock(2 * width, 2 * width))
        self.head = nn.Linear(2 * width, classes)

    def forward(self, batch):
        return self.head(self.blocks(batch.unsqueeze(1)).mean(2))


class InceptionModule(nn.Module):
    def __init__(self, inputs, filters=16):
        super().__init__()
        self.bottleneck = nn.Conv1d(inputs, filters, 1) if inputs > 1 else nn.Identity()
        width = filters if inputs > 1 else 1
        self.branches = nn.ModuleList([nn.Conv1d(width, filters, size, padding=size // 2) for size in (9, 19, 39)])
        self.pool = nn.Sequential(nn.MaxPool1d(3, 1, 1), nn.Conv1d(inputs, filters, 1))
        self.finish = nn.Sequential(nn.BatchNorm1d(4 * filters), nn.ReLU())

    def forward(self, batch):
        narrowed = self.bottleneck(batch)
        return self.finish(torch.cat([branch(narrowed) for branch in self.branches] + [self.pool(batch)], 1))


class Inception(nn.Module):
    """InceptionTime's network, three modules and one residual link."""

    def __init__(self, inputs, classes, filters=16):
        super().__init__()
        self.modules_list = nn.Sequential(InceptionModule(1, filters), InceptionModule(4 * filters, filters), InceptionModule(4 * filters, filters))
        self.shortcut = nn.Sequential(nn.Conv1d(1, 4 * filters, 1), nn.BatchNorm1d(4 * filters))
        self.head = nn.Linear(4 * filters, classes)

    def forward(self, batch):
        batch = batch.unsqueeze(1)
        return self.head(torch.relu(self.modules_list(batch) + self.shortcut(batch)).mean(2))


def rocket_features(rows, kernels):
    """Each random kernel's share of positive outputs and its max, after its bias."""
    data = torch.tensor(rows, dtype=torch.float32, device=DEVICE).unsqueeze(1)
    features = []
    for weights, bias, dilation in kernels:
        padding = (ROCKET_LENGTH - 1) * dilation // 2
        output = nn.functional.conv1d(data, weights, padding=padding, dilation=dilation) - bias[None, :, None]
        features.append(torch.cat([(output > 0).float().mean(2), output.amax(2)], 1))
    return torch.cat(features, 1).cpu().numpy()


def rocket_fit(train_inputs, train_targets, weights, test_inputs):
    generator = torch.Generator(device='cpu').manual_seed(0)
    max_exponent = np.log2((train_inputs.shape[1] - 1) / (ROCKET_LENGTH - 1))
    dilations = np.unique(np.floor(2 ** np.linspace(0, max_exponent, 8)).astype(int))
    per_dilation = ROCKET_KERNELS // len(dilations)
    sample = torch.tensor(train_inputs[np.random.default_rng(0).choice(len(train_inputs), min(512, len(train_inputs)), replace=False)],
                          dtype=torch.float32, device=DEVICE).unsqueeze(1)
    kernels = []
    for dilation in dilations:
        kernel_weights = torch.randn(per_dilation, 1, ROCKET_LENGTH, generator=generator)
        kernel_weights = (kernel_weights - kernel_weights.mean(2, keepdim=True)).to(DEVICE)
        output = nn.functional.conv1d(sample, kernel_weights, padding=(ROCKET_LENGTH - 1) * int(dilation) // 2, dilation=int(dilation))
        quantiles = torch.rand(per_dilation, generator=generator).to(DEVICE)
        bias = torch.stack([torch.quantile(output[:, kernel].flatten(), quantiles[kernel]) for kernel in range(per_dilation)])
        kernels.append((kernel_weights, bias, int(dilation)))
    train_features = rocket_features(train_inputs, kernels)
    test_features = rocket_features(test_inputs, kernels)
    scaler = StandardScaler().fit(train_features)
    model = LogisticRegression(C=0.01, max_iter=2000).fit(scaler.transform(train_features), train_targets, sample_weight=weights)
    return model.predict_proba(scaler.transform(test_features))


def boosted_fit(train_inputs, train_targets, weights, test_inputs):
    import lightgbm
    model = lightgbm.LGBMClassifier(n_estimators=400, learning_rate=0.05, num_leaves=15, subsample=0.8, subsample_freq=1,
                                    colsample_bytree=0.5, verbose=-1).fit(train_inputs, train_targets, sample_weight=weights)
    return model.predict_proba(test_inputs)


def models(class_count, full):
    runs, epochs = (3, 40) if full else (1, 15)
    fits = dict(train.models(class_count, full))
    fits.update({
        'MLP 128x2 GELU dropout': ('shape', lambda *data: torch_fit(lambda inputs: MlpDeep(inputs, class_count), *data, runs=runs, epochs=epochs)),
        'MLP 32 tanh x5': ('shape', lambda *data: torch_fit(lambda inputs: train.Mlp(inputs, class_count, 32), *data, runs=5, epochs=epochs)),
        'ResNet': ('curve', lambda *data: torch_fit(lambda inputs: ResNet(inputs, class_count), *data, runs=runs, epochs=epochs)),
        'Inception': ('curve', lambda *data: torch_fit(lambda inputs: Inception(inputs, class_count), *data, runs=runs, epochs=epochs)),
        'ROCKET': ('curve', rocket_fit),
        'Boosted trees': ('shape', boosted_fit),
    })
    return fits
