// Ranks things from one pick between two at a time, like an eye exam. Each new one finds its
// place in the ranking so far by halving, so 5 presets take about 7 picks rather than all 10
// pairs. The order they come in and which side each lands on are shuffled, so neither gives
// anything away.

export interface Question<Item> {
	/** Heard as X and Y. */
	x: Item;
	y: Item;
}

export class BlindRanking<Item> {
	/** Best first. */
	private ranked: Item[];
	private waiting: Item[];
	private placing: Item | null = null;
	private low = 0;
	private high = 0;
	private placingIsX = true;
	/** Picks made so far. */
	answered = 0;

	private random: () => number;

	constructor(items: Item[], random: () => number = Math.random) {
		this.random = random;
		const shuffled = shuffle(items, random);
		this.ranked = shuffled.slice(0, 1);
		this.waiting = shuffled.slice(1);
		this.next();
	}

	/** About how many picks the whole ranking takes, for showing progress. */
	static picksFor(count: number): number {
		let picks = 0;
		for (let placed = 1; placed < count; placed++) picks += Math.ceil(Math.log2(placed + 1));
		return picks;
	}

	/** The pair to hear now, or null once everything's ranked. */
	get question(): Question<Item> | null {
		if (this.placing === null) return null;
		const other = this.ranked[this.middle];
		return this.placingIsX ? { x: this.placing, y: other } : { x: other, y: this.placing };
	}

	get done(): boolean {
		return this.placing === null;
	}

	/** Best first. Complete once `done`. */
	get ranking(): Item[] {
		return [...this.ranked];
	}

	answer(better: 'x' | 'y'): void {
		if (this.placing === null) return;
		this.answered++;
		const placingWon = (better === 'x') === this.placingIsX;
		if (placingWon) this.high = this.middle;
		else this.low = this.middle + 1;
		if (this.low < this.high) {
			this.placingIsX = this.random() < 0.5;
			return;
		}
		this.ranked.splice(this.low, 0, this.placing);
		this.next();
	}

	private get middle(): number {
		return Math.floor((this.low + this.high) / 2);
	}

	private next(): void {
		this.placing = this.waiting.shift() ?? null;
		this.low = 0;
		this.high = this.ranked.length;
		this.placingIsX = this.random() < 0.5;
	}
}

function shuffle<Item>(items: Item[], random: () => number): Item[] {
	const shuffled = [...items];
	for (let index = shuffled.length - 1; index > 0; index--) {
		const swap = Math.floor(random() * (index + 1));
		[shuffled[index], shuffled[swap]] = [shuffled[swap], shuffled[index]];
	}
	return shuffled;
}
