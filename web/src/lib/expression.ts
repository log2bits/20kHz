// Plain-text math on the curves in the list, like "avg(c1..c5)" or "c3 + c1 - c2". Curves are
// named by the tag shown next to them. Every curve is an array of dB values on one shared
// grid, so math works point by point, and a plain number applies at every point.

export type Expression =
	| { type: 'number'; value: number }
	| { type: 'curve'; tag: number }
	| { type: 'range'; from: number; to: number }
	| { type: 'negate'; operand: Expression }
	| { type: 'binary'; operator: '+' | '-' | '*' | '/'; left: Expression; right: Expression }
	| { type: 'call'; name: FunctionName; args: Expression[] };

const FUNCTIONS = ['avg', 'min', 'max', 'sum'] as const;
type FunctionName = (typeof FUNCTIONS)[number];
const FUNCTION_ALIASES: Record<string, FunctionName> = { avg: 'avg', mean: 'avg', average: 'avg', min: 'min', max: 'max', sum: 'sum' };
const CURVE_TAG = /^c(\d+)$/;

export class ExpressionError extends Error {}

type Token = { kind: 'number'; value: number } | { kind: 'name'; text: string } | { kind: 'symbol'; text: string };

const SYMBOLS = ['..', '+', '-', '*', '/', '(', ')', ','];

function tokenize(text: string): Token[] {
	const tokens: Token[] = [];
	let position = 0;
	while (position < text.length) {
		const rest = text.slice(position);
		const space = /^\s+/.exec(rest);
		if (space) {
			position += space[0].length;
			continue;
		}
		const number = /^(\d+\.?\d*|\.\d+)/.exec(rest);
		// "c1..c5" must not read "1." as a number.
		if (number && !rest.startsWith(`${number[0]}.`)) {
			tokens.push({ kind: 'number', value: Number(number[0]) });
			position += number[0].length;
			continue;
		}
		const name = /^[a-z_][a-z0-9_]*/i.exec(rest);
		if (name) {
			tokens.push({ kind: 'name', text: name[0].toLowerCase() });
			position += name[0].length;
			continue;
		}
		const integer = /^\d+/.exec(rest);
		if (integer) {
			tokens.push({ kind: 'number', value: Number(integer[0]) });
			position += integer[0].length;
			continue;
		}
		const symbol = SYMBOLS.find((candidate) => rest.startsWith(candidate));
		if (!symbol) throw new ExpressionError(`Didn't expect "${rest[0]}"`);
		tokens.push({ kind: 'symbol', text: symbol });
		position += symbol.length;
	}
	return tokens;
}

/** Reads an expression. Throws ExpressionError with a short reason when it can't. */
export function parse(text: string): Expression {
	const tokens = tokenize(text);
	let position = 0;
	const peek = () => tokens[position];
	const isSymbol = (symbol: string) => peek()?.kind === 'symbol' && (peek() as { text: string }).text === symbol;
	const expect = (symbol: string) => {
		if (!isSymbol(symbol)) throw new ExpressionError(`Expected "${symbol}"`);
		position++;
	};

	function sum(): Expression {
		let left = product();
		while (isSymbol('+') || isSymbol('-')) {
			const operator = (tokens[position++] as { text: '+' | '-' }).text;
			left = { type: 'binary', operator, left, right: product() };
		}
		return left;
	}

	function product(): Expression {
		let left = unary();
		while (isSymbol('*') || isSymbol('/')) {
			const operator = (tokens[position++] as { text: '*' | '/' }).text;
			left = { type: 'binary', operator, left, right: unary() };
		}
		return left;
	}

	function unary(): Expression {
		if (isSymbol('-')) {
			position++;
			return { type: 'negate', operand: unary() };
		}
		return primary();
	}

	function curveTag(token: Token | undefined): number | null {
		if (token?.kind !== 'name') return null;
		const match = CURVE_TAG.exec(token.text);
		return match ? Number(match[1]) : null;
	}

	function primary(): Expression {
		const token = peek();
		if (!token) throw new ExpressionError('Ends too early');
		if (token.kind === 'number') {
			position++;
			return { type: 'number', value: token.value };
		}
		if (isSymbol('(')) {
			position++;
			const inner = sum();
			expect(')');
			return inner;
		}
		if (token.kind === 'name') {
			position++;
			const tag = curveTag(token);
			if (tag !== null) {
				if (!isSymbol('..')) return { type: 'curve', tag };
				position++;
				const end = curveTag(peek());
				if (end === null) throw new ExpressionError(`A range goes from one curve to another, like c${tag}..c${tag + 3}`);
				position++;
				return { type: 'range', from: Math.min(tag, end), to: Math.max(tag, end) };
			}
			const name = FUNCTION_ALIASES[token.text];
			if (!name) throw new ExpressionError(`"${token.text}" isn't a curve or a function. Curves are c1, c2 and so on.`);
			expect('(');
			const args: Expression[] = [];
			if (!isSymbol(')')) {
				args.push(sum());
				while (isSymbol(',')) {
					position++;
					args.push(sum());
				}
			}
			expect(')');
			if (args.length === 0) throw new ExpressionError(`${name}() needs at least one curve`);
			return { type: 'call', name, args };
		}
		throw new ExpressionError(`Didn't expect "${token.text}"`);
	}

	if (tokens.length === 0) throw new ExpressionError('Type an expression, like avg(c1..c3)');
	const expression = sum();
	if (position < tokens.length) {
		const extra = tokens[position];
		throw new ExpressionError(`Didn't expect "${extra.kind === 'number' ? extra.value : extra.text}"`);
	}
	return expression;
}

