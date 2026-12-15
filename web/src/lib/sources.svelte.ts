// Where curves come from: the search's entries, the measurement database, and files. Each
// adds to the library with its DF picked and its source credited.

import { roomTargetCurve, roomTargetEntries } from './roomTargets';
import { flatCurve, flatTargetEntries, FLAT_TARGET_NOTE } from './flatTarget';
import { Averages, type AveragePreview } from './averages';
import { Scores } from './scores.svelte';
import { compensationEntries, databaseTargetEntries, type CatalogEntry } from './catalog';
import { deviceMode, type DeviceMode } from './deviceMode.svelte';
import { DISPLAY_GRID, resample } from './curveMath';
import { fingerprintRows, productChances, type FingerprintRow, type ProductChoice } from './fingerprint';
import { builtinDiffuseFields, rigNames, type BuiltinDiffuseField, type RigName } from './core';
import {
	dfStatus,
	withDf,
	KIND_OF_CATEGORY,
	targetDfStatus,
	databaseDfId,
	type DfGuess,
	MeasurementDb,
	productName,
	type MeasurementInfo,
	type ProductCategory,
	type ProductDetail,
	type ProductSummary,
} from './database.svelte';
import { NO_COMPENSATION, type CurveItem, type Library, type LibraryItem, type NewItem } from './library.svelte';
import { earCurve, earSpread, type EarGroup } from './ears';
import { curveFromFiles, fetchCurve, type LoadedCurve } from './loading';
import { MyFiles, type FileOrigin, type MyFile } from './myFiles.svelte';
import { brandOrigin, entryOrigin, fileIdOf, fileOrigin, measurementOrigin, originKey, productOrigin, type ItemOrigin } from './origin';
import type { Setup } from './setup.svelte';
import type { Curve, HeadphoneKind, NamedCurve, RigConversion } from './types';

const PERCENT = 100;
/** The workspace each answer to "what is it" belongs in. */
/** Something that looks like neither kind of headphone goes to Speakers, which draws it as it came. */
export const MODE_OF_PRODUCT: Record<ProductChoice, DeviceMode> = { iem: 'iem', headphones: 'headphones', other: 'speakers' };

/** The file just added, while its fingerprint is up to check. */
export type Upload = { itemId: string; source: LoadedCurve };

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** The curve halfway between bounds, in dB, on the upper curve's frequencies, with their DF. */
function middleOf({ upper, lower, df, dfStatus }: Pick<NewItem & { kind: 'bounds' }, 'upper' | 'lower' | 'df' | 'dfStatus'>, name: string): NewItem & { kind: 'curve' } {
	const { frequencies } = upper.curve;
	const lowerValues = resample(lower.curve.frequencies, lower.curve.values, frequencies);
	const values = upper.curve.values.map((value, index) => (value + lowerValues[index]) / 2);
	const note = 'Halfway between the upper and lower bounds';
	const curve = { ...upper.curve, frequencies: [...frequencies], values, meta: { ...upper.curve.meta, name }, history: [note] };
	return { kind: 'curve', name, source: { curve, note, warnings: [] }, ...(df !== undefined && { df }), ...(dfStatus !== undefined && { dfStatus }) };
}

export class Sources {
	/** Curves you brought in yourself, kept between visits. */
	readonly myFiles = new MyFiles();
	/** Everything the search can find besides database products. */
	catalog = $state.raw<CatalogEntry[]>([]);
	/** Search entries and measurements being fetched. */
	loading = $state<string[]>([]);
	/** The headphone measurement database. */
	readonly database = new MeasurementDb();
	/** The database's targets and bounds, every DF, then the static index. */
	readonly searchEntries = $derived.by(() => [
		...databaseTargetEntries(this.database.targets, (index) => this.database.dfId(index)),
		...compensationEntries(this.setup.compensations),
		...roomTargetEntries(),
		...flatTargetEntries(),
		...this.catalog,
	]);
	/** A group's ears, in the catalog's order. */
	earEntriesOf(group: EarGroup): CatalogEntry[] {
		return this.catalog.filter((entry) => entry.earPack === group.pack);
	}


