// When a row's stats card shows: a moment after the pointer or focus arrives, so sweeping down
// the list doesn't flash a card for every row, and as soon as it leaves.

/** Long enough that sweeping down the list doesn't flash a card for every row. */
const SHOW_DELAY_MS = 400;

export class StatsHover {
	open = $state(false);
	private showing: ReturnType<typeof setTimeout> | undefined;

	enter = () => {
		clearTimeout(this.showing);
		this.showing = setTimeout(() => (this.open = true), SHOW_DELAY_MS);
	};

	leave = () => {
		clearTimeout(this.showing);
		this.open = false;
	};
}
