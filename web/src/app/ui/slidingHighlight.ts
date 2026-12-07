// One highlight for a row of choices that slides to the choice that's on, rather than each
// choice lighting its own background. The row draws it as its ::before, placed by the custom
// properties set here, so it follows the choice wherever the layout puts it.

const ON_CHOICE = ':scope > .on';

export function slidingHighlight(row: HTMLElement) {
	row.classList.add('sliding-highlight');
	const place = () => {
		const on = row.querySelector<HTMLElement>(ON_CHOICE);
		row.style.setProperty('--highlight-left', `${on?.offsetLeft ?? 0}px`);
		row.style.setProperty('--highlight-top', `${on?.offsetTop ?? 0}px`);
		row.style.setProperty('--highlight-width', `${on?.offsetWidth ?? 0}px`);
		row.style.setProperty('--highlight-height', `${on?.offsetHeight ?? 0}px`);
	};
	place();
	// Only once it's in place does it slide, so it doesn't sweep in from the corner on its
	// first showing.
	const frame = requestAnimationFrame(() => row.classList.add('sliding-highlight-ready'));
	const resizes = new ResizeObserver(place);
	resizes.observe(row);
	const changes = new MutationObserver(place);
	changes.observe(row, { subtree: true, attributes: true, attributeFilter: ['class'] });
	return {
		destroy() {
			cancelAnimationFrame(frame);
			resizes.disconnect();
			changes.disconnect();
		},
	};
}