	/** The last upload, until its fingerprint is checked. */
	upload = $state<Upload | null>(null);
	/** Switches workspace, set by whoever owns the workspaces, so an upload can go where its
	 *  fingerprint says it belongs. */
	switchMode: ((mode: DeviceMode) => void) | null = null;

	private diffuseFields: BuiltinDiffuseField[] | null = null;
	private rigs: RigName[] | null = null;

	readonly averages: Averages;
	readonly scores: Scores;

	constructor(
		private library: Library,
		private setup: Setup,
	) {
		this.averages = new Averages(this.database, library);
		this.scores = new Scores(this.database, this.averages);
	}

	/** Every guess for a curve item, as the device mode's kind of headphone, likeliest first.
	 *  Empty until the database loads, and for speakers. */
	dfGuesses(item: LibraryItem): DfGuess[] {
		const category = deviceMode.category;
		if (item.kind !== 'curve' || this.database.status !== 'ready' || !category) return [];
		const { frequencies, values } = item.source.curve;
		return this.database.guessCurve(frequencies, values, category).guesses;
	}

	/** The DF for an uploaded curve from the likeliest guess, or null when it looks like
	 *  neither a measurement nor a target. */
	private dfFromGuess(guess: DfGuess | undefined): Pick<NewItem & { kind: 'curve' }, 'df' | 'dfStatus'> | null {
		if (!guess || guess.looks === 'unknown') return null;
		const sureness = Math.round(guess.probability * PERCENT);
		const df = 'id' in guess ? guess.id : NO_COMPENSATION;
		const what = guess.looks === 'target' || guess.looks === 'compensated_target' ? 'target' : 'measurement';
		const text =
			'id' in guess
				? `DF determined from graph, ${sureness}% sure.`
				: `Compensated ${what}, determined from graph, ${sureness}% sure.`;
		return { df, dfStatus: { kind: 'guessed', sureness, text, df } };
	}

	/** Every rig and kind a raw curve could come from, likeliest first, keeping to `category` when
	 *  its kind is known. Empty until the database loads. */
	fingerprint(frequencies: number[], values: number[], category: ProductCategory | null = null): FingerprintRow[] {
		if (this.database.status !== 'ready') return [];
		const { fields, rigs } = this.rigBook();
		const { guesses } = this.database.guessCurve(frequencies, values, category);
		const dfNames = new Map(this.setup.compensations.map((compensation) => [compensation.id, compensation.name]));
		return fingerprintRows(guesses, fields, dfNames, rigs);
	}

	/** A database measurement's fingerprint from its raw curve, as its product's kind, and the DF
	 *  the database gives it. */
	async measurementFingerprint(measurement: number, category: ProductCategory): Promise<{ rows: FingerprintRow[]; df: string | null }> {
		const [curve] = await this.database.gridCurves([measurement]);
		return curve ? { rows: this.fingerprint(DISPLAY_GRID, curve.values, category), df: curve.df } : { rows: [], df: null };
	}

	/** Every DF a curve can take off, built in or from the database. */
	get compensations(): NamedCurve[] {
		return this.setup.compensations;
	}

	/** The DFs to pick from: the ones database measurements take off. The rest stay in the
	 *  database, unlisted. Until it loads, every DF. */
	get pickableCompensations(): NamedCurve[] {
		const all = this.setup.compensations;
		const loaded = all.some((compensation) => compensation.measurements !== undefined);
		return loaded ? all.filter((compensation) => (compensation.measurements ?? 0) > 0) : all;
	}

	/** The built-in DFs with their rigs, only those that can be picked. */
	pickableRigBook(): { fields: BuiltinDiffuseField[]; rigs: RigName[] } {
		const { fields, rigs } = this.rigBook();
		const pickable = new Set(this.pickableCompensations.map((compensation) => compensation.id));
		return { fields: fields.filter((field) => pickable.has(field.id)), rigs };
	}

