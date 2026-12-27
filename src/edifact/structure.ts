// Baut aus der flachen Segmentliste die Hierarchie für Baum und Gliederung.

import { Segment, valueOf } from './parser';

export interface SegmentNode {
	kind: 'segment';
	segment: Segment;
	children: SegmentNode[];
}

export interface GroupNode {
	kind: 'interchange' | 'message';
	/** UNB bzw. UNH; fehlt bei unvollständigen Dateien. */
	head?: Segment;
	children: EdiNode[];
	start: number;
	end: number;
}

export type EdiNode = SegmentNode | GroupNode;

interface Nesting {
	[tag: string]: Nesting;
}

const PARTNER: Nesting = { CTA: {} };
const TRANSACTION: Nesting = { NAD: PARTNER, IDE: { SEQ: { CCI: {} }, NAD: {} } };
const ITEMS: Nesting = { NAD: PARTNER, CUX: {}, PAT: {}, PYT: {}, LIN: {} };

/**
 * Welche Segmente eröffnen eine Ebene, und worunter? Dient nur der Anzeige:
 * vereinfacht gegenüber den Segmentgruppen der MIGs und bewusst versionsunabhängig.
 */
const NESTING: Record<string, Nesting> = {
	APERAK: { NAD: PARTNER, ERC: {} },
	CONTRL: { UCM: { UCS: {} } },
	IFTSTA: { NAD: PARTNER, CNI: { STS: {} } },
	INVOIC: ITEMS,
	MSCONS: { NAD: { CTA: {}, LOC: { LIN: { QTY: {} } }, LIN: { QTY: {} } } },
	ORDCHG: ITEMS,
	ORDERS: ITEMS,
	ORDRSP: ITEMS,
	PRICAT: { NAD: PARTNER, CUX: {}, PGI: { LIN: {} } },
	QUOTES: ITEMS,
	REMADV: { NAD: PARTNER, CUX: {}, DOC: { AJT: {} } },
	REQOTE: ITEMS,
	UTILMD: TRANSACTION,
	UTILTS: TRANSACTION,
};

interface Level {
	nesting: Nesting;
	children: EdiNode[];
}

export function buildTree(segments: Segment[]): EdiNode[] {
	const roots: EdiNode[] = [];
	let interchange: GroupNode | undefined;
	let message: GroupNode | undefined;
	let stack: Level[] = [];

	for (const segment of segments) {
		const node: SegmentNode = { kind: 'segment', segment, children: [] };

		if (segment.tag === 'UNB') {
			interchange = { kind: 'interchange', head: segment, children: [node], start: segment.start, end: segment.end };
			message = undefined;
			roots.push(interchange);
			continue;
		}
		if (segment.tag === 'UNH') {
			message = { kind: 'message', head: segment, children: [node], start: segment.start, end: segment.end };
			stack = [{ nesting: NESTING[valueOf(segment, 2)] ?? { NAD: PARTNER }, children: message.children }];
			(interchange?.children ?? roots).push(message);
		} else if (segment.tag === 'UNZ' || !message) {
			message = undefined;
			(interchange?.children ?? roots).push(node);
		} else {
			if (segment.tag === 'UNT' || segment.tag === 'UNS') {
				stack.length = 1;
			}
			let level = stack.length - 1;
			while (level >= 0 && !Object.hasOwn(stack[level].nesting, segment.tag)) {
				level--;
			}
			if (level >= 0) {
				stack.length = level + 1;
				stack[level].children.push(node);
				stack.push({ nesting: stack[level].nesting[segment.tag], children: node.children });
			} else {
				stack[stack.length - 1].children.push(node);
			}
			message.end = segment.end;
			if (segment.tag === 'UNT') {
				message = undefined;
			}
		}
		if (interchange) {
			interchange.end = segment.end;
		}
		if (segment.tag === 'UNZ') {
			interchange = undefined;
		}
	}
	return roots;
}

/** Textbereich eines Knotens inklusive aller Unterknoten. */
export function spanOf(node: EdiNode): { start: number; end: number } {
	if (node.kind !== 'segment') {
		return node;
	}
	const last = node.children.at(-1);
	return { start: node.segment.start, end: last ? spanOf(last).end : node.segment.end };
}
