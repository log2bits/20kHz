<script lang="ts">
	// A small DAW-style knob. Drag up or down to turn it, hold Shift for fine steps, or use the
	// arrow keys. The arc shows where the value sits in `range`.

	let {
		value,
		range,
		limits = range,
		log = false,
		bipolar = false,
		label,
		disabled = false,
		resetTo,
		size = 22,
		onturn,
	}: {
		value: number;
		/** The span the arc covers and a full drag crosses. */
		range: [number, number];
		/** What the value may be turned to. */
		limits?: [number, number];
		log?: boolean;
		/** Draw the arc from the top, for values that go both ways from 0. */
		bipolar?: boolean;
		label: string;
		disabled?: boolean;
		/** Double-click sets this value. */
		resetTo?: number;
		/** Width and height in pixels. */
		size?: number;
		onturn: (value: number, phase: 'start' | 'move' | 'end') => void;
	} = $props();

	/** The arc's radius as a share of the knob's size, leaving room for its stroke. */
	const RADIUS_SHARE = 8 / 22;
	const radius = $derived(size * RADIUS_SHARE);
	const SWEEP_DEGREES = 270;
	const DRAG_PIXELS_FOR_FULL_RANGE = 160;
	const FINE_FACTOR = 10;
	const KEY_STEPS_FOR_FULL_RANGE = 100;

	/** 0 to 1 across `range`, on a log scale when `log`. */
	function toPosition(raw: number): number {
		const [low, high] = range;
		const position = log ? Math.log(raw / low) / Math.log(high / low) : (raw - low) / (high - low);
		return Math.min(1, Math.max(0, position));
	}

	function fromPosition(position: number): number {
		const [low, high] = range;
		const raw = log ? low * (high / low) ** position : low + position * (high - low);
		return Math.min(limits[1], Math.max(limits[0], raw));
	}

	/** A point on the knob's circle, with 0 degrees at the top. */
	function point(degrees: number): [number, number] {
		const radians = (degrees * Math.PI) / 180;
		return [size / 2 + radius * Math.sin(radians), size / 2 - radius * Math.cos(radians)];
	}

	function arc(fromDegrees: number, toDegrees: number): string {
		const [startX, startY] = point(Math.min(fromDegrees, toDegrees));
		const [endX, endY] = point(Math.max(fromDegrees, toDegrees));
		const large = Math.abs(toDegrees - fromDegrees) > 180 ? 1 : 0;
		return `M ${startX} ${startY} A ${radius} ${radius} 0 ${large} 1 ${endX} ${endY}`;
	}

	const angle = $derived(-SWEEP_DEGREES / 2 + toPosition(value) * SWEEP_DEGREES);
	const arcStart = $derived(bipolar ? -SWEEP_DEGREES / 2 + toPosition(0) * SWEEP_DEGREES : -SWEEP_DEGREES / 2);

	/** Where a press started. It only counts as a turn once the pointer moves, so a click
	 *  changes nothing. */
	let grab: { y: number; position: number; turning: boolean } | null = null;

	function down(event: PointerEvent & { currentTarget: SVGSVGElement }) {
		if (disabled) return;
		event.preventDefault();
		event.currentTarget.setPointerCapture(event.pointerId);
		grab = { y: event.clientY, position: toPosition(value), turning: false };
	}

	function positionAt(event: PointerEvent): number {
		const pixels = DRAG_PIXELS_FOR_FULL_RANGE * (event.shiftKey ? FINE_FACTOR : 1);
		return grab!.position + (grab!.y - event.clientY) / pixels;
	}

	function move(event: PointerEvent) {
		if (!grab) return;
		if (!grab.turning) {
			if (event.clientY === grab.y) return;
			grab.turning = true;
			onturn(value, 'start');
		}
		onturn(fromPosition(positionAt(event)), 'move');
	}

	function up(event: PointerEvent) {
		if (!grab) return;
		const turned = grab.turning;
		const next = fromPosition(positionAt(event));
		grab = null;
		if (turned) onturn(next, 'end');
	}

	function key(event: KeyboardEvent) {
		const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
		if (disabled || !direction) return;
		event.preventDefault();
		const step = direction / (KEY_STEPS_FOR_FULL_RANGE * (event.shiftKey ? FINE_FACTOR : 1));
		onturn(value, 'start');
		onturn(fromPosition(toPosition(value) + step), 'end');
	}

	function reset() {
		if (disabled || resetTo === undefined) return;
		onturn(value, 'start');
		onturn(resetTo, 'end');
	}
</script>

<svg
	class="knob"
	class:disabled
	width={size}
	height={size}
	viewBox="0 0 {size} {size}"
	role="slider"
	tabindex={disabled ? -1 : 0}
	aria-label={label}
	aria-valuenow={value}
	aria-valuemin={limits[0]}
	aria-valuemax={limits[1]}
	aria-disabled={disabled}
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={up}
	onkeydown={key}
	ondblclick={reset}
>
	<path d={arc(-SWEEP_DEGREES / 2, SWEEP_DEGREES / 2)} class="track" />
	{#if Math.abs(angle - arcStart) > 0.5}
		<path d={arc(arcStart, angle)} class="value" />
	{/if}
</svg>

<style>
	.knob {
		flex: none;
		cursor: ns-resize;
		touch-action: none;
		border-radius: 50%;
		corner-shape: round;
	}
	.knob:focus-visible {
		outline: 2px solid var(--knob);
		outline-offset: 1px;
	}
	.knob.disabled {
		cursor: default;
		opacity: 0.4;
	}
	path {
		fill: none;
		stroke-width: 3;
		stroke-linecap: round;
	}
	/* See-through, so the track reads the same on a plain, hovered or selected row. */
	.track {
		stroke: color-mix(in srgb, var(--text) 16%, transparent);
	}
	.value {
		stroke: var(--knob);
	}
</style>
