// Whether a row's stats card shows: while the pointer or focus is on the row or on the card.

/** Time to cross the gap from the row to the card before it closes. */
const CROSSING_MS = 150;

export class StatsHover {
	open = $state(false);
	private closing: ReturnType<typeof setTimeout> | undefined;

	enter = () => {
		clearTimeout(this.closing);
		this.open = true;
	};

	leave = () => {
		clearTimeout(this.closing);
		this.closing = setTimeout(() => (this.open = false), CROSSING_MS);
	};
}
