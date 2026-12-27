// Prüft eine Nachricht (UNH bis UNT) gegen MIG und AHB.

import { Issue, Segment, valueOf } from './parser';
import { ElementRule, GroupRule, Rule, RuleBook, SegmentRule } from './rules';

export interface RuleIssue extends Issue {
	category: 'MIG' | 'AHB';
	/** Kennzeichnet, worum es geht, damit das AHB denselben Mangel nicht noch einmal meldet. */
	subject?: string;
}

/** Eine geöffnete Segmentgruppe oder, ohne `parent`, die Nachricht selbst. */
interface Frame {
	group?: GroupRule;
	children: Rule[];
	parent?: Frame;
	anchor: Segment;
	slot: number;
	counts: Map<Rule, number>;
}

interface Match {
	rule: SegmentRule;
	/** Gezählte Regel: die Gruppe, falls das Segment eine eröffnet. */
	counted: Rule;
	frame: Frame;
	/** 'order': falsche Position, 'tag': nur der Segmentname passt. */
	quality: 'full' | 'qualifier' | 'order' | 'tag';
}

export function checkMessage(segments: Segment[], book: RuleBook): RuleIssue[] {
	const type = valueOf(segments[0], 2, 1);
	const version = valueOf(segments[0], 2, 5);
	if (!type || !version) {
		return []; // meldet bereits die EDIFACT-Prüfung
	}
	const skipped = (category: 'MIG' | 'AHB', reason: string): RuleIssue => ({
		start: segments[0].start, end: segments[0].end, severity: 'info', category, code: 'nicht-geprueft',
		message: `${category}-Prüfung übersprungen: ${reason}`,
	});

	const mig = book.mig(type, version);
	if (!mig) {
		return [
			skipped('MIG', `keine MIG für ${type} ${version} im Regelwerk.`),
			skipped('AHB', book.useCases(type, version) ? `dafür wird auch die MIG für ${type} ${version} benötigt.` : `kein AHB für ${type} ${version} im Regelwerk.`),
		];
	}
	const { issues, matches } = checkMig(segments, mig);

	const useCases = book.useCases(type, version);
	if (!useCases) {
		return [...issues, skipped('AHB', `kein AHB für ${type} ${version} im Regelwerk.`)];
	}
	const references = segments.filter(s => s.tag === 'RFF' && valueOf(s, 1, 1) === 'Z13');
	const stated = [...new Set(references.map(s => valueOf(s, 1, 2)))];
	if (stated.length > 1) {
		return [...issues, skipped('AHB', `mehrere Prüfidentifikatoren in einer Nachricht (${stated.join(', ')}).`)];
	}
	const useCase = stated[0] ?? (useCases.length === 1 ? useCases[0] : undefined);
	if (useCase === undefined) {
		return [...issues, skipped('AHB', 'kein Prüfidentifikator (RFF+Z13) angegeben.')];
	}
	const ahb = book.ahb(type, version, useCase);
	if (!ahb) {
		const at = references[0];
		return [...issues, {
			start: at.start, end: at.end, severity: 'error', category: 'AHB', code: 'pruefidentifikator',
			message: `Prüfidentifikator "${useCase}" gibt es im AHB ${type} ${version} nicht.`,
		}];
	}
	const known = new Set(issues.map(identity));
	return [...issues, ...checkAhb(segments, ahb, useCase, matches).filter(i => !known.has(identity(i)))];
}

const identity = (issue: RuleIssue) => `${issue.start} ${issue.end} ${issue.subject}`;

function checkMig(segments: Segment[], rules: Rule[]): { issues: RuleIssue[]; matches: Map<Segment, { match: Match; inside: Frame }> } {
	const issues: RuleIssue[] = [];
	const matches = new Map<Segment, { match: Match; inside: Frame }>();
	const report = reporter('MIG', issues);
	const walker = new Walker(rules, segments[0], frame => reportMissing(frame, report, 'laut MIG'));

	for (const segment of segments) {
		const match = walker.find(segment, () => true);
		if (!match) {
			report(segment, 'segment-unerwartet', `Segment ${segment.tag} ist in der MIG an dieser Stelle nicht vorgesehen.`);
			continue;
		}
		if (match.quality === 'order') {
			report(segment, 'reihenfolge', `Segment ${segment.tag} „${match.rule.name}“ steht an der falschen Stelle.`);
		}
		const inside = walker.accept(segment, match);
		matches.set(segment, { match, inside });
		if (match.frame.counts.get(match.counted) === match.counted.max + 1) {
			report(segment, 'wiederholung', `${label(match.counted)} kommt öfter vor als erlaubt (höchstens ${match.counted.max}-mal).`);
		}
		checkElements(segment, match.rule.elements, report, 'laut MIG');
	}
	walker.finish();
	return { issues, matches };
}

