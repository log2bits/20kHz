// How each mode is named in a sentence, and its icon.
import type { DeviceMode } from '../../lib/deviceMode.svelte';
import type { DeviceIconName } from '../ui/icons';

export const MODE_WORDS: Record<DeviceMode, { noun: string; product: string; products: string; icon: DeviceIconName }> = {
	headphones: { noun: 'headphones', product: 'headphone', products: 'headphones', icon: 'headphones' },
	iem: { noun: 'in-ear', product: 'in-ear product', products: 'in-ears', icon: 'inEar' },
	raw: { noun: 'raw', product: 'raw curve', products: 'raw curves', icon: 'speakers' },
};
