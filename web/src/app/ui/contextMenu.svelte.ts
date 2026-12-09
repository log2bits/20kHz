// The one right-click menu. Anything can open it at the pointer with its own items. Every item
// is also somewhere else in the app, since right-click is easy to miss.

export interface ContextItem {
	label: string;
	run: () => void;
	disabled?: boolean;
	/** Drawn with a check, like the filter type that's set. */
	checked?: boolean;
	/** Drawn in the warning color, like Remove. */
	danger?: boolean;
}

/** Items in groups, drawn with a line between each group. Empty groups are left out. */
export type ContextGroups = ContextItem[][];

class ContextMenu {
	at = $state<{ x: number; y: number } | null>(null);
	groups = $state.raw<ContextGroups>([]);

	/** Opens at the pointer in place of the browser's own menu. */
	open(event: MouseEvent, groups: ContextGroups): void {
		const kept = groups.filter((group) => group.length > 0);
		if (kept.length === 0) return;
		event.preventDefault();
		event.stopPropagation();
		this.groups = kept;
		this.at = { x: event.clientX, y: event.clientY };
	}

	close(): void {
		this.at = null;
	}
}

export const contextMenu = new ContextMenu();
