// Dark (Catppuccin Mocha) or light (Catppuccin Latte). Dark is the default, and the choice is
// remembered in this browser. index.html applies it before the first paint.

export type Theme = 'dark' | 'light';

export const THEME_STORAGE_KEY = '20khz-theme';

function stored(): Theme {
	try {
		return localStorage.getItem(THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
	} catch {
		return 'dark';
	}
}

class ThemeChoice {
	current = $state<Theme>(stored());

	toggle(): void {
		this.current = this.current === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = this.current;
		try {
			localStorage.setItem(THEME_STORAGE_KEY, this.current);
		} catch {
			// Private windows can refuse storage. The choice just won't stick.
		}
	}
}

export const theme = new ThemeChoice();
