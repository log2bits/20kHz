"""Fits how much a curve's gap to other people's measurements of its product counts against
the guesser's own odds, as the packer adds it, and scores that held out by person.

    python product_weights.py   (run context.py first)
"""
import numpy as np
import torch
from sklearn.model_selection import GroupKFold

from context import CLASS_DF, DF_PAIRS, pooled, report
from labels import label, person, site

FORMS = {
    'constant': lambda people: np.stack([np.ones_like(people)], 1),
    'more with more people': lambda people: np.stack([np.ones_like(people), np.log1p(people)], 1),
}


def balanced(truth, people):
    """Each class counts the same, and so does each person within a class."""
    weights = np.ones(len(truth))
    for value in (False, True):
        for who in np.unique(people):
            members = (truth == value) & (people == who)
            if members.any():
                weights[members] = 1 / members.sum()
        weights[truth == value] /= weights[truth == value].sum()
    return weights


def fit(own, gap, basis, truth, weights):
    """Weights for the basis, so the odds are own + (basis @ coefficients) * gap."""
    tensors = [torch.tensor(value, dtype=torch.float64) for value in (own, gap, basis, truth.astype(float), weights)]
    own_t, gap_t, basis_t, truth_t, weights_t = tensors
    coefficients = torch.zeros(basis.shape[1], dtype=torch.float64, requires_grad=True)
    optimizer = torch.optim.LBFGS([coefficients], max_iter=200)

    def loss():
        optimizer.zero_grad()
        logits = own_t + (basis_t @ coefficients) * gap_t
        value = (torch.nn.functional.binary_cross_entropy_with_logits(logits, truth_t, reduction='none') * weights_t).sum()
        value.backward()
        return value

    optimizer.step(loss)
    return coefficients.detach().numpy()


def main():
    for kind in ('IEM', 'HP'):
        data = np.load(f'data/context_{kind}_MLP.npy')
        chosen = data[:, 0].astype(int)
        own, gap, references = data[:, 1], data[:, 2], data[:, 3]
        truth = np.array([CLASS_DF[name] for name in label[chosen]]) == DF_PAIRS[kind][1]
        people = person[chosen]
        groups = site[chosen]
        print(f'== {kind}')
        report('curve alone, site mix prior', pooled(own, groups), truth, people)
        for name, form in FORMS.items():
            combined = np.zeros(len(own))
            for train_rows, test_rows in GroupKFold(5).split(own, truth, people):
                coefficients = fit(own[train_rows], gap[train_rows], form(references[train_rows]), truth[train_rows],
                                   balanced(truth[train_rows], people[train_rows]))
                combined[test_rows] = own[test_rows] + form(references[test_rows]) @ coefficients * gap[test_rows]
            coefficients = fit(own, gap, form(references), truth, balanced(truth, people))
            print(f'  {name}: {np.round(coefficients, 2)}')
            report(f'  with product ({name})', combined, truth, people)
            report(f'  ... and site mix prior', pooled(combined, groups), truth, people)


if __name__ == '__main__':
    main()
