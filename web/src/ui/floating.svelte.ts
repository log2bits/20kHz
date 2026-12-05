// Floating panels: which one is in front, where each kind was last dragged, and Escape
// closing the one in front.

const POSITIONS_KEY = 'eq-studio-panel-positions';
/** Above the docked panels and the graph's own popover. */
const FIRST_LAYER = 20;

export interface Position {
	left: number;
	top: number;
}

function readPositions(): Record<string, Position> {
	try {
		return JSON.parse(localStorage.getItem(POSITIONS_KEY) ?? '{}');
	} catch {
		return {};
	}
}

class FloatingPanels {
	#layer = FIRST_LAYER;
	/** Open panels in front-to-back order, last in front, each with how to close it. */
	#open: { id: string; close: () => void }[] = [];
	#positions = readPositions();

	constructor() {
		if (typeof window !== 'undefined') window.addEventListener('keydown', (event) => this.#escape(event));
	}

	/** Puts a panel in front, and returns the layer to draw it on. */
	raise(id: string, close: () => void): number {
		this.#open = [...this.#open.filter((panel) => panel.id !== id), { id, close }];
		this.#layer += 1;
		return this.#layer;
	}

	closed(id: string): void {
		this.#open = this.#open.filter((panel) => panel.id !== id);
	}

	position(key: string): Position | undefined {
		return this.#positions[key];
	}

	remember(key: string, position: Position): void {
		this.#positions = { ...this.#positions, [key]: position };
		try {
			localStorage.setItem(POSITIONS_KEY, JSON.stringify(this.#positions));
		} catch {
			// Private windows can refuse storage. The panel just opens in its usual place.
		}
	}

	/** Escape closes the panel in front, unless focus is in a field outside the panels, like
	 *  the search box, which handles Escape itself. */
	#escape(event: KeyboardEvent): void {
		if (event.key !== 'Escape' || event.defaultPrevented || this.#open.length === 0) return;
		const target = event.target as HTMLElement;
		if (target.matches('input, textarea, select') && !target.closest('.floating')) return;
		this.#open.at(-1)?.close();
	}
}

export const floating = new FloatingPanels();

/** Moves an element to the end of the page, so no panel's overflow or stacking clips it. */
export function portal(node: HTMLElement) {
	document.body.appendChild(node);
	return () => node.remove();
}
