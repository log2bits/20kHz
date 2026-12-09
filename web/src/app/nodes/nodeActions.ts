// What the palette's nodes do to the library, and taking a step back out. Each one changes the
// curve the same way its settings in the Library would.
import { tagList } from '../../lib/expression';
import { DEFAULT_SMOOTHING, NO_COMPENSATION, isLine, type Library, type LibraryItem } from '../../lib/library.svelte';
import type { Sources } from '../../lib/sources.svelte';
import { NO_ADJUSTMENTS } from '../../lib/targetAdjust';
import type { NamedCurve } from '../../lib/types';
import type { StepKind } from './projectGraph';

/** The DF the fingerprint likes best for a curve, or the first in the list if it has no idea. */
export function likeliestDf(item: LibraryItem, sources: Sources, compensations: NamedCurve[]): string | null {
	const guessed = sources.dfGuesses(item).find((guess) => 'id' in guess && compensations.some((compensation) => compensation.id === guess.id));
	if (guessed && 'id' in guessed) return guessed.id;
	return compensations[0]?.id ?? null;
}

/** Turns a step on for a curve. Returns false when the step can't go on this curve. */
export function addStep(library: Library, item: LibraryItem, step: StepKind, df: string | null): boolean {
	switch (step) {
		case 'df':
			if (item.kind === 'expression' || !df) return false;
			if (item.df === NO_COMPENSATION) library.chooseDf(item.id, df);
			return true;
		case 'smooth':
			if (item.smoothing === 0) library.change(item.id, { smoothing: DEFAULT_SMOOTHING });
			return true;
		case 'level':
			if (!item.leveled) library.change(item.id, { leveled: true });
			return true;
		case 'adjust':
			return true;
	}
}

export function removeStep(library: Library, item: LibraryItem, step: StepKind): void {
	switch (step) {
		case 'df':
			library.chooseDf(item.id, NO_COMPENSATION);
			break;
		case 'smooth':
			library.change(item.id, { smoothing: 0 });
			break;
		case 'level':
			library.change(item.id, { leveled: false });
			break;
		case 'adjust':
			library.change(item.id, { adjust: { ...NO_ADJUSTMENTS } });
			break;
	}
}

/** Adds an expression without opening the library's popover for it, and returns it. */
function addQuietExpression(library: Library, expression: string, name: string): LibraryItem {
	const item = library.addExpression(expression, name);
	library.openId = null;
	return item;
}

/** The measured curves, the ones worth averaging. */
export function averageable(library: Library): LibraryItem[] {
	return library.items.filter((item) => item.kind === 'curve');
}

export function addAverage(library: Library): LibraryItem {
	return addQuietExpression(library, `avg(${tagList(averageable(library).map((item) => item.tag))})`, 'Average');
}

/** The picked curve minus another: the EQ's target if there is one, or else the first other line. */
export function addDifference(library: Library, item: LibraryItem): LibraryItem | null {
	const others = library.items.filter((other) => other.id !== item.id && isLine(other));
	const other = others.find((each) => each.id === library.eq.targetId) ?? others[0];
	if (!other) return null;
	return addQuietExpression(library, `c${item.tag} - c${other.tag}`, `${item.name} minus ${other.name}`);
}

export function addExpression(library: Library, item: LibraryItem | undefined): LibraryItem {
	return addQuietExpression(library, item ? `c${item.tag}` : 'avg(c1..c2)', 'Expression');
}
