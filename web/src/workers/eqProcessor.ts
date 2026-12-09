// The EQ as an AudioWorklet: a chain of biquads with the same coefficients the graphs draw, so
// a shelf's Q counts, which the browser's own BiquadFilterNode ignores. New coefficients take
// over between blocks and keep each filter's state, so dragging a filter doesn't click.

declare class AudioWorkletProcessor {
	readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

/** b0, b1, b2, a1, a2 for each filter, one after another. */
type Message = { coefficients: number[] };

const COEFFICIENTS_PER_FILTER = 5;
const STATE_PER_FILTER = 2;

class EqProcessor extends AudioWorkletProcessor {
	private coefficients = new Float64Array(0);
	/** Two numbers per filter per channel, for the transposed direct form II. */
	private states: Float64Array[] = [];

	constructor() {
		super();
		this.port.onmessage = (event: MessageEvent<Message>) => {
			const next = Float64Array.from(event.data.coefficients);
			if (next.length !== this.coefficients.length) this.states = [];
			this.coefficients = next;
		};
	}

	process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
		const input = inputs[0];
		const output = outputs[0];
		const filters = this.coefficients.length / COEFFICIENTS_PER_FILTER;
		for (let channel = 0; channel < output.length; channel++) {
			const source = input[channel] ?? input[0];
			const target = output[channel];
			if (!source) {
				target.fill(0);
				continue;
			}
			const state = (this.states[channel] ??= new Float64Array(filters * STATE_PER_FILTER));
			for (let index = 0; index < target.length; index++) {
				let sample = source[index];
				for (let filter = 0; filter < filters; filter++) {
					const at = filter * COEFFICIENTS_PER_FILTER;
					const memory = filter * STATE_PER_FILTER;
					const result = this.coefficients[at] * sample + state[memory];
					state[memory] = this.coefficients[at + 1] * sample - this.coefficients[at + 3] * result + state[memory + 1];
					state[memory + 1] = this.coefficients[at + 2] * sample - this.coefficients[at + 4] * result;
					sample = result;
				}
				target[index] = sample;
			}
		}
		return true;
	}
}

registerProcessor('eq', EqProcessor);

// A module, so its names stay its own.
export {};
