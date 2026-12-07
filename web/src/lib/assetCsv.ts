// Reads the small CSV tables tools/hrtf-spread writes into crates/eq-core/assets.

const COMMENT = '#';

/** Each named column of `csv` as numbers. Lines starting with # are notes. */
export function readColumns<Name extends string>(csv: string, names: readonly Name[], file: string): Record<Name, number[]> {
	const [header, ...rows] = csv
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line !== '' && !line.startsWith(COMMENT));
	const headerNames = header.split(',');
	const cells = rows.map((row) => row.split(',').map(Number));
	const columns = {} as Record<Name, number[]>;
	for (const name of names) {
		const index = headerNames.indexOf(name);
		if (index < 0) throw new Error(`${file} needs a ${name} column`);
		columns[name] = cells.map((cell) => cell[index]);
	}
	return columns;
}