	/** The built-in DFs with their rigs, and what the rigs are called. */
	rigBook(): { fields: BuiltinDiffuseField[]; rigs: RigName[] } {
		this.diffuseFields ??= builtinDiffuseFields();
		this.rigs ??= rigNames();
		return { fields: this.diffuseFields, rigs: this.rigs };
	}

	/** Adds a curve from the user's files, saved to My files unless it's one already, and puts
	 *  up its fingerprint to check. An upload into the in-ear or headphone workspace goes to the
	 *  one its fingerprint picks, unless `stay`. */
	addUpload(source: LoadedCurve, stay = false, origin: ItemOrigin | null = null): LibraryItem {
		const ready = this.database.status === 'ready';
		if (ready && !stay && deviceMode.category) {
			const guessed = this.guessMode(source);
			if (guessed !== deviceMode.current) this.switchMode?.(guessed);
		}
		const item = this.addRawCurve(source, { origin: origin ?? fileOrigin(this.myFiles.add(source, 'file').id) });
		this.upload = ready ? { itemId: item.id, source } : null;
		return item;
	}

	/** What kind of device a curve is from, by its fingerprint, or the kind in use until the
	 *  database is in. */
	guessMode(source: LoadedCurve): DeviceMode {
		if (this.database.status !== 'ready') return deviceMode.current;
		const chances = productChances(this.fingerprint(source.curve.frequencies, source.curve.values));
		const [picked] = (Object.entries(chances) as [ProductChoice, number][]).sort((a, b) => b[1] - a[1]);
		return picked ? MODE_OF_PRODUCT[picked[0]] : deviceMode.current;
	}

	/** A curve of yours with the DF its shape suggests taken off, the way it would be added, so
	 *  it can be ranked off the graph. When it can't be, why not, as a hover card says it. */
	scoredValuesOf(source: LoadedCurve): { values: number[]; kind: HeadphoneKind } | string {
		if (this.database.status !== 'ready') return 'Still loading the database to rank it against.';
		const mode = this.guessMode(source);
		if (mode === 'speakers') return "Its graph looks like a speaker's, and only headphones and in-ears are ranked. Put it on the graph as one to rank it.";
		const kind: HeadphoneKind = mode === 'iem' ? 'iem' : 'over_ear';
		const { frequencies, values } = source.curve;
		const guessed = this.dfFromGuess(this.database.guessCurve(frequencies, values, mode).guesses[0]);
		const copy: LoadedCurve = { ...source, curve: { ...source.curve, meta: { ...source.curve.meta, kind } } };
		const compensated = this.library.compensatedPreviewOf({ kind: 'curve', name: source.curve.meta.name, source: copy, ...guessed });
		return compensated ? { values: compensated, kind } : 'It needs a DF first. Put it on the graph to pick one.';
	}

	/** Saves a curve you made, measured or digitized, to My files, and puts it on the graph. */
	addOwn(source: LoadedCurve, origin: FileOrigin): LibraryItem {
		return this.addRawCurve(source, { origin: fileOrigin(this.myFiles.add(source, origin).id) });
	}

	/** The curve on the graph that's this file of yours, if it's on it in the mode shown. One
	 *  left in another mode, like a speaker's in Raw, doesn't count, so adding it here reads it
	 *  again as this mode's kind. */
	fileOnGraph(file: MyFile): LibraryItem | undefined {
		const key = originKey(fileOrigin(file.id));
		return this.library.items.find((item) => originKey(item.origin) === key && this.library.inMode(item));
	}

	/** Puts one of your files on the graph, or finds it there. A target goes on as one. */
	addFile(file: MyFile): LibraryItem {
		const onGraph = this.fileOnGraph(file);
		if (onGraph) return onGraph;
		// A fresh copy, out of the files' state, so the graph's curve is its own.
		const source = $state.snapshot(file.source) as LoadedCurve;
		if (file.target) return this.library.add({ kind: 'curve', name: file.name, source, origin: fileOrigin(file.id), target: true });
		return this.addRawCurve(source, { name: file.name, origin: fileOrigin(file.id) });
	}