function checkAhb(segments: Segment[], rules: Rule[], useCase: string, mig: Map<Segment, { match: Match; inside: Frame }>): RuleIssue[] {
	const issues: RuleIssue[] = [];
	const report = reporter('AHB', issues);
	const context = `für Prüfidentifikator ${useCase}`;
	const walker = new Walker(rules, segments[0], frame => reportMissing(frame, report, context));
	const rejected = new Set<Frame>();

	for (const segment of segments) {
		const known = mig.get(segment);
		if (!known || isInside(known.inside, rejected)) {
			continue; // schon in der MIG-Prüfung oder an der übergeordneten Gruppe gemeldet
		}
		const match = walker.find(segment, rule => rule.name === known.match.rule.name);
		if (match) {
			walker.accept(segment, match);
			checkElements(segment, match.rule.elements, report, context);
		} else {
			if (known.match.counted.kind === 'group') {
				rejected.add(known.inside);
			}
			report(segment, 'segment-unerwartet', `${label(known.match.counted)} ist ${context} nicht vorgesehen.`);
		}
	}
	walker.finish();
	return issues;
}

function isInside(frame: Frame | undefined, frames: Set<Frame>): boolean {
	for (let f = frame; f; f = f.parent) {
		if (frames.has(f)) {
			return true;
		}
	}
	return false;
}

/** Ordnet Segmente der Reihe nach den Regeln zu und verfolgt dabei die offenen Gruppen. */
class Walker {
	private frame: Frame;

	constructor(rules: Rule[], first: Segment, private readonly onClose: (frame: Frame) => void) {
		this.frame = { children: rules, anchor: first, slot: 0, counts: new Map() };
	}

	find(segment: Segment, allowTagOnly: (rule: SegmentRule) => boolean): Match | undefined {
		const candidates: (Match & { fit: number; later: boolean })[] = [];
		for (let frame: Frame | undefined = this.frame; frame; frame = frame.parent) {
			for (const [index, counted] of frame.children.entries()) {
				const rule = counted.kind === 'segment' ? counted : counted.children[0];
				// Das eröffnende Segment kommt je Gruppe nur einmal vor; ein weiteres beginnt eine neue Gruppe.
				if (rule?.kind === 'segment' && rule.tag === segment.tag && !(frame.group && index === 0)) {
					candidates.push({ rule, counted, frame, quality: 'full', fit: fitOf(segment, rule), later: counted.slot >= frame.slot });
				}
			}
		}
		const pick = (quality: Match['quality'], filter: (c: typeof candidates[number]) => boolean): Match | undefined => {
			const matching = candidates.filter(filter);
			const best = matching.find(c => (c.frame.counts.get(c.counted) ?? 0) < c.counted.max) ?? matching[0];
			return best && { rule: best.rule, counted: best.counted, frame: best.frame, quality };
		};
		return pick('full', c => c.fit === 2 && c.later)
			?? pick('qualifier', c => c.fit === 1 && c.later)
			?? pick('order', c => c.fit === 2)
			?? pick('tag', c => c.later && allowTagOnly(c.rule));
	}

	/** Übernimmt die Zuordnung und liefert die Ebene, in der das Segment liegt. */
	accept(segment: Segment, { counted, frame }: Match): Frame {
		while (this.frame !== frame) {
			this.close();
		}
		frame.counts.set(counted, (frame.counts.get(counted) ?? 0) + 1);
		frame.slot = Math.max(frame.slot, counted.slot);
		if (counted.kind === 'group') {
			this.frame = { group: counted, children: counted.children, parent: frame, anchor: segment, slot: 0, counts: new Map([[counted.children[0], 1]]) };
		}
		return this.frame;
	}

	finish(): void {
		while (this.frame.parent) {
			this.close();
		}
		this.onClose(this.frame);
	}

	private close(): void {
		this.onClose(this.frame);
		this.frame = this.frame.parent!;
	}
}

