// Whether a row's stats card shows: while the pointer or focus is on the row or on the card.
// Only one card shows at a time, so moving fast down the list doesn't leave a trail of them.

/** Time to cross the gap from the row to the card before it closes. */
const CROSSING_MS = 150;

let shown: StatsHover | null = null;

export class StatsHover {
	open = $state(false);
	private closing: ReturnType<typeof setTimeout> | undefined;

	enter = () => {
		clearTimeout(this.closing);
		if (shown && shown !== this) shown.close();
		shown = this;
		this.open = true;
	};

	leave = () => {
		clearTimeout(this.closing);
		this.closing = setTimeout(this.close, CROSSING_MS);
	};

	private close = () => {
		clearTimeout(this.closing);
		this.open = false;
		if (shown === this) shown = null;
	};
}