	/** Which of your files a curve on the graph is, if any. */
	fileOf(item: LibraryItem | undefined): MyFile | undefined {
		return this.myFiles.find(fileIdOf(item?.origin ?? null));
	}

	/** Adds a curve again as the workspace now open reads it, from where it came: a product's
	 *  average made again from its measurements, since each one's DF and conversion go with the
	 *  kind, and anything else read again as a raw curve with its DF guessed for this kind. An
	 *  upload being checked goes back up to check. */
	async readAgain(item: CurveItem, upload: Upload | null = null): Promise<LibraryItem | undefined> {
		const { origin } = item;
		if (origin?.from === 'product') {
			const detail = this.database.product(origin.product);
			const kind = deviceMode.headphoneKind;
			if (!detail || !kind) return undefined;
			return await this.addAverage(detail, withDf(detail.measurement_list), kind === KIND_OF_CATEGORY[detail.category] ? null : kind);
		}
		// Moving it says what it is, even a mic measurement.
		const source = upload?.source ?? item.source;
		source.curve.meta.kind = deviceMode.deviceKind;
		if (upload) return this.addUpload(source, true, origin);
		return this.addRawCurve(source, { name: item.name, link: item.link, origin });
	}

	/** Adds a raw curve to the workspace that's open and opens its settings, with its DF guessed
	 *  as this workspace's kind of headphone. A speaker measured with a mic stays a speaker's
	 *  until it's moved. Any other curve takes the workspace's kind, so a file that came in as a
	 *  speaker's isn't stuck as one. */
	addRawCurve(source: LoadedCurve, keep: { name?: string; link?: LibraryItem['link']; origin?: ItemOrigin | null } = {}): LibraryItem {
		const kind = deviceMode.deviceKind;
		const micSpeaker = source.curve.meta.kind === 'speaker' && this.myFiles.find(fileIdOf(keep.origin ?? null))?.origin === 'measured';
		if (!micSpeaker) source.curve.meta.kind = kind;
		const category = deviceMode.category;
		const guesses = this.database.status === 'ready' ? this.database.guessCurve(source.curve.frequencies, source.curve.values, category).guesses : [];
		const guessed = category ? this.dfFromGuess(guesses[0]) : null;
		const item = this.library.add({ kind: 'curve', name: keep.name ?? source.curve.meta.name, source, link: keep.link ?? null, origin: keep.origin ?? null, ...guessed });
		this.library.openId = item.id;
		return item;
	}

	/** Puts the preference bounds for `category` on the graph, unless they're on it already. */
	addPreferenceBounds(category: ProductCategory): void {
		const entry = this.preferenceBoundsEntry(category);
		if (entry && !this.library.isAdded(entry.id)) void this.addEntry(entry);
	}

	/** The search entry of the preference bounds the app scores `category` with. */
	preferenceBoundsEntry(category: ProductCategory): CatalogEntry | undefined {
		const bounds = this.database.preferenceBounds(category);
		return bounds && this.searchEntries.find((each) => each.kind === 'bounds' && each.databaseTarget === bounds.target);
	}

	/** Hands the Library every kind's preference bounds to draw Preference against, apart from
	 *  any on the graph. */
	private async loadPreferenceBounds(): Promise<void> {
		const entries = (['headphones', 'iem'] as const).map((category) => this.preferenceBoundsEntry(category)).filter((entry) => entry !== undefined);
		this.library.setPreferenceBounds(await Promise.all(entries.map((entry) => this.entryItem(entry))));
	}

	/** Loads the database and adds its DFs and conversions to the DF list. */
	async loadDatabase(): Promise<void> {
		await this.database.load();
		this.addDatabaseDfs();
		this.addRigConversions();
		await this.loadPreferenceBounds();
		this.library.sync();
	}

