// Measures what's on screen against the UI system, for checking a change in the dev server:
// `uiAudit()` in the console lists what's off. Screenshots don't show a 4px slip or a doubled
// inset, so this reads the boxes' real positions instead. It only runs when called, in dev.
//
// What it checks, in every visible panel:
// - text: each row's first text or icon starts an inset in from its box, plus its depth's indent
// - column: rows, fields and titles start at the panel's content edge, not pushed in
// - rhythm: boxes in a column sit a gap (4), a group (16) or touching (0) apart
// - height: controls, fields, title rows and pills are a control tall (32), legend pills 24
// - wrap: a control, title, label or number that should stay on one line wraps
// - clip: a name, title or button's words cut short, text past its box with no ellipsis, or a
//   floating panel off the window
// - overlap: two boxes in the same row or column cover each other
// - emphasis: more than one boxed button in one panel
// - float: a hover card isn't a margin (8) past the side panel

import { CONTROL, GAP, GROUP, GUTTER, INDENT, INSET, LINE, MARGIN } from './geometry';

export interface AuditIssue {
	rule: 'text' | 'column' | 'rhythm' | 'height' | 'wrap' | 'clip' | 'overlap' | 'emphasis' | 'float';
	where: string;
	detail: string;
}

const LEGEND_ROW = 24;
const TOLERANCE = 1;
/** A section after another sits this much closer, so the gap you see above its title is a group. */
const SECTION_GAP = GROUP + (LINE - CONTROL) / 2;
const RHYTHM = [0, GAP, SECTION_GAP, GROUP];
const ROWS = '.title-row, .caption-row, .list-row, .field, .note, .value';
const ONE_LINE = '.control, .title-row, .caption-row, .list-row .label, .field .name, .pills';

function visible(element: Element): boolean {
	const box = element.getBoundingClientRect();
	if (box.width === 0 || box.height === 0) return false;
	const style = getComputedStyle(element);
	return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
}

/** A short name for an element: its tag and classes, a parent's, and the start of its text. */
function where(element: Element): string {
	const name = (each: Element) => each.tagName.toLowerCase() + [...each.classList].filter((c) => !c.startsWith('svelte-')).map((c) => `.${c}`).join('');
	const parent = element.parentElement ? `${name(element.parentElement)} > ` : '';
	const text = (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 32);
	return `${parent}${name(element)}${text ? ` "${text}"` : ''}`;
}

function near(value: number, wanted: number): boolean {
	return Math.abs(value - wanted) <= TOLERANCE;
}

/** Where the first text or icon inside an element starts, or null with none showing. */
function contentLeft(element: Element): number | null {
	const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
		acceptNode: (node) => {
			if (node.nodeType === Node.TEXT_NODE) return node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
			return (node as Element).tagName.toLowerCase() === 'svg' && visible(node as Element) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
		},
	});
	const first = walker.nextNode();
	if (!first) return null;
	if (first.nodeType === Node.TEXT_NODE) {
		const range = document.createRange();
		range.selectNodeContents(first);
		const box = range.getBoundingClientRect();
		return box.width ? box.left : null;
	}
	return (first as Element).getBoundingClientRect().left;
}

function depthOf(element: Element): number {
	return Number(getComputedStyle(element).getPropertyValue('--depth')) || 0;
}

function inFlow(element: Element): boolean {
	const position = getComputedStyle(element).position;
	return visible(element) && position !== 'absolute' && position !== 'fixed';
}

