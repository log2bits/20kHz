// Panels written as data. A spec lists sections of fields, and SpecSections draws them with the
// shared field components, so a field looks the same in every panel. Values are functions, read
// as the panel draws, so they stay live.

import type { Choice, ChoiceGroup } from './SelectField.svelte';
import type { SegmentChoice } from './Segmented.svelte';
import type { HelpId } from './help';

interface FieldCommon {
	/** Fixed text, drawn in small caps. */
	label: string;
	title?: string;
	hidden?: () => boolean;
}

export type FieldSpec =
	| (FieldCommon & {
			kind: 'number';
			value: () => string | number;
			set: (text: string) => void;
			unit?: string;
			placeholder?: string;
			disabled?: () => boolean;
			invalid?: () => boolean;
	  })
	| (FieldCommon & { kind: 'select'; value: () => string | number; choices: () => (Choice | ChoiceGroup)[]; set: (value: string) => void })
	| (FieldCommon & { kind: 'segmented'; value: () => string; choices: SegmentChoice<string>[]; set: (value: string) => void; stretch?: boolean })
	| (FieldCommon & { kind: 'toggle'; value: () => boolean; set: (on: boolean) => void })
	| (FieldCommon & { kind: 'text'; value: () => string; set: (text: string) => void; placeholder?: string; mono?: boolean })
	/** Fields side by side, sharing the width. */
	| { kind: 'row'; fields: FieldSpec[]; hidden?: () => boolean }
	/** A line of text, like a note about the device. */
	| { kind: 'note'; text: () => string; tone?: 'muted' | 'danger'; hidden?: () => boolean };

export interface SectionSpec {
	title: string;
	help?: HelpId;
	/** A title with a line after it rather than a box. */
	rule?: boolean;
	hidden?: () => boolean;
	fields: FieldSpec[];
}