	/** A database DF that matches a built-in only adds who publishes it to the built-in's note. */
	private addDatabaseDfs(): void {
		const added: NamedCurve[] = [];
		for (const df of this.database.diffuseFields) {
			const builtin = this.setup.compensations.find((compensation) => compensation.id === df.builtin);
			if (builtin) {
				if (df.credit) builtin.note = `${builtin.note} ${df.credit}.`;
				builtin.measurements = df.measurements;
				continue;
			}
			const curve = { ...df.points, meta: { ...df.points.meta, kind: df.category === 'headphones' ? 'over_ear' : 'iem' } } as Curve;
			added.push({ id: databaseDfId(df), name: df.name, note: `${df.credit}.`, measurements: df.measurements, curve });
		}
		this.setup.compensations = [...this.setup.compensations, ...added];
	}

	private addRigConversions(): void {
		this.setup.conversions = this.database.rigConversions.flatMap((conversion): RigConversion[] => {
			const from = this.database.dfId(conversion.from);
			const to = this.database.dfId(conversion.to);
			return from && to ? [{ category: conversion.category, from, to, products: conversion.products, curve: conversion.points }] : [];
		});
	}

	/** Bounds from the database come compensated, drawn for the reference rig. Its DF goes on and
	 *  the bounds are labeled with it, so As measured shows them as that rig reads them. */
	private boundsOnRig([upper, lower]: LoadedCurve[], df: string | null): Pick<NewItem & { kind: 'bounds' }, 'upper' | 'lower' | 'df' | 'dfStatus'> {
		const referenceDf = df === null ? this.library.dfs.referenceOf(upper.curve.meta.kind) : null;
		if (!referenceDf) return { upper, lower };
		const onRig = (loaded: LoadedCurve): LoadedCurve => ({ ...loaded, curve: this.library.dfs.putOn(loaded.curve, referenceDf, false) });
		const text = "Drawn compensated, so this DF is only for As measured.";
		return { upper: onRig(upper), lower: onRig(lower), df: referenceDf, dfStatus: { kind: 'verified', text, df: referenceDf } };
	}

	/** Runs `work` with `id` marked as loading. A failure goes to the library's error line. Work
	 *  adds through the `add` it's handed. */
	private async fetching<T>(id: string, label: string, work: (add: (item: NewItem) => LibraryItem) => Promise<T>): Promise<T | undefined> {
		if (this.loading.includes(id)) return undefined;
		const add = (item: NewItem) => this.library.add(item);
		this.library.error = '';
		this.loading = [...this.loading, id];
		try {
			return await work(add);
		} catch (error) {
			this.library.error = `${label}: ${errorText(error)}`;
			return undefined;
		} finally {
			this.loading = this.loading.filter((loading) => loading !== id);
		}
	}

	/** Pick one file, or two for left and right, which get averaged into one curve. A file
	 *  doesn't say its rig, so its fingerprint picks one, and whether it's an IEM, from its shape. */
	async addFiles(files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		this.library.error = '';
		try {
			this.addUpload(await curveFromFiles(files));
		} catch (error) {
			this.library.error = `${files[0].name}: ${errorText(error)}`;
		}
	}

	async addBounds(upperFiles: FileList | File[], lowerFiles: FileList | File[]): Promise<void> {
		this.library.error = '';
		try {
			const [upper, lower] = await Promise.all([curveFromFiles(upperFiles), curveFromFiles(lowerFiles)]);
			this.library.add({ kind: 'bounds', name: `${upper.curve.meta.name} bounds`, upper, lower });
		} catch (error) {
			this.library.error = errorText(error);
		}
	}

	/** A DF of the user's own for one item. */
	async uploadDf(id: string, files: FileList | File[]): Promise<void> {
		if (files.length === 0) return;
		try {
			this.library.setCustomDf(id, await curveFromFiles(files));
		} catch (error) {
			this.library.error = `${files[0].name}: ${errorText(error)}`;
		}
	}

