// Times the wasm solver under Node, which runs the same V8 as Chrome. Run after `npm run wasm`:
//
//     node scripts/bench-wasm.mjs

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initSync, parse_curve, average_curves, builtin_profiles, Solve, Session } from '../src/wasm/eq_wasm.js';

const DATA = join(import.meta.dirname, '..', '..', 'fixtures', 'data');
const RUNS = 5;
const REFIT_DRAGS = 50;

initSync({ module: readFileSync(join(import.meta.dirname, '..', 'src', 'wasm', 'eq_wasm_bg.wasm')) });

function curve(file, domain) {
	const parsed = JSON.parse(parse_curve(readFileSync(join(DATA, file), 'utf8'), file, '{}'));
	const single = parsed.curves.length === 1 ? parsed.curves[0] : JSON.parse(average_curves(JSON.stringify(parsed.curves)));
	single.meta.domain = domain;
	return single;
}

const profiles = JSON.parse(builtin_profiles());
const profile = (name) => profiles.find((p) => p.name.toLowerCase().startsWith(name.toLowerCase()));
const tolerance = { base_db: 1.5, wide_db: 3, widen_from_hz: 6000, widen_to_hz: 16000 };

const cases = {
	'Logitech, bounds, G Hub': {
		measurement: curve('measurement_5128_LR_average.txt', 'raw'),
		compensation: curve('df_5128.json', 'raw'),
		goal: { mode: 'bounds_center', upper: curve('bound_upper.txt', 'compensated'), lower: curve('bound_lower.txt', 'compensated') },
		profile: profile('Logitech'),
		options: {},
	},
	'Ear (3), IEM bounds, Nothing X': {
		measurement: curve('nothing_ear3_LR_average.txt', 'raw'),
		compensation: curve('Diffuse Field Target IEM.txt', 'raw'),
		goal: { mode: 'bounds_center', upper: curve('iem_bound_upper.txt', 'compensated'), lower: curve('iem_bound_lower.txt', 'compensated') },
		profile: profile('Nothing'),
		options: {},
	},
	'Logitech to FT1, G Hub': {
		measurement: curve('Logitech.txt', 'raw'),
		compensation: curve('5128 DF.txt', 'raw'),
		goal: { mode: 'match', target: curve('FT1.txt', 'raw'), tolerance },
		profile: profile('Logitech'),
		options: {},
	},
	'Logitech, bounds, APO shelves': {
		measurement: curve('measurement_5128_LR_average.txt', 'raw'),
		compensation: curve('df_5128.json', 'raw'),
		goal: { mode: 'bounds_center', upper: curve('bound_upper.txt', 'compensated'), lower: curve('bound_lower.txt', 'compensated') },
		profile: JSON.parse(readFileSync(join(DATA, '..', 'apo_shelves_profile.json'), 'utf8')),
		options: {},
	},
};

function solveOnce(requestJson, locks = '[]', warm = '') {
	const started = performance.now();
	const solve = new Solve(requestJson, locks, warm);
	let firstReportMs = null;
	let steps = 0;
	while (!solve.is_done()) {
		const reports = JSON.parse(solve.steps(1));
		steps += 1;
		if (reports.length > 0 && firstReportMs === null) firstReportMs = performance.now() - started;
	}
	const totalMs = performance.now() - started;
	const solution = JSON.parse(solve.solution());
	solve.free();
	return { totalMs, firstReportMs, steps, solution };
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

console.log('| case | first report ms | total ms | steps | cost | refit ms (median, worst) |');
console.log('|---|---|---|---|---|---|');
for (const [name, request] of Object.entries(cases)) {
	const json = JSON.stringify(request);
	const runs = Array.from({ length: RUNS }, () => solveOnce(json));
	const best = runs.reduce((a, b) => (a.totalMs < b.totalMs ? a : b));

	// A drag: filter 3 swept up an octave in small moves, each one a refit.
	const sessionStarted = performance.now();
	const session = new Session(json);
	const sessionMs = performance.now() - sessionStarted;
	const solved = runs[0].solution;
	let current = { stage: 'fit', cost: solved.cost, filters: [], offset_db: solved.report.offset_after_db };
	const slotOrder = JSON.parse(new Solve(json, '[]', '').stop());
	current = slotOrder;
	const dragged = current.filters[2];
	const refitTimes = [];
	for (let i = 1; i <= REFIT_DRAGS; i++) {
		const lock = [{ slot: 2, frequency: dragged.frequency * 2 ** (i / REFIT_DRAGS), gain: dragged.gain, q: dragged.q, kind: 'tweak' }];
		const started = performance.now();
		current = JSON.parse(session.refit(JSON.stringify(current), JSON.stringify(lock)));
		JSON.parse(session.curves(JSON.stringify(current), JSON.stringify(lock)));
		refitTimes.push(performance.now() - started);
	}
	session.free();
	console.log(
		`| ${name} | ${best.firstReportMs.toFixed(1)} | ${best.totalMs.toFixed(0)} | ${best.steps} | ${best.solution.cost.toFixed(5)} | ${median(refitTimes).toFixed(1)}, ${Math.max(...refitTimes).toFixed(1)} (session ${sessionMs.toFixed(0)} ms) |`,
	);
}
