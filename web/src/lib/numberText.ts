// Numbers typed into fields, and counts written out.

/** The number typed, or null for blank or anything that isn't one. */
export function numberOrNull(text: string): number | null {
	const value = Number(text);
	return text.trim() === '' || !Number.isFinite(value) ? null : value;
}

/** Every number in a list typed with commas or spaces between them. */
export function numberList(text: string): number[] {
	return text
		.split(/[,\s]+/)
		.map(numberOrNull)
		.filter((value): value is number => value !== null);
}

/** A level change to one decimal, with its sign, like +1.5 dB. */
export function decibelText(value: number): string {
	const rounded = Math.round(value * 10) / 10 || 0;
	return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

/** A count with its word, like "1 measurement" or "3 measurements". */
export function plural(count: number, word: string): string {
	return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/** A frequency in Hz below 1 kHz and in kHz above, like 250 Hz or 2.50 kHz. */
export function frequencyText(hertz: number, kilohertzDecimals = 2): string {
	return hertz >= 1000 ? `${(hertz / 1000).toFixed(kilohertzDecimals)} kHz` : `${hertz.toFixed(0)} Hz`;
}