	/** Adds the band most of a group's ears fall in, around the median ear. */
	async addEarSpread(group: EarGroup): Promise<void> {
		await this.fetching(group.spreadId, group.name, async (add) => {
			const { upper, lower } = await earSpread(group);
			for (const loaded of [upper, lower]) Object.assign(loaded.curve.meta, { kind: group.kind, source: group.credit });
			add({ kind: 'bounds', name: `${group.name}, 10th to 90th percentile`, origin: entryOrigin(group.spreadId), upper, lower, leveled: false });
		});
	}

	/** Adds a search result, with its DF picked and its source credited. */
	async addEntry(entry: CatalogEntry): Promise<void> {
		await this.fetching(entry.id, entry.name, async (add) => add(await this.entryItem(entry)));
	}

	/** A target, bounds, DF curve, room target or ear response as hovering its row draws it. */
	async entryPreview(entry: CatalogEntry): Promise<AveragePreview> {
		const drawn = this.library.previewOf(await this.entryItem(entry));
		if (!drawn) throw new Error(`${entry.name} needs a DF to draw`);
		const line = (values: number[], label: string) => ({ values, label, measurement: null, product: null });
		if (drawn.upper && drawn.lower) return { curves: [line(drawn.upper, 'upper edge'), line(drawn.lower, 'lower edge')], average: drawn.values, of: 'Its edges', middle: 'middle' };
		return { curves: [line(drawn.values, entry.name)], average: drawn.values, of: entry.name };
	}

	/** A catalog entry loaded as the item adding it makes. */
	private async entryItem(entry: CatalogEntry): Promise<NewItem> {
		const credited = (loaded: LoadedCurve): LoadedCurve => {
			const meta = loaded.curve.meta;
			Object.assign(meta, { name: entry.name, source: entry.source ?? meta.source, measurer: entry.measurer ?? meta.measurer });
			if (entry.rig) meta.rig = entry.rig;
			if (entry.deviceKind) meta.kind = entry.deviceKind;
			return loaded;
		};
		const link = entry.url ? { label: entry.source ?? entry.name, url: entry.url } : null;
		// As measured draws it with its DF on, so the DF stays.
		const df = entry.df ?? NO_COMPENSATION;
		const fromEntry = { name: entry.name, origin: entryOrigin(entry.id), df, link, target: entry.kind === 'target' };
		if (entry.databaseTarget !== undefined) {
			const { curves, df } = this.database.targetCurves(entry.databaseTarget);
			const loaded = curves.map((curve) => credited({ curve, note: entry.source ?? '', warnings: [] }));
			const target = this.database.targets.find((target) => target.target === entry.databaseTarget);
			const dfOrNone = df ?? NO_COMPENSATION;
			const fromDatabase = { ...fromEntry, df: dfOrNone, dfStatus: target ? { ...targetDfStatus(target), df: dfOrNone } : null };
			if (entry.boundsMiddle) return { ...fromDatabase, ...middleOf(this.boundsOnRig(loaded, df), entry.name) };
			if (entry.kind === 'bounds') return { ...fromDatabase, kind: 'bounds', ...this.boundsOnRig(loaded, df) };
			return { ...fromDatabase, kind: 'curve', source: loaded[0] };
		} else if (entry.kind === 'bounds') {
			const [upper, lower] = await Promise.all([fetchCurve([entry.upper!]), fetchCurve([entry.lower!])]);
			return { ...fromEntry, kind: 'bounds', upper: credited(upper), lower: credited(lower) };
		} else if (entry.flatTarget && entry.deviceKind) {
			const df = this.library.dfs.referenceOf(entry.deviceKind);
			if (!df) throw new Error("The 5128's DF hasn't loaded yet");
			const source = { curve: this.library.dfs.putOn(flatCurve(entry.deviceKind), df, false), note: FLAT_TARGET_NOTE, warnings: [] };
			return { ...fromEntry, df, kind: 'curve', source, dfStatus: { kind: 'verified', df, text: FLAT_TARGET_NOTE } };
		} else if (entry.roomTarget !== undefined) {
			return { ...fromEntry, kind: 'curve', source: { ...roomTargetCurve(entry.roomTarget), warnings: [] } };
		} else if (entry.kind === 'compensation') {
			const compensation = this.setup.compensations.find((compensation) => compensation.id === entry.compensationId);
			if (!compensation) throw new Error(`${entry.name} isn't in the DF list`);
			const source = { curve: structuredClone($state.snapshot(compensation.curve)) as Curve, note: compensation.note ?? '', warnings: [] };
			return { name: entry.name, origin: entryOrigin(entry.id), kind: 'curve', source: credited(source) };
		} else if (entry.earPack) {
			return { ...fromEntry, kind: 'curve', source: credited(await earCurve(entry)), leveled: false };
		} else {
			return { ...fromEntry, kind: 'curve', source: credited(await fetchCurve(entry.files ?? [])) };
		}
	}

