import { PSYCHOACOUSTIC, type Smoothing } from '../lib/curveMath';

export function smoothingLabel(smoothing: Smoothing): string {
	if (smoothing === PSYCHOACOUSTIC) return 'Psychoacoustic';
	return smoothing === 0 ? 'None' : `1/${smoothing} octave`;
}
