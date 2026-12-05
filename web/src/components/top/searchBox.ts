// The search box is the one place to add curves from, so other buttons that add send focus there.

export const SEARCH_INPUT_ID = 'search';

export function focusSearch(): void {
	document.getElementById(SEARCH_INPUT_ID)?.focus();
}
