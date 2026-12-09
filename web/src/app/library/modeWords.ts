// How each mode is named in a sentence, its icon, and the words its screens ask with.
import type { DeviceMode } from '../../lib/deviceMode.svelte';
import type { DeviceIconName } from '../ui/icons';

interface ModeWords {
	noun: string;
	product: string;
	/** One product, as said in a sentence like "This in-ear sounds better than...". */
	one: string;
	products: string;
	icon: DeviceIconName;
	/** The search box's placeholder. */
	search: string;
	/** The EQ screen's first question, its menu's placeholder, and the button for an empty graph. */
	question: string;
	pick: string;
	add: string;
}

export const MODE_WORDS: Record<DeviceMode, ModeWords> = {
	headphones: {
		noun: 'headphones',
		product: 'headphone',
		one: 'headphone',
		products: 'headphones',
		icon: 'headphones',
		search: 'Search headphones, brands, targets',
		question: 'Which headphone?',
		pick: 'Pick a headphone',
		add: 'Add a headphone from the library',
	},
	iem: {
		noun: 'in-ear',
		product: 'in-ear product',
		one: 'in-ear',
		products: 'in-ears',
		icon: 'inEar',
		search: 'Search in-ears, brands, targets',
		question: 'Which in-ear?',
		pick: 'Pick an in-ear',
		add: 'Add an in-ear from the library',
	},
	speakers: {
		noun: 'speakers',
		product: 'speaker',
		one: 'speaker',
		products: 'speakers',
		icon: 'speakers',
		search: 'Search room targets',
		question: 'Which speaker?',
		pick: 'Pick a speaker measurement',
		add: 'Add a mic measurement in the library',
	},
	raw: {
		noun: 'raw',
		product: 'raw curve',
		one: 'curve',
		products: 'raw curves',
		icon: 'raw',
		search: 'Search targets, ear responses',
		question: 'Which curve?',
		pick: 'Pick a curve',
		add: 'Add a curve from the library',
	},
};
