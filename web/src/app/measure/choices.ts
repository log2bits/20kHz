import type { Speakers } from '../../lib/measure/measurement';

export const SPEAKER_CHOICES: { value: Speakers; label: string }[] = [
	{ value: 'left', label: 'Left' },
	{ value: 'both', label: 'Both' },
	{ value: 'right', label: 'Right' },
];
