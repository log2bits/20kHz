// Lists which test tracks are in a folder, as tracks.json next to them, so the player only offers
// those. Each file is named by its track's id from web/src/lib/audio/tracks.ts, with any
// extension a browser plays, like one-more-time.m4a.
//
//   node scripts/index-music.mjs [folder]     (default web/public/music)

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = join(dirname(fileURLToPath(import.meta.url)), '..');
const folder = process.argv[2] ?? join(repo, 'web/public/music');
const PLAYABLE = new Set(['.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wav']);

const source = readFileSync(join(repo, 'web/src/lib/audio/tracks.ts'), 'utf8');
const ids = [...source.matchAll(/\{ id: '([^']+)'/g)].map((match) => match[1]);

const files = {};
for (const file of readdirSync(folder)) {
	const extension = extname(file).toLowerCase();
	if (!PLAYABLE.has(extension)) continue;
	const id = basename(file, extname(file));
	if (ids.includes(id)) files[id] = file;
	else console.warn(`skipped ${file}: no track has the id ${id}`);
}
const missing = ids.filter((id) => !files[id]);
writeFileSync(join(folder, 'tracks.json'), `${JSON.stringify(files, null, '\t')}\n`);
console.log(`listed ${Object.keys(files).length} of ${ids.length} tracks in ${join(folder, 'tracks.json')}`);
if (missing.length > 0) console.log(`missing: ${missing.join(', ')}`);
