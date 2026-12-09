// Whether a row's stats card shows: while the pointer or focus is on the row.

export class StatsHover {
	open = $state(false);

	enter = () => {
		this.open = true;
	};

	leave = () => {
		this.open = false;
	};
}
