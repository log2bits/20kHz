// The audio graph the user builds in Nodes, kept in this browser. It starts as the player
// through the EQ to the output, which is what the browser can run. The desktop app's inputs and
// effects can be added too, and show what they'll do once it exists.

import { playerPath, templateSetup, type AudioNodeData, type AudioNodeKind, type AudioSetup, type AudioWire, type TemplateId } from './audioRouting';

const STORAGE_KEY = '20khz-audio-graph';

const NEW_NAMES: Record<AudioNodeKind, string> = {
	player: 'Player',
	virtualDevice: 'Virtual device',
	app: 'App',
	mic: 'Microphone',
	speakersInFront: 'Speakers in front',
	eq: 'EQ',
	gain: 'Gain',
	mix: 'Mix',
	output: 'Output',
};

const newId = () => crypto.randomUUID();

function stored(): AudioSetup {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
		if (parsed && typeof parsed === 'object' && Array.isArray((parsed as AudioSetup).nodes) && Array.isArray((parsed as AudioSetup).wires)) return parsed as AudioSetup;
	} catch {
		// Unreadable or blocked storage starts over from the template below.
	}
	return templateSetup('browser', newId);
}

export class AudioGraph {
	nodes = $state<AudioNodeData[]>([]);
	wires = $state<AudioWire[]>([]);
	/** What the browser's player goes through, which the player follows. */
	readonly playerPath = $derived(playerPath({ nodes: this.nodes, wires: this.wires }));

	constructor() {
		const setup = stored();
		this.nodes = setup.nodes;
		this.wires = setup.wires;
	}

	find(id: string | null): AudioNodeData | undefined {
		return this.nodes.find((node) => node.id === id);
	}

	add(kind: AudioNodeKind): AudioNodeData {
		const node: AudioNodeData = { id: newId(), kind, name: NEW_NAMES[kind] };
		if (kind === 'eq') node.presetId = null;
		if (kind === 'gain') node.gainDb = 0;
		this.nodes.push(node);
		this.save();
		return node;
	}

	change(id: string, change: Partial<Omit<AudioNodeData, 'id' | 'kind'>>): void {
		const node = this.find(id);
		if (!node) return;
		Object.assign(node, change);
		this.save();
	}

	remove(id: string): void {
		this.nodes = this.nodes.filter((node) => node.id !== id);
		this.wires = this.wires.filter((wire) => wire.from !== id && wire.to !== id);
		this.save();
	}

	/** Sends `from` into `to`, unless that's already so or would feed a node into itself. */
	connect(from: string, to: string): void {
		if (from === to || this.wires.some((wire) => wire.from === from && wire.to === to) || this.reaches(to, from)) return;
		this.wires.push({ from, to });
		this.save();
	}

	disconnect(from: string, to: string): void {
		this.wires = this.wires.filter((wire) => wire.from !== from || wire.to !== to);
		this.save();
	}

	/** Replaces everything with a template's setup. */
	useTemplate(template: TemplateId): void {
		const setup = templateSetup(template, newId);
		this.nodes = setup.nodes;
		this.wires = setup.wires;
		this.save();
	}

	/** Whether sound from `from` gets to `to` along the wires. */
	private reaches(from: string, to: string): boolean {
		const seen = new Set<string>();
		const queue = [from];
		while (queue.length > 0) {
			const id = queue.shift()!;
			if (id === to) return true;
			if (seen.has(id)) continue;
			seen.add(id);
			queue.push(...this.wires.filter((wire) => wire.from === id).map((wire) => wire.to));
		}
		return false;
	}

	private save(): void {
		try {
			localStorage.setItem(STORAGE_KEY, JSON.stringify($state.snapshot({ nodes: this.nodes, wires: this.wires })));
		} catch {
			// Without storage the graph lasts until the tab closes.
		}
	}
}
