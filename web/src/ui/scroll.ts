// Some browsers give a scrollbar its own room and some draw it over the content, taking none.
// A .scroll-list pads by whatever its scrollbar leaves of the panel's padding, so its rows end in
// the same place either way.
export function measureScrollbar(list: HTMLElement) {
	const measure = () => list.style.setProperty('--scrollbar-room', `${list.offsetWidth - list.clientWidth}px`);
	measure();
	const observer = new ResizeObserver(measure);
	observer.observe(list);
	return () => observer.disconnect();
}
