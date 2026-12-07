// What the EQ accounts for in a curve, asked as yes or no questions, since only the user knows
// whether a curve is their own pair or was measured in their own ears.

export interface CurveAnswers {
	/** Average the curve over how listeners' ears move its peaks and dips. */
	accountsForEars: boolean;
	/** Lean the curve toward a typical product where sites measuring one product disagree. */
	accountsForErrors: boolean;
}
