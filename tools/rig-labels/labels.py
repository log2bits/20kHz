"""Each measurement's rig class, from the rig its site states, for checking and training rig guessers.

Kind comes from the site's folder when it names one, since squig.link's registry types some
headphone folders as IEMs. People are grouped across their sites, so a person's IEM and
headphone sites and their AutoEQ copies are held out together.
"""
import collections
import json
import os
import re

import numpy as np

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')

catalog = json.load(open(os.path.join(DATA, 'catalog.json')))
frequencies = np.array(json.load(open(os.path.join(DATA, 'frequencies.json'))))
curves = np.fromfile(os.path.join(DATA, 'curves.f32'), dtype=np.float32).reshape(-1, len(frequencies))
diffuse_fields = {field['name']: np.array(field['values']) for field in json.load(open(os.path.join(DATA, 'fields.json')))}

measurements = catalog['measurements']
sites = catalog['sites']
products = catalog['products']
rig_ids = [rig['id'] for rig in catalog['rigs']]
site = np.array(measurements['site'])
product = np.array(measurements['product'])
rig = np.array([rig_ids[index] for index in measurements['rig']])
url = [sites[index]['url'] for index in site]
names = measurements['label']
finite = np.isfinite(curves).all(1)

FOLDER_KINDS = (('HP', ('/headphones', '/over-ear', '/headsets')), ('EARBUD', ('/earbud',)), ('IEM', ('/in-ear', '/iems')))
PRODUCT_KINDS = {'headphones': 'HP', 'iem': 'IEM', 'earbuds': 'EARBUD'}


def folder_kind(site_url):
    path = site_url.split('://', 1)[1].lower()
    return next((kind for kind, marks in FOLDER_KINDS if any(mark in path for mark in marks)), None)


kind = np.array([folder_kind(site_url) or PRODUCT_KINDS[products[index]['category']] for site_url, index in zip(url, product)])

# One person's sites under different names. Headphone Database is GadgetryTech's.
PERSON_ALIASES = {'headphonedatabase': 'gadgetrytech'}


def person_of(site_name):
    key = re.sub(r'[^a-z0-9]', '', site_name.lower().split('(')[0])
    return PERSON_ALIASES.get(key, key)


person = np.array([person_of(sites[index]['name']) for index in site])

# Every IEM rig is a 711-type coupler or a 5128. A pinna does nothing to an IEM.
IEM_CLASSES = {'iec-60318-4': '711-type', 'gras-43ag': '711-type', 'gras-43ac': '711-type', 'kemar-kb006x': '711-type',
               'kemar-kb501x': '711-type', 'bk-5128': '5128 IEM'}
# Each headphone rig with its own DF is its own class.
HEADPHONE_CLASSES = {'bk-5128': '5128', 'gras-43ag': '43AG', 'kemar-kb006x': 'clone 711 + KB006x', 'kemar-kb501x': 'clone 711 + KB50xx'}
CLASSES = {'IEM': ['711-type', '5128 IEM'], 'HP': ['clone 711 + KB50xx', 'clone 711 + KB006x', '43AG', '5128']}
# The DF each class takes off in the pack. The 43AG and clone KB50xx share one.
CLASS_DFS = {'711-type': 'ISO 11904-1 DF', '5128 IEM': 'JM-1 DF (5128)', '5128': 'B&K 5128 DF', 'clone 711 + KB50xx': 'KEMAR KB50xx DF',
             '43AG': 'KEMAR KB50xx DF', 'clone 711 + KB006x': 'KEMAR KB006x DF'}

label = np.array([None] * len(site), dtype=object)
for index in np.where(finite)[0]:
    if kind[index] == 'IEM':
        label[index] = IEM_CLASSES.get(rig[index])
    elif kind[index] == 'HP':
        label[index] = HEADPHONE_CLASSES.get(rig[index])

# Headphone Database doesn't say its rig, but many of its curves are copies of GadgetryTech's
# squig curves, which do.
COPY_RMS_DB = 0.5


def leveled(curve):
    return curve - curve.mean()


gadgetry_curves = collections.defaultdict(list)
for index in np.where(np.array(['gadgetrytech.squig.link/headsets' in site_url for site_url in url]))[0]:
    gadgetry_curves[product[index]].append(index)
for index in np.where(np.array(['headphonedatabase' in site_url for site_url in url]) & finite)[0]:
    for twin in gadgetry_curves.get(product[index], []):
        if np.sqrt(np.mean((leveled(curves[index]) - leveled(curves[twin])) ** 2)) < COPY_RMS_DB:
            label[index] = label[twin]
            break


def labeled(kind_name):
    """Indices of the measurements of one kind with a class."""
    return np.where((kind == kind_name) & np.isin(label.astype(str), CLASSES[kind_name]))[0]


if __name__ == '__main__':
    for kind_name in CLASSES:
        print(f'== {kind_name}')
        chosen = labeled(kind_name)
        for class_name, count in collections.Counter(label[chosen]).most_common():
            people = sorted(set(person[chosen][label[chosen] == class_name]))
            print(f'  {class_name}: {count} measurements, {len(people)} people: {", ".join(people)}')