	/** One measurement from the database, left and right averaged, credited to who made it. */
	private async measurementItem(product: ProductSummary, info: MeasurementInfo): Promise<NewItem> {
		const name = `${productName(product)}${info.sample ? `, ${info.sample}` : ''} (${info.measurer})`;
		const { curve, df, channelCount } = await this.averages.measurementCurve(info, name);
		const averaged = channelCount > 1 || info.average;
		const note = `${info.label}${averaged ? ', left and right averaged' : ''}`;
		return {
			kind: 'curve',
			name,
			origin: measurementOrigin(info.measurement),
			df: df ?? NO_COMPENSATION,
			dfStatus: { ...dfStatus(info), df: df ?? NO_COMPENSATION },
			measured: true,
			link: { label: info.site, url: info.url },
			source: { curve, note, warnings: [] },
		};
	}

	async addMeasurement(product: ProductSummary, info: MeasurementInfo): Promise<LibraryItem | undefined> {
		const id = originKey(measurementOrigin(info.measurement));
		const onGraph = this.library.withKey(id);
		if (onGraph) return onGraph;
		return await this.fetching(id, productName(product), async (add) => add(await this.measurementItem(product, info)));
	}

	/** A product's measurements as one curve, their average, with the band they span. `as` draws
	 *  it as another kind than the database files it as. */
	async addAverage(product: ProductDetail, measurements: MeasurementInfo[], as: HeadphoneKind | null = null): Promise<LibraryItem | undefined> {
		const origin = productOrigin(product.product, as);
		return await this.fetching(originKey(origin), productName(product), async (add) => add({ ...(await this.averages.productItem(product, measurements, as)), origin }));
	}

	/** A brand's products as one curve, their average, with the band they span. */
	async addBrand(brand: string, kind: HeadphoneKind): Promise<void> {
		const origin = brandOrigin(brand, kind);
		await this.fetching(originKey(origin), brand, async (add) => add({ ...(await this.averages.brandItem(brand, kind)), origin }));
	}

	/** A brand's products of every kind it makes as one curve, each against its own kind's
	 *  preference middle, put on `onto`'s middle. What the + adds vs preference. */
	async addBrandAcrossKinds(brand: string, kinds: readonly HeadphoneKind[], onto: HeadphoneKind): Promise<void> {
		const origin = brandOrigin(brand, 'all');
		await this.fetching(originKey(origin), brand, async (add) => add({ ...(await this.averages.brandItemAcrossKinds(brand, kinds, onto)), origin }));
	}

	/** A product's one usable measurement, or the average of the usable ones. Returns the curve
	 *  added, or the one already on the graph. */
	async addProduct(product: ProductSummary): Promise<LibraryItem | undefined> {
		const detail = this.database.product(product.product);
		if (!detail) return undefined;
		const usable = withDf(detail.measurement_list);
		if (usable.length === 1) return await this.addMeasurement(detail, usable[0]);
		if (usable.length === 0) return undefined;
		const onGraph = this.library.withKey(originKey(productOrigin(detail.product)));
		return onGraph ?? (await this.addAverage(detail, usable));
	}
}

/** The measurements to average: those with a DF, since raw curves from different rigs don't
 *  line up. All of them when none has one. */

/** A database model on the display grid. */