function auditPanel(panel: Element, issues: AuditIssue[]): void {
	const box = panel.getBoundingClientRect();
	const edge = box.left + GUTTER;

	for (const row of panel.querySelectorAll(ROWS)) {
		if (!visible(row) || row.closest('.panel') !== panel) continue;
		const rowBox = row.getBoundingClientRect();
		// A row in the panel's own column: its box starts at the content edge.
		const inColumn = near(rowBox.left, edge);
		const nested = row.parentElement?.closest('.setting, .control, .pills, .inline, [role=grid], table, svg');
		if (!inColumn && !nested && row.matches('.title-row, .field, .list-row') && rowBox.left > edge + TOLERANCE)
			issues.push({ rule: 'column', where: where(row), detail: `starts ${Math.round(rowBox.left - edge)}px in from the panel's content edge` });
		// Its first text or icon sits an inset in, plus its depth's indent. A field's is its name.
		const textOf = row.matches('.field') ? row.querySelector('.name') : row;
		const left = textOf ? contentLeft(textOf) : null;
		if (inColumn && left !== null && !row.matches('.field')) {
			const wanted = rowBox.left + INSET + depthOf(row) * INDENT;
			if (!near(left, wanted) && !(row.matches('.list-row') && left > wanted)) issues.push({ rule: 'text', where: where(row), detail: `text starts ${Math.round(left - rowBox.left)}px in, wanted ${INSET + depthOf(row) * INDENT}` });
		}
		if (inColumn && row.matches('.field') && left !== null && !near(left, rowBox.left + INSET)) issues.push({ rule: 'text', where: where(row), detail: `name starts ${Math.round(left - rowBox.left)}px in, wanted ${INSET}` });
	}

	// Columns: the panel itself, its stacks and its sections.
	const columns = [panel, ...panel.querySelectorAll('.stack, .section')].filter((column) => column === panel || column.closest('.panel') === panel);
	for (const column of columns) {
		if (!visible(column) || getComputedStyle(column).flexDirection !== 'column') continue;
		const children = [...column.children].filter(inFlow);
		for (let index = 1; index < children.length; index++) {
			const above = children[index - 1].getBoundingClientRect();
			const below = children[index].getBoundingClientRect();
			const gap = Math.round(below.top - above.bottom);
			// A divider takes a gap of its own each side, which is the rule.
			const byDivider = children[index].matches('.divider') || children[index - 1].matches('.divider');
			if (!byDivider && !RHYTHM.some((wanted) => near(gap, wanted))) issues.push({ rule: 'rhythm', where: where(children[index]), detail: `${gap}px under ${where(children[index - 1])}, wanted ${RHYTHM.join(', ')}` });
			if (gap < -TOLERANCE) issues.push({ rule: 'overlap', where: where(children[index]), detail: `covers ${where(children[index - 1])} by ${-gap}px` });
		}
	}
	for (const line of panel.querySelectorAll('.inline')) {
		if (!visible(line) || line.closest('.panel') !== panel) continue;
		const children = [...line.children].filter(inFlow);
		for (let index = 1; index < children.length; index++) {
			const left = children[index - 1].getBoundingClientRect();
			const right = children[index].getBoundingClientRect();
			if (right.left < left.right - TOLERANCE && right.top < left.bottom && left.top < right.bottom) issues.push({ rule: 'overlap', where: where(children[index]), detail: `covers ${where(children[index - 1])}` });
		}
	}

	for (const element of panel.querySelectorAll('.control, .field, .title-row, .pills')) {
		if (!visible(element) || element.closest('.panel') !== panel || element.closest('.legend')) continue;
		const height = Math.round(element.getBoundingClientRect().height);
		const wraps = element.matches(ONE_LINE) && height > CONTROL + TOLERANCE;
		if (!near(height, CONTROL) && !near(height, LEGEND_ROW) && !wraps && !element.matches('.control.side, .field-box'))
			issues.push({ rule: 'height', where: where(element), detail: `${height}px tall, wanted ${CONTROL}` });
	}

	// Wrapping is read from the text itself: its lines, not the box's height, since some boxes are
	// tall on purpose.
	for (const element of panel.querySelectorAll(ONE_LINE)) {
		if (!visible(element) || element.closest('.panel') !== panel) continue;
		let top = Infinity;
		let bottom = -Infinity;
		let broken = false;
		let tallest = 0;
		const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (!node.textContent?.trim()) continue;
			const range = document.createRange();
			range.selectNodeContents(node);
			const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
			// One piece of text on two lines has rects whose tops differ by about a line.
			if (rects.some((rect) => rect.top > rects[0].top + rect.height / 2)) broken = true;
			for (const rect of rects) {
				tallest = Math.max(tallest, rect.height);
				top = Math.min(top, rect.top);
				bottom = Math.max(bottom, rect.bottom);
			}
		}
		if ((broken || bottom - top > tallest * 1.6) && !element.querySelector('.stack, .hint, .times')) issues.push({ rule: 'wrap', where: where(element), detail: `its text runs over ${Math.round((bottom - top) / tallest)} lines` });
	}

	for (const element of panel.querySelectorAll('*')) {
		if (!visible(element) || element.children.length > 0 || !(element.textContent ?? '').trim()) continue;
		const style = getComputedStyle(element);
		if (style.textOverflow === 'ellipsis' || style.overflowX === 'auto' || style.overflowX === 'scroll') continue;
		if (element.scrollWidth > element.clientWidth + TOLERANCE && style.overflowX === 'hidden') issues.push({ rule: 'clip', where: where(element), detail: `text is cut off with no ellipsis` });
	}

	// A setting's name, a title or a button's words are never cut short. A long product name in a
	// list row may be, with its ellipsis.
	for (const element of panel.querySelectorAll('.field .name .label, .field .name, .title-row .label, .title-row h3, .control, .caption-row')) {
		if (!visible(element) || element.closest('.panel') !== panel || element.closest('.list-row')) continue;
		if (element.scrollWidth > element.clientWidth + TOLERANCE) issues.push({ rule: 'clip', where: where(element), detail: `cut short: needs ${element.scrollWidth}px, has ${element.clientWidth}` });
	}

	const boxed = [...panel.querySelectorAll('button.control:not(.quiet):not(.picked):not(.side)')].filter(
		(button) => visible(button) && button.closest('.panel') === panel && !button.closest('.dropdown, .pills, .setting') && !button.matches('[aria-haspopup], .square, :disabled'),
	);
	if (boxed.length > 1) issues.push({ rule: 'emphasis', where: where(panel), detail: `${boxed.length} boxed buttons: ${boxed.map((button) => `"${(button.textContent ?? '').trim()}"`).join(', ')}. One per panel; make the rest quiet` });
}

/** Everything off the UI system on screen now, or under `root`. Logs a table too. */
export function uiAudit(root: ParentNode = document): AuditIssue[] {
	const issues: AuditIssue[] = [];
	for (const panel of root.querySelectorAll('.panel')) if (visible(panel)) auditPanel(panel, issues);

	for (const floating of root.querySelectorAll('.panel.floating')) {
		if (!visible(floating)) continue;
		const box = floating.getBoundingClientRect();
		if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) issues.push({ rule: 'clip', where: where(floating), detail: 'runs off the window' });
	}
	const side = document.querySelector('.side-panel');
	for (const card of root.querySelectorAll('.card.panel.floating')) {
		if (!visible(card) || !side) continue;
		const gap = Math.round(card.getBoundingClientRect().left - side.getBoundingClientRect().right);
		if (gap > 0 && !near(gap, MARGIN)) issues.push({ rule: 'float', where: where(card), detail: `${gap}px past the side panel, wanted ${MARGIN}` });
	}

	const seen = new Set<string>();
	const unique = issues.filter((issue) => {
		const key = `${issue.rule}|${issue.where}|${issue.detail}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
	console.table(unique);
	return unique;
}
