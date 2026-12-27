// EDIFACT-Tokenizer (ISO 9735). Kennt keine VS-Code-API und keine Nachrichteninhalte.

export type Severity = 'error' | 'warning' | 'info';

export interface Issue {
	start: number;
	end: number;
	severity: Severity;
	code: string;
	message: string;
}

/** Offsets beziehen sich immer auf den Originaltext, `end` ist exklusiv. */
export interface Component {
	/** Wert ohne Freigabezeichen und Zeilenumbrüche. */
	value: string;
	start: number;
	end: number;
}

export interface Element {
	components: Component[];
	start: number;
	end: number;
}

export interface Segment {
	tag: string;
	/** Datenelemente ohne den Segmentbezeichner. */
	elements: Element[];
	start: number;
	/** Ende ohne Segmentendezeichen. */
	end: number;
}

export interface Delimiters {
	component: string;
	element: string;
	decimal: string;
	/** Leerer String: kein Freigabezeichen vereinbart. */
	release: string;
	terminator: string;
}

export interface ParseResult {
	delimiters: Delimiters;
	segments: Segment[];
	issues: Issue[];
}

export const DEFAULT_DELIMITERS: Delimiters = {
	component: ':', element: '+', decimal: '.', release: '?', terminator: '\'',
};

export function looksLikeEdifact(text: string): boolean {
	return /^\uFEFF?\s*(UNA[^A-Za-z0-9]{6}|UNB[^A-Za-z0-9\s])/.test(text.slice(0, 200));
}

/** Wert einer Komponente, Zählung wie in den MIGs ab 1. Fehlende Werte ergeben ''. */
export function valueOf(segment: Segment, element: number, component = 1): string {
	return segment.elements[element - 1]?.components[component - 1]?.value ?? '';
}

export function parse(text: string): ParseResult {
	const issues: Issue[] = [];
	const segments: Segment[] = [];
	let pos = skipWhitespace(text, 0);
	let delimiters = DEFAULT_DELIMITERS;

	if (text.startsWith('UNA', pos)) {
		const una = readUna(text, pos, issues);
		delimiters = una.delimiters;
		pos = una.end;
	}

	while ((pos = skipWhitespace(text, pos)) < text.length) {
		pos = readSegment(text, pos, delimiters, segments, issues);
	}
	return { delimiters, segments, issues };
}

function readUna(text: string, start: number, issues: Issue[]): { delimiters: Delimiters; end: number } {
	const end = Math.min(start + 9, text.length);
	const chars = text.slice(start + 3, end);
	const invalid = (message: string) => {
		issues.push({ start, end, severity: 'error', code: 'una-ungueltig', message });
		// Hinter dem nächsten Segmentende weiterlesen, damit der Rest prüfbar bleibt.
		const next = text.indexOf(DEFAULT_DELIMITERS.terminator, start);
		return { delimiters: DEFAULT_DELIMITERS, end: next < 0 ? text.length : next + 1 };
	};

	if (chars.length < 6 || /[A-Za-z0-9\r\n]/.test(chars)) {
		return invalid('UNA muss aus genau 6 Trennzeichen bestehen (üblich: UNA:+.? \'). Es werden die Standardtrennzeichen verwendet.');
	}
	const [component, element, decimal, release, , terminator] = chars;
	const active = [component, element, release, terminator];
	if (new Set(active).size !== active.length) {
		return invalid('Die Trennzeichen im UNA müssen sich unterscheiden. Es werden die Standardtrennzeichen verwendet.');
	}
	return { delimiters: { component, element, decimal, release: release === ' ' ? '' : release, terminator }, end };
}

function readSegment(text: string, start: number, d: Delimiters, segments: Segment[], issues: Issue[]): number {
	const elements: Element[] = [];
	let components: Component[] = [];
	let elementStart = start;
	let componentStart = start;
	let value = '';
	let pos = start;
	let lineBreakReported = false;

	const closeComponent = (end: number) => {
		components.push({ value, start: componentStart, end });
		value = '';
		componentStart = end + 1;
	};
	const closeElement = (end: number) => {
		closeComponent(end);
		elements.push({ components, start: elementStart, end });
		components = [];
		elementStart = end + 1;
	};
	const closeSegment = (end: number) => {
		closeElement(end);
		const [head, ...data] = elements;
		const segment: Segment = { tag: head.components[0].value.trim(), elements: data, start, end };
		if (segment.tag === '' && data.length === 0) {
			issues.push({ start, end: end + 1, severity: 'error', code: 'segment-leer', message: 'Leeres Segment.' });
			return;
		}
		if (!/^[A-Z][A-Z0-9]{2}$/.test(segment.tag)) {
			issues.push({
				start, end: Math.max(head.end, start + 1), severity: 'error', code: 'segment-bezeichner',
				message: `Ungültiger Segmentbezeichner "${segment.tag}": erwartet werden 3 Großbuchstaben oder Ziffern.`,
			});
		}
		segments.push(segment);
	};

	while (pos < text.length) {
		const c = text[pos];
		if (d.release && c === d.release) {
			if (pos + 1 >= text.length) {
				issues.push({ start: pos, end: pos + 1, severity: 'error', code: 'freigabezeichen', message: 'Freigabezeichen am Dateiende ohne folgendes Zeichen.' });
				pos++;
				continue;
			}
			const next = text[pos + 1];
			if (![d.release, d.component, d.element, d.terminator].includes(next)) {
				issues.push({ start: pos, end: pos + 2, severity: 'warning', code: 'freigabezeichen', message: `Freigabezeichen "${d.release}" vor einem Zeichen, das keine Freigabe benötigt.` });
			}
			// Ein Zeilenumbruch wird unten regulär behandelt.
			if (!/[\r\n]/.test(next)) {
				value += next;
				pos++;
			}
			pos++;
		} else if (c === d.terminator) {
			closeSegment(pos);
			return pos + 1;
		} else if (c === d.element) {
			closeElement(pos);
			pos++;
		} else if (c === d.component) {
			closeComponent(pos);
			pos++;
		} else if (c === '\r' || c === '\n') {
			const next = skipWhitespace(text, pos);
			if (next >= text.length) {
				break;
			}
			// Beginnt die nächste Zeile wie ein Segment, wurde fast immer das Segmentende vergessen.
			if (/^[A-Z]{3}$/.test(text.slice(next, next + 3)) && text[next + 3] === d.element) {
				issues.push({ start: Math.max(start, pos - 1), end: pos, severity: 'error', code: 'segmentende-fehlt', message: `Segmentendezeichen "${d.terminator}" fehlt.` });
				closeSegment(pos);
				return next;
			}
			if (!lineBreakReported) {
				issues.push({ start, end: pos, severity: 'warning', code: 'zeilenumbruch', message: 'Zeilenumbruch innerhalb eines Segments.' });
				lineBreakReported = true;
			}
			while (text[pos] === '\r' || text[pos] === '\n') {
				pos++;
			}
		} else {
			value += c;
			pos++;
		}
	}

	const end = Math.max(start + 1, text.trimEnd().length);
	issues.push({ start: end - 1, end, severity: 'error', code: 'segmentende-fehlt', message: `Segmentendezeichen "${d.terminator}" fehlt am Dateiende.` });
	closeSegment(end);
	return text.length;
}

function skipWhitespace(text: string, pos: number): number {
	while (pos < text.length && /[\s\uFEFF]/.test(text[pos])) {
		pos++;
	}
	return pos;
}
