// A press outside a panel or menu closes it, and that press shouldn't also do what it would on
// what's under it, like adding a filter on the EQ graph. Each closes on its own listener, some
// before the graph hears the press and some after, so the one that closes marks the press, and
// the graph also looks for any still open.

let closingPress: Event | null = null;

/** Marks `event` as the press that closed a panel or menu. */
export function markClosingPress(event: Event): void {
	closingPress = event;
}

/** Panels and menus that a press outside closes, while they're on the page: popovers, a kept
 *  card like a preset's settings, and a dropdown's list. */
const CLOSING_ON_PRESS = '[data-popover], .card.interactive, [data-select-list]:popover-open';

/** Whether `event` closed a panel or menu, or will once it reaches one's listener. */
export function pressCloses(event: Event): boolean {
	return closingPress === event || document.querySelector(CLOSING_ON_PRESS) !== null;
}
