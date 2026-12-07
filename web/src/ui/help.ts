// Every help text in the app, in one place, so it reads the same wherever it shows. In the
// text, `code` is drawn as code and [words](url) is a link.

export interface HelpTopic {
	title: string;
	paragraphs: string[];
}

export const HELP = {
	about: {
		title: 'About EQ Studio',
		paragraphs: [
			'Search for headphones and targets to compare them on the graph. The EQ panel fits filters that move one curve toward another, inside what your EQ software can do.',
			'The ? buttons around the app explain each setting.',
			'[Diffuse fields](./diffuse-fields.html) explains the DF curves and how the database picks them.',
		],
	},
	curves: {
		title: 'Curves',
		paragraphs: [
			"Everything on the graph. Click a curve's color to make it faint or hide it. Its tag, like c1, is its name in expressions.",
			'A check means its DF is verified for its rig. A warning means no DF is known, so it is drawn raw. No mark means an analysis of its shape guessed the DF.',
			"Click a name to pick its line on the graph. The sliders button opens the curve's settings.",
			'Add curves with the search box at the top, or drop files anywhere on the page.',
		],
	},
	role: {
		title: 'Role',
		paragraphs: [
			'EQ fits filters that move this curve toward the target. Target is the curve the EQ aims for. Bounds are only for comparing, so they can be neither.',
			'Flat draws this curve as a straight line at 0 dB, with every other curve shown as its difference from it.',
		],
	},
	expression: {
		title: 'Expressions',
		paragraphs: [
			'Curves go by their tag, like c3. `avg(c1..c4)` averages a range, and `c3 + c1 - c2` adds the difference of c1 and c2 to c3.',
			'`min`, `max` and `sum` work like avg, and numbers add or scale.',
			'It uses each curve as drawn, with its DF off, smoothed and lined up.',
		],
	},
	df: {
		title: 'DF compensation',
		paragraphs: [
			'Every ear boosts sound around 3 kHz by 10 dB or more, and measurement rigs copy that. A diffuse field (DF) curve is what one rig\'s ear does on its own. Taking it off leaves what the headphone does, so curves from different rigs line up.',
			'Pick the rig the curve was measured on. If it has no big bump around 3 kHz, it is already compensated, so pick None.',
			'Guesses come from an algorithm that learned what each rig\'s measurements look like, from sites that name their rig. The percentage is how often guesses that sure were right on sites it never saw.',
			'Even with their DFs off, rigs still disagree a little. Match rigs, above the graph, evens that out.',
			'[How the app picks DFs](./diffuse-fields.html)',
		],
	},
	rigMatch: {
		title: 'Match rigs',
		paragraphs: [
			"Two rigs give different graphs of the same headphone, even with each rig's DF taken off. An IEM on a 711 coupler reads about 3 dB louder in the bass than on a B&K 5128, for one.",
			"Match rigs adds the gap between a curve's rig and the 5128 to the curve, so curves from any rig line up. The 5128 is the newer standard rig, so every curve reads as it would on one.",
			'The gap comes from hundreds of headphones measured on both rigs. For a 5128 curve that took a different DF off, it is the gap between the two DFs.',
			'Matched curves get a Rig matched pill. Switch it off here for every curve, or for one curve in its settings.',
		],
	},
	drawing: {
		title: 'Smoothing and lining up',
		paragraphs: [
			'Smoothing only changes the drawing. The EQ always fits the full detail.',
			"Psychoacoustic works like REW's. It's 1/3 octave below 100 Hz, narrowing to 1/6 octave above 1 kHz, and peaks count for more than dips.",
			'Lining up shifts the curve so pink noise through it sounds as loud as through a flat curve, like the others.',
		],
	},
	adjust: {
		title: 'Adjustments',
		paragraphs: [
			"These go on top of the curve, the same way squig.link's target tools work.",
			'Bass is a low shelf at 105 Hz. Tilt tilts the whole curve, in dB per octave. Treble is a high shelf at 2.5 kHz. Ear gain is a peak at 2.75 kHz.',
			'Drag a knob up or down, with Shift for fine steps, or type a number. Double-click a knob to set it back to 0.',
			'Paste a squig.link share link to copy its numbers.',
		],
	},
	similar: {
		title: 'Finding similar headphones',
		paragraphs: [
			"Products are ranked by RMS difference from this curve, 20 Hz to 10 kHz, with each curve's DF off, so what rig measured them matters less.",
			'Add average adds every measurement faint, plus a curve that averages them.',
		],
	},
	goal: {
		title: 'Goal',
		paragraphs: [
			'The EQ moves the curve on the left toward the target curve on the right.',
			"Curve picks what the EQ fits. As is fits the curve exactly. Best guess fits what the headphone most likely measures like, worked out from the whole database: how much real products differ at each frequency, and how much sites measuring one product disagree there. Where products differ a lot and sites agree, like the mids, the estimate is the measurement. Where sites disagree almost as much as products do, like the treble, part of a bump is put down to the measurement, so the EQ does less there. How much is believed depends only on the frequency, never on the curve. An average from several sites is trusted more. A measured target is estimated the same way. It needs a curve on its kind's reference rig or converted to it, and leaves anything else as measured. After EQ is still drawn on the measurement, so it shows the bumps the EQ left alone. In EQ mode the Likely range toggle draws a band in the After EQ color where the real headphone likely lands with the EQ on, one SD each side of the estimate, about 68% of the time. It's narrow where the database is sure and wide in the treble, where you'll land somewhere around the target rather than on it.",
		],
	},
	software: {
		title: 'Software',
		paragraphs: [
			'The EQ software the filters are for. It sets how many filters there are, their types and the values each one can take.',
			'Edit constraints opens every limit on the EQ, all editable: the filters, their ranges, their shapes, the volume and the fit. You can save the software part as a JSON file to load later.',
		],
	},
	filters: {
		title: 'Filters',
		paragraphs: [
			"The EQ's filters, fit so the curve marked EQ moves toward the target.",
			'Click a row or a numbered dot on the graph to turn its knobs. Scroll on a dot to change its Q.',
			'A pinned filter stays put and the others fit around it. Click the pin on a row, or double-click a dot, to pin or unpin it. Dragging a dot pins it where you drop it.',
			'Table has every filter with its limits, knockout and order.',
		],
	},
	result: {
		title: 'Result',
		paragraphs: [
			'Error is how far the curve sits from the target, before and after the EQ.',
			'Outside is the share of the fitted range that misses the target by more than 1.5 dB.',
			'Preamp is what to set the software\'s preamp to, when it has one.',
			'Stats has the rest, like the biggest boost and how long the solve took.',
		],
	},
	filterCount: {
		title: 'Maximum number of filters',
		paragraphs: [
			'Total filters is the most the solver may use. It uses as few as it needs.',
			'The type limits are the most of each type. Empty is no limit. The solver picks each filter\'s type itself and leaves out filters it doesn\'t need.',
		],
	},
	filterRanges: {
		title: 'Filter ranges',
		paragraphs: [
			"The lowest and highest value and the step each filter can take, set on every filter at once. A filter's Limits button in the table sets just that one.",
			'When the filters have their own ranges, these show the span of them all.',
		],
	},
	volume: {
		title: 'Volume',
		paragraphs: [
			'Keep the volume the same holds the EQ\'s average loudness at 0 dB. With a preamp, the preamp makes up the difference. Without one, the filters are fitted to average 0 dB.',
			'Avoid clipping keeps anything from ending up louder than it was. With a preamp, the preamp takes the EQ\'s highest point down to 0 dB. Without one, the filters only cut.',
			'Do nothing leaves loudness alone, so boosts can clip.',
		],
	},
	fit: {
		title: 'Filter shapes',
		paragraphs: [
			'These keep the filters the solver places sensible, inside the software\'s ranges. Narrow peaks chase measurement noise, shelves overshoot past Q 1, and the split keeps a low shelf low and a high shelf high.',
			'Pinned filters only follow the software\'s ranges.',
		],
	},
	fitRange: {
		title: 'Fit',
		paragraphs: [
			'The EQ only tries to match the target between these frequencies.',
			'The seed picks which random starts the search tries. The same inputs and seed always give the same EQ.',
		],
	},
	importPreset: {
		title: 'Import a preset',
		paragraphs: [
			'Loads an Equalizer APO, AutoEQ, Peace or squig.link preset as the EQ, with every filter pinned where the preset has it.',
			'Unpin filters to let the solver move them.',
		],
	},
	export: {
		title: 'Export',
		paragraphs: ['Copy the text into your EQ app, or download it as a file. Filters the solver left unused are left out.'],
	},
	bounds: {
		title: 'Bounds',
		paragraphs: ["Bounds are an upper and a lower curve, drawn as one shaded band, for seeing how curves sit against a preferred range. They are only for comparing in Curves. The EQ aims at a target curve, so bounds leave the graph in EQ and can't be picked as a target."],
	},
} as const satisfies Record<string, HelpTopic>;

export type HelpId = keyof typeof HELP;
