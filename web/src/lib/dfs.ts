// DF math: the DF curves and the conversions to the B&K 5128 that go with them, and taking one
// off a curve or putting it back on. Nothing here knows about the library or what's drawn,
// so averages, scores and the graph all take DFs off the same way.

import { levelOf, resample, shift, subtract } from './curveMath';
import type { Curve, DeviceKind, NamedCurve, RigConversion } from './types';

/** Where the DF list and conversions come from. They change as the database loads. */
export interface DfSource {
	compensations: NamedCurve[];
	conversions: RigConversion[];
}

type ConversionCategory = 'iem' | 'headphones';

/** Rig conversions come per IEMs or everything that sits on the pinna. */
export function conversionCategoryOf(kind: DeviceKind): ConversionCategory {
	return kind === 'iem' ? 'iem' : 'headphones';
}

/** A DF with a conversion taken back off it, so taking the result off a curve also converts it. */
function convertedDf(df: Curve, conversion: RigConversion): Curve {
	const gain = resample(conversion.curve.frequencies, conversion.curve.values, df.frequencies);
	return { ...df, values: df.values.map((value, index) => value - gain[index]) };
}

export class Dfs {
	private cache: { compensations: unknown; conversions: unknown; values: Map<string, number[] | null> } = { compensations: null, conversions: null, values: new Map() };

	constructor(private source: DfSource) {}

	/** A DF from the list by id, converting to the 5128 when asked and it has a conversion. */
	curve(df: string, kind: DeviceKind, convert: boolean): Curve | null {
		const curve = this.source.compensations.find((compensation) => compensation.id === df)?.curve ?? null;
		const conversion = convert ? this.conversion(df, kind) : null;
		return curve && conversion ? convertedDf(curve, conversion) : curve;
	}

	/** `curve` on the display grid. Kept until the DF list or the conversions change, since a
	 *  converted DF is a new curve each time and averages take hundreds of these. */
	onGrid(df: string, kind: DeviceKind, convert: boolean): number[] | null {
		const { compensations, conversions } = this.source;
		if (this.cache.compensations !== compensations || this.cache.conversions !== conversions) this.cache = { compensations, conversions, values: new Map() };
		const key = `${df} ${kind} ${convert}`;
		if (!this.cache.values.has(key)) {
			const curve = this.curve(df, kind, convert);
			this.cache.values.set(key, curve ? resample(curve.frequencies, curve.values) : null);
		}
		return this.cache.values.get(key)!;
	}

	/** The conversion to the 5128 that goes with a DF, for this kind of headphone. */
	conversion(df: string, kind: DeviceKind): RigConversion | null {
		return this.source.conversions.find((conversion) => conversion.from === df && conversion.category === conversionCategoryOf(kind)) ?? null;
	}

	/** The DF everything of a kind converts to, by id in the DF list. */
	referenceOf(kind: DeviceKind): string | null {
		return this.source.conversions.find((conversion) => conversion.category === conversionCategoryOf(kind))?.to ?? null;
	}

	/** Whether a DF lines up with the 5128 for this kind: it converts, or it's the 5128's own. */
	readsAsReference(df: string, kind: DeviceKind): boolean {
		return this.conversion(df, kind) !== null || this.referenceOf(kind) === df;
	}

	/** The DF's name in the list, or null when it isn't there. */
	nameOf(df: string): string | null {
		return this.source.compensations.find((compensation) => compensation.id === df)?.name ?? null;
	}

	/** Display grid values with a DF off, if there's one, leveled to their median. */
	takeOff(values: number[], df: string | null, kind: DeviceKind, convert: boolean): number[] {
		const field = df ? this.onGrid(df, kind, convert) : null;
		const compensated = field ? subtract(values, field) : values;
		return shift(compensated, -levelOf(compensated));
	}

	/** A compensated curve with a DF put back on, so it reads like that DF's rig. */
	putOn(curve: Curve, df: string, convert: boolean): Curve {
		const field = this.curve(df, curve.meta.kind, convert);
		if (!field) return curve;
		const added = resample(field.frequencies, field.values, curve.frequencies);
		return { ...curve, values: curve.values.map((value, index) => value + added[index]), meta: { ...curve.meta, domain: 'raw' } };
	}
}
