// Whether the page is at phone width, for layouts CSS alone can't switch.

/** Matches the stylesheet's phone breakpoint. */
const PHONE_QUERY = '(max-width: 800px)';

class Viewport {
	isPhone = $state(false);

	constructor() {
		const query = window.matchMedia(PHONE_QUERY);
		this.isPhone = query.matches;
		query.addEventListener('change', (event) => (this.isPhone = event.matches));
	}
}

export const viewport = new Viewport();
