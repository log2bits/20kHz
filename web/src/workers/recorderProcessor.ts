// Records the mic for a measurement. While recording, it sends each block of the first channel
// to the page, which strings them together. It passes nothing on, so it can sit at the end of
// the mic's path without making a sound.

declare class AudioWorkletProcessor {
	readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

type Message = { recording: boolean };

class RecorderProcessor extends AudioWorkletProcessor {
	private recording = false;

	constructor() {
		super();
		this.port.onmessage = (event: MessageEvent<Message>) => {
			this.recording = event.data.recording;
		};
	}

	process(inputs: Float32Array[][]): boolean {
		const samples = inputs[0]?.[0];
		if (this.recording && samples) this.port.postMessage(samples.slice());
		return true;
	}
}

registerProcessor('recorder', RecorderProcessor);

// A module, so its names stay its own.
export {};