/** The tags of every curve an expression reads, with ranges filled in from `existing`. */
export function references(expression: Expression, existing: number[]): number[] {
	switch (expression.type) {
		case 'number':
			return [];
		case 'curve':
			return [expression.tag];
		case 'range':
			return existing.filter((tag) => tag >= expression.from && tag <= expression.to);
		case 'negate':
			return references(expression.operand, existing);
		case 'binary':
			return [...references(expression.left, existing), ...references(expression.right, existing)];
		case 'call':
			return expression.args.flatMap((arg) => references(arg, existing));
	}
}

type Value = number | number[];

/** Runs an expression on curves of `length` points, looked up by tag. A range takes the
 *  curves that exist in it, so removing one from the list drops it from an average. */
export function evaluate(expression: Expression, curves: Map<number, number[]>, length: number): number[] {
	const result = valueOf(expression, curves);
	return typeof result === 'number' ? new Array(length).fill(result) : result;
}

function valueOf(expression: Expression, curves: Map<number, number[]>): Value {
	switch (expression.type) {
		case 'number':
			return expression.value;
		case 'curve': {
			const values = curves.get(expression.tag);
			if (!values) throw new ExpressionError(`There's no c${expression.tag} in the list`);
			return values;
		}
		case 'range':
			throw new ExpressionError(`A range like c${expression.from}..c${expression.to} only works inside avg(), min(), max() or sum()`);
		case 'negate':
			return combine(0, valueOf(expression.operand, curves), (_, value) => -value);
		case 'binary': {
			const left = valueOf(expression.left, curves);
			const right = valueOf(expression.right, curves);
			return combine(left, right, OPERATIONS[expression.operator]);
		}
		case 'call':
			return call(expression.name, expression.args.flatMap((arg) => argumentValues(arg, curves)));
	}
}

const OPERATIONS: Record<'+' | '-' | '*' | '/', (a: number, b: number) => number> = {
	'+': (a, b) => a + b,
	'-': (a, b) => a - b,
	'*': (a, b) => a * b,
	'/': (a, b) => a / b,
};

function combine(left: Value, right: Value, operation: (a: number, b: number) => number): Value {
	if (typeof left === 'number' && typeof right === 'number') return operation(left, right);
	const length = typeof left === 'number' ? (right as number[]).length : left.length;
	const at = (value: Value, index: number) => (typeof value === 'number' ? value : value[index]);
	return Array.from({ length }, (_, index) => operation(at(left, index), at(right, index)));
}

function argumentValues(arg: Expression, curves: Map<number, number[]>): Value[] {
	if (arg.type !== 'range') return [valueOf(arg, curves)];
	const inRange = [...curves.keys()].filter((tag) => tag >= arg.from && tag <= arg.to).sort((a, b) => a - b);
	if (inRange.length === 0) throw new ExpressionError(`No curves between c${arg.from} and c${arg.to}`);
	return inRange.map((tag) => curves.get(tag)!);
}

/** Each point's reduction over the arguments. Gaps (NaN) in one curve are skipped. */
function call(name: FunctionName, values: Value[]): Value {
	const curves = values.filter((value): value is number[] => typeof value !== 'number');
	const numbers = values.filter((value): value is number => typeof value === 'number');
	const length = curves[0]?.length ?? 1;
	const reduce = (points: number[]): number => {
		const real = points.filter(Number.isFinite);
		if (real.length === 0) return NaN;
		if (name === 'min') return Math.min(...real);
		if (name === 'max') return Math.max(...real);
		const total = real.reduce((sum, point) => sum + point, 0);
		return name === 'sum' ? total : total / real.length;
	};
	const reduced = Array.from({ length }, (_, index) => reduce([...numbers, ...curves.map((curve) => curve[index])]));
	return curves.length === 0 ? reduced[0] : reduced;
}

/** The shortest way to write these tags: ranges for runs, like "c1..c4, c7". */
export function tagList(tags: number[]): string {
	const sorted = [...new Set(tags)].sort((a, b) => a - b);
	const parts: string[] = [];
	for (let start = 0; start < sorted.length; ) {
		let end = start;
		while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++;
		const run = end - start + 1;
		if (run >= 3) parts.push(`c${sorted[start]}..c${sorted[end]}`);
		else parts.push(...sorted.slice(start, end + 1).map((tag) => `c${tag}`));
		start = end + 1;
	}
	return parts.join(', ');
}

export const FUNCTION_NAMES = FUNCTIONS;
