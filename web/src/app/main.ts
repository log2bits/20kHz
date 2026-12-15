import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './theme.css';
import { mount } from 'svelte';
import App from './App.svelte';
import DesktopOnly from './DesktopOnly.svelte';
import { THEME_STORAGE_KEY } from '../lib/theme.svelte';
import { keepErrors } from '../lib/debugReport';

/** Every key the app has saved under. The theme is the only thing kept between visits now. */
const OWN_KEY_PREFIX = '20khz-';

/** Clears what older versions saved, like presets and the mode, so a reload starts fresh. */
function forgetOldSaves(): void {
	try {
		const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
		for (const key of keys) if (key?.startsWith(OWN_KEY_PREFIX) && key !== THEME_STORAGE_KEY) localStorage.removeItem(key);
	} catch {
		// Blocked storage has nothing saved to clear.
	}
}

forgetOldSaves();
keepErrors();

/** Phones and tablets, which have only touch. */
const TOUCH_ONLY = '(pointer: coarse) and (hover: none)';

mount(window.matchMedia(TOUCH_ONLY).matches ? DesktopOnly : App, { target: document.getElementById('app')! });

// In the dev server, `uiAudit()` in the console lists what's off the UI system on screen.
if (import.meta.env.DEV) void import('./ui/layoutAudit').then(({ uiAudit }) => Object.assign(window, { uiAudit }));
