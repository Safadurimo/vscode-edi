// Führt die drei Prüfstufen zusammen: EDIFACT, MIG und AHB.

import { RuleIssue, checkMessage } from './conformance';
import { Issue, ParseResult, Segment } from './parser';
import { RuleBook } from './rules';
import { validateParsed } from './validator';

export const CATEGORIES = ['EDIFACT', 'MIG', 'AHB'] as const;
export type Category = typeof CATEGORIES[number];

export interface Finding extends Issue {
	category: Category;
}

/** Allgemeine Vorgaben von EDI@Energy, die über die reine EDIFACT-Syntax hinausgehen. */
const MIG_CODES = new Set(['gruppen', 'segment-unbekannt', 'syntaxkennung', 'nachrichtentyp']);

export function checkAll(parsed: ParseResult, book: RuleBook): Finding[] {
	const ruleIssues: RuleIssue[] = [];
	const skipped = new Set<string>();
	for (const message of messagesOf(parsed.segments)) {
		for (const issue of checkMessage(message, book)) {
			// Fehlende Regeln einmal je Datei melden, nicht je Nachricht.
			if (issue.code !== 'nicht-geprueft' || !skipped.has(issue.message)) {
				skipped.add(issue.message);
				ruleIssues.push(issue);
			}
		}
	}
	const unexpected = new Set(ruleIssues.filter(i => i.code === 'segment-unerwartet').map(i => i.start));
	const syntax = validateParsed(parsed)
		.filter(i => !(i.code === 'segment-unbekannt' && unexpected.has(i.start)))
		.map((i): Finding => ({ ...i, category: MIG_CODES.has(i.code) ? 'MIG' : 'EDIFACT' }));
	return [...syntax, ...ruleIssues].sort((a, b) => a.start - b.start);
}

function messagesOf(segments: Segment[]): Segment[][] {
	const messages: Segment[][] = [];
	let current: Segment[] | undefined;
	for (const segment of segments) {
		if (segment.tag === 'UNH') {
			messages.push(current = []);
		} else if (segment.tag === 'UNZ' || segment.tag === 'UNB') {
			current = undefined;
		}
		// Ungültige Bezeichner meldet die EDIFACT-Prüfung.
		if (/^[A-Z][A-Z0-9]{2}$/.test(segment.tag)) {
			current?.push(segment);
		}
		if (segment.tag === 'UNT') {
			current = undefined;
		}
	}
	return messages;
}
