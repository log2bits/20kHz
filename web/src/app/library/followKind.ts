// Pointing at or adding a product of a kind the graph isn't on moves the graph to it: to that
// kind's DF when the graph shows only one kind, else just to that kind in use, so its preview is
// drawn on the right DF and its own preference bounds come on.

import { graphScale } from '../../lib/graphScale.svelte';
import { deviceMode } from '../../lib/deviceMode.svelte';
import { MODE_OF_KIND } from './results';
import type { HeadphoneKind } from '../../lib/types';
import type { Sources } from '../../lib/sources.svelte';

export function followKind(kind: HeadphoneKind, sources: Sources): void {
	if (graphScale.dfKind !== null && graphScale.dfKind !== kind) graphScale.set(kind);
	else if (deviceMode.deviceKind !== kind) sources.switchMode?.(MODE_OF_KIND[kind]);
}