/** 2: alle Codes passen, 1: nur der erste Code (Qualifier) passt, 0: der Qualifier passt nicht. */
function fitOf(segment: Segment, rule: SegmentRule): 0 | 1 | 2 {
	let first = true;
	let complete = true;
	for (const [e, element] of rule.elements.entries()) {
		for (const [c, field] of element.components.entries()) {
			if (!field.codes) {
				continue;
			}
			const value = valueOf(segment, e + 1, c + 1);
			const matches = field.codes.includes(value);
			if (first && !matches) {
				return 0;
			}
			first = false;
			complete &&= matches || value === '';
		}
	}
	return complete ? 2 : 1;
}

type Report = (at: { start: number; end: number }, code: string, message: string, subject?: string) => void;

function reporter(category: 'MIG' | 'AHB', issues: RuleIssue[]): Report {
	return ({ start, end }, code, message, subject) =>
		issues.push({ start, end: Math.max(end, start + 1), severity: 'error', category, code, message, subject });
}

function label(rule: Rule): string {
	return rule.kind === 'group' ? `Gruppe ${rule.id} „${rule.name}“` : `Segment ${rule.tag} „${rule.name}“`;
}

function reportMissing(frame: Frame, report: Report, context: string): void {
	for (const rule of frame.children) {
		const envelope = rule.kind === 'segment' && (rule.tag === 'UNH' || rule.tag === 'UNT');
		if (rule.required && !envelope && !frame.counts.get(rule)) {
			const where = frame.group ? ` in Gruppe ${frame.group.id} „${frame.group.name}“` : '';
			report(frame.anchor, 'segment-fehlt', `${label(rule)} fehlt${where} (Pflicht ${context}).`, label(rule));
		}
	}
}

function checkElements(segment: Segment, rules: ElementRule[], report: Report, context: string): void {
	for (let e = 0; e < Math.max(rules.length, segment.elements.length); e++) {
		const rule = rules[e];
		const element = segment.elements[e];
		const filled = element?.components.some(c => c.value !== '') ?? false;
		if (!filled) {
			if (rule?.required) {
				report(element ?? segment, 'angabe-fehlt', `Angabe „${rule.name}“ fehlt in ${segment.tag} (Pflicht ${context}).`, `${e}`);
			}
			continue;
		}
		if (!rule || rule.forbidden) {
			report(element, 'angabe-unerwartet', `Angabe „${element.components.map(c => c.value).join(':')}“ ist ${context} nicht vorgesehen.`, `${e}`);
			continue;
		}
		for (let c = 0; c < Math.max(rule.components.length, element.components.length); c++) {
			const field = rule.components[c];
			const component = element.components[c];
			const value = component?.value ?? '';
			const subject = `${e}.${c}`;
			if (value === '') {
				if (field?.required) {
					report(component ?? element, 'angabe-fehlt', `Angabe „${field.name}“ fehlt in ${segment.tag} (Pflicht ${context}).`, subject);
				}
			} else if (!field || field.forbidden) {
				report(component, 'angabe-unerwartet', `Angabe „${value}“ ist ${context} nicht vorgesehen.`, subject);
			} else if (field.codes) {
				if (!field.codes.includes(value)) {
					report(component, 'code', `Code „${value}“ ist ${context} nicht erlaubt für „${field.name}“. Erlaubt: ${listCodes(field.codes)}.`, subject);
				}
			} else if (field.format && !matchesFormat(value, field.format)) {
				report(component, 'format', `„${value}“ passt nicht zum Format ${field.format} (${field.name}).`, subject);
			}
		}
	}
}

function listCodes(codes: string[]): string {
	return codes.length > 12 ? `${codes.slice(0, 12).join(', ')} und ${codes.length - 12} weitere` : codes.join(', ');
}

/** Formate wie an..35, n5 oder a3. Vorzeichen und Dezimaltrennzeichen zählen bei Zahlen nicht mit. */
function matchesFormat(value: string, format: string): boolean {
	const parts = /^(an|a|n)(\.\.)?(\d+)$/.exec(format.replace(/\s/g, ''));
	if (!parts) {
		return true;
	}
	const [, type, variable, size] = parts;
	if (type === 'n' && !/^-?\d+([.,]\d+)?$/.test(value)) {
		return false;
	}
	if (type === 'a' && /\d/.test(value)) {
		return false;
	}
	const length = type === 'n' ? value.replace(/\D/g, '').length : [...value].length;
	return variable ? length <= Number(size) : length === Number(size);
}
