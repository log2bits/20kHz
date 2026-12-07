// What only the user knows about a curve, asked as yes or no questions. The answers pick how
// the curve gets adjusted before the EQ fits it.

export interface CurveAnswers {
	/** A measurement of the listener's own pair, so its bumps are real. */
	ownPair: boolean;
	/** Measured in the listener's own ears, like with in-ear mics, so their ears are in it. */
	ownEars: boolean;
	/** For an upload, how many sites it averages. The database knows its own. */
	sites: number;
}

export const NO_ANSWERS: CurveAnswers = { ownPair: false, ownEars: false, sites: 1 };
