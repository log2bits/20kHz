// Every icon is a stroke drawn on a 16 by 16 box, except the device icons, which are 20 by 20.

export const ICONS = {
	search: 'M7 2.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM10.5 10.5l3 3',
	filter: 'M2.5 4h11M4.5 8h7M6.5 12h3',
	plus: 'M8 2.5v11M2.5 8h11',
	close: 'M4 4l8 8M12 4l-8 8',
	chevronRight: 'M6.5 4 10 8l-3.5 4',
	chevronDown: 'M4 6.5 8 10l4-3.5',
	check: 'M3.5 8.5l3 3 6-7',
	checkTwice: 'M1 8.5l3 3 6-7M7.5 11.5l6.5-7.5',
	exclamation: 'M8 3v6M8 12.5h.01',
	info: 'M8 1.8a6.2 6.2 0 1 1 0 12.4A6.2 6.2 0 0 1 8 1.8zM8 7.2v4M8 4.9h.01',
	file: 'M4 1.8h5l3 3v9.4H4zM9 1.8v3h3',
	link: 'M9 3h4v4M13 3 7 9M11 9.5V13H3V5h3.5',
	pin: 'M5.5 2.5h5M6.5 2.5v4l-2 2.5h7l-2-2.5v-4M8 9v4.5',
	download: 'M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10',
	upload: 'M8 13.5v-8M4.5 9 8 5.5 11.5 9M3 2.5h10',
	copy: 'M5.5 5.5h7v8h-7zM3.5 10.5v-8h7',
	grip: 'M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01',
	sliders: 'M2.5 5h5.75M11.75 5h1.75M2.5 11h1.75M7.75 11h5.75M11.75 5a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 1 1 3.5 0M7.75 11a1.75 1.75 0 1 1-3.5 0 1.75 1.75 0 1 1 3.5 0',
	sun: 'M8 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1 1M11.6 11.6l1 1M3.4 12.6l1-1M11.6 4.4l1-1',
	moon: 'M13 9.5A5.5 5.5 0 1 1 6.5 3a4.5 4.5 0 0 0 6.5 6.5z',
} as const;

export const DEVICE_ICONS = {
	headphones: 'M3.5 12V10a6.5 6.5 0 0 1 13 0v2M4 11.5h.8a1.2 1.2 0 0 1 1.2 1.2v3.1a1.2 1.2 0 0 1-1.2 1.2H4a1.2 1.2 0 0 1-1.2-1.2v-3.1A1.2 1.2 0 0 1 4 11.5zM15.2 11.5h.8a1.2 1.2 0 0 1 1.2 1.2v3.1a1.2 1.2 0 0 1-1.2 1.2h-.8a1.2 1.2 0 0 1-1.2-1.2v-3.1a1.2 1.2 0 0 1 1.2-1.2z',
	inEar: 'M7 4.5c3.6 0 6 2.2 6 5.3 0 2.8-2 4.6-4.6 4.6-1.4 0-2.4-.6-2.4-1.9V4.5zM9 14.4c0 1.6-.7 2.6-2 3.1M10 8.6a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
	speakers: 'M6 2.5h8a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 16V4A1.5 1.5 0 0 1 6 2.5zM10 9.4a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6zM10 5a1 1 0 1 1 0 2 1 1 0 0 1 0-2z',
} as const;

export type IconName = keyof typeof ICONS;
export type DeviceIconName = keyof typeof DEVICE_ICONS;
