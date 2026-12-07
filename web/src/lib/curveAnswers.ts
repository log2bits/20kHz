// What the EQ accounts for in a curve, asked as a yes or no question, since only the user
// knows whether a curve was measured in their own ears.

export interface CurveAnswers {
	/** Average the curve over how listeners' ears move its peaks and dips. */
	accountsForEars: boolean;
}
