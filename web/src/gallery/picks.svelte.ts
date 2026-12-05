// Which variant is picked in each group, remembered in this browser.

const STORAGE_KEY = 'eq-studio-gallery-picks-v2';

function stored(): Record<string, string> {
	try {
		return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
	} catch {
		return {};
	}
}

class Picks {
	chosen = $state<Record<string, string>>(stored());

	choose(group: string, id: string): void {
		const next = { ...this.chosen };
		if (next[group] === id) delete next[group];
		else next[group] = id;
		this.chosen = next;
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		} catch {
			// Private windows can refuse storage. The picks just won't stick.
		}
	}

	clear(): void {
		this.chosen = {};
		try {
			localStorage.removeItem(STORAGE_KEY);
		} catch {
			// Nothing to clear.
		}
	}
}

export const picks = new Picks();
