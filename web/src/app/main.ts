import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/500.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';
import './theme.css';
import { mount } from 'svelte';
import App from './App.svelte';
import DesktopOnly from './DesktopOnly.svelte';

/** Phones and tablets, which have only touch. */
const TOUCH_ONLY = '(pointer: coarse) and (hover: none)';

mount(window.matchMedia(TOUCH_ONLY).matches ? DesktopOnly : App, { target: document.getElementById('app')! });
