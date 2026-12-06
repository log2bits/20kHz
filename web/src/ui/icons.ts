// Every icon in the app, drawn on a 16 by 16 grid with round strokes. `filled` icons are drawn
// with fill instead of stroke.

export const ICONS = {
	plus: { path: 'M8 3v10M3 8h10' },
	cross: { path: 'M4.5 4.5l7 7M11.5 4.5l-7 7' },
	dots: { path: 'M3.5 8h.01M8 8h.01M12.5 8h.01', thick: true },
	sliders: { path: 'M2.5 5h5.75M11.75 5h1.75M2.5 11h1.75M7.75 11h5.75M11.75 5a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 1 1 3.5 0M7.75 11a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 1 1 3.5 0' },
	gear: { path: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4' },
	pin: { path: 'M5.5 2.5h5M6.5 2.5v4l-2 2.5h7l-2-2.5v-4M8 9v4.5' },
	download: { path: 'M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10' },
	search: { path: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.5 10.5l3 3' },
	sun: { path: 'M8 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1' },
	moon: { path: 'M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z' },
	question: { path: 'M6 5.7a2 2 0 1 1 2.9 1.8c-.6.3-.9.8-.9 1.5M8 11.4h.01' },
	link: { path: 'M6 3H3v10h10v-3M9 3h4v4M13 3 7 9' },
	back: { path: 'M10 3.5 5.5 8l4.5 4.5' },
	expand: { path: 'M10 3.5 5.5 8l4.5 4.5' },
	upload: { path: 'M8 13.5v-8M4.5 9 8 5.5 11.5 9M3 2.5h10' },
	folder: { path: 'M2 4.5h4l1.5 1.5H14v7H2z' },
	trash: { path: 'M3 4.5h10M6.5 4.5V2.5h3v2M4.5 4.5l.7 9h5.6l.7-9' },
	copy: { path: 'M6 6h7v7H6zM3.5 10V3.5H10' },
	refresh: { path: 'M13.4 8a5.4 5.4 0 1 1-5.4-5.4c1.51 0 2.96.6 4.04 1.65L13.4 5.6M13.4 2.6v3h-3' },
	unpin: { path: 'M5.5 2.5h5M6.5 2.5v4l-2 2.5h7l-2-2.5v-4M8 9v4.5M2.5 2.5l11 11' },
	export: { path: 'M8 10V2.5M5 5.5l3-3 3 3M3 9.5v4h10v-4' },
	similar: { path: 'M1.5 6.5c2-3.5 4-3.5 6.5 0s4.5 3.5 6.5 0M1.5 10.5c2-3.5 4-3.5 6.5 0s4.5 3.5 6.5 0' },
	check: { path: 'M3.5 8.5l3 3 6-7' },
	checkTwice: { path: 'M1 8.5l3 3 6-7M7.5 11.5l6.5-7.5' },
	exclamation: { path: 'M8 3v6M8 12.5h.01' },
	everyRow: { path: 'M2.5 4h11M2.5 8h11M2.5 12h11' },
} as const satisfies Record<string, { path: string; thick?: boolean }>;

export type IconName = keyof typeof ICONS;
