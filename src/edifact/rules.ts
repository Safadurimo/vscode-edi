// Liest MIG und AHB aus den XML-Dateien des BDEW und macht daraus Regeln für die Prüfung.

import { XmlNode, parseXml } from './xml';

export interface FieldRule {
	/** Bezeichner aus der MIG, z. B. "C_C082/D_3039". */
	key: string;
	name: string;
	required: boolean;
	forbidden: boolean;
	format?: string;
	codes?: string[];
}

export interface ElementRule {
	name: string;
	required: boolean;
	forbidden: boolean;
	components: FieldRule[];
}

export interface SegmentRule {
	kind: 'segment';
	tag: string;
	name: string;
	/** Regeln mit gleichem Platz dürfen untereinander in beliebiger Reihenfolge stehen. */
	slot: number;
	required: boolean;
	max: number;
	elements: ElementRule[];
}

export interface GroupRule {
	kind: 'group';
	id: string;
	name: string;
	slot: number;
	required: boolean;
	max: number;
	/** Der erste Eintrag ist das Segment, das die Gruppe eröffnet. */
	children: Rule[];
}

export type Rule = SegmentRule | GroupRule;

interface Mig {
	date: string;
	rules: Rule[];
}

/** Regeln eines Nachrichtentyps in einer Version, z. B. UTILTS 1.1d. */
export class RuleBook {
	private readonly migs = new Map<string, Mig>();
	private readonly ahbs = new Map<string, Map<string, { date: string; message: XmlNode }>>();
	private readonly ahbRules = new Map<string, Rule[]>();

	/** Nimmt eine XML-Datei auf. Liefert false, wenn sie weder MIG noch AHB ist. */
	add(source: string): boolean {
		const root = parseXml(source);
		const date = (root.attributes.Veroeffentlichungsdatum ?? '').split('.').reverse().join('-');
		if (root.name === 'AHB') {
			for (const useCase of root.children.filter(c => c.name === 'AWF')) {
				const message = findMessage(useCase);
				const id = useCase.attributes.Pruefidentifikator;
				if (!message || !id) {
					continue;
				}
				for (const key of keysOf(message)) {
					const useCases = this.ahbs.get(key) ?? new Map();
					this.ahbs.set(key, useCases);
					// Ein AHB kann auf mehrere Dateien verteilt sein; je Prüfidentifikator gilt die neueste.
					if (!(useCases.get(id)?.date > date)) {
						useCases.set(id, { date, message });
						this.ahbRules.clear();
					}
				}
			}
			return true;
		}
		const message = findMessage(root);
		if (!message) {
			return false;
		}
		for (const key of keysOf(message)) {
			if (!(this.migs.get(key)! && this.migs.get(key)!.date > date)) {
				this.migs.set(key, { date, rules: readMig(message) });
				this.ahbRules.clear();
			}
		}
		return true;
	}

	mig(type: string, version: string): Rule[] | undefined {
		return this.migs.get(`${type} ${version}`)?.rules;
	}

	/** Prüfidentifikatoren des AHB, undefined ohne AHB. */
	useCases(type: string, version: string): string[] | undefined {
		const useCases = this.ahbs.get(`${type} ${version}`);
		return useCases && [...useCases.keys()];
	}

	/** Regeln eines Anwendungsfalls. Benötigt die MIG, weil das AHB keine Feldpositionen enthält. */
	ahb(type: string, version: string, useCase: string): Rule[] | undefined {
		const key = `${type} ${version}`;
		const mig = this.migs.get(key);
		const message = this.ahbs.get(key)?.get(useCase)?.message;
		if (!mig || !message) {
			return undefined;
		}
		const cacheKey = `${key} ${useCase}`;
		let rules = this.ahbRules.get(cacheKey);
		if (!rules) {
			rules = readAhb(message, mig.rules);
			this.ahbRules.set(cacheKey, rules);
		}
		return rules;
	}
}

function findMessage(node: XmlNode): XmlNode | undefined {
	return node.name.startsWith('M_') ? node : node.children.map(findMessage).find(Boolean);
}

/** Nachrichtentyp und Version stehen als Codes im UNH: DE 0065 und DE 0057. */
function keysOf(message: XmlNode): string[] {
	const header = message.children.find(c => c.name === 'S_UNH')?.children.find(c => c.name === 'C_S009');
	const codes = (id: string) => codesOf(header?.children.find(c => c.name === id)) ?? [];
	const types = codes('D_0065').length ? codes('D_0065') : [message.name.slice(2)];
	return types.flatMap(type => codes('D_0057').map(version => `${type} ${version}`));
}

function codesOf(field: XmlNode | undefined): string[] | undefined {
	const codes = field?.children.filter(c => c.name === 'Code').map(c => c.text.trim());
	return codes?.length ? codes : undefined;
}

interface RawGroup {
	node: XmlNode;
	parent?: RawGroup;
	children: (XmlNode | RawGroup)[];
}

/**
 * Ältere Dateien verschachteln aufeinanderfolgende Gruppen gleicher Ebene ineinander
 * (SG2 Empfänger steckt in SG2 Absender). `belongsTo` sagt, ob eine Gruppe zu Recht dort steht.
 */
function normalize(message: XmlNode, belongsTo: (group: XmlNode, parent: XmlNode) => boolean): RawGroup {
	const root: RawGroup = { node: message, children: [] };
	const visit = (literal: RawGroup) => {
		for (const child of literal.node.children) {
			if (child.name.startsWith('S_')) {
				literal.children.push(child);
			} else if (child.name.startsWith('G_')) {
				let parent = literal;
				while (parent.parent && !belongsTo(child, parent.node)) {
					parent = parent.parent;
				}
				const group: RawGroup = { node: child, parent, children: [] };
				parent.children.push(group);
				visit(group);
			}
		}
	};
	visit(root);
	return root;
}

function toRules(raw: RawGroup, slotKey: (node: XmlNode) => string, convert: {
	segment(node: XmlNode): Omit<SegmentRule, 'slot'>;
	group(node: XmlNode): { required: boolean; max: number };
}): Rule[] {
	let slot = -1;
	let previous: string | undefined;
	return raw.children.map(child => {
		const node = 'node' in child ? child.node : child;
		if (slotKey(node) !== previous) {
			previous = slotKey(node);
			slot++;
		}
		return 'node' in child
			? { kind: 'group', id: node.name.slice(2), name: node.attributes.Name ?? '', slot, ...convert.group(node), children: toRules(child, slotKey, convert) }
			: { ...convert.segment(node), slot };
	});
}

function readMig(message: XmlNode): Rule[] {
	const level = (node: XmlNode) => Number(node.attributes.Level ?? 0);
	const required = (node: XmlNode) => ['M', 'R'].includes(node.attributes.Status_Specification);
	const forbidden = (node: XmlNode) => node.attributes.Status_Specification === 'N';
	const max = (node: XmlNode) => Number(node.attributes.MaxRep_Specification) || Infinity;
	const field = (node: XmlNode, prefix = ''): FieldRule => ({
		key: prefix + node.name,
		name: node.attributes.Name ?? node.name,
		required: required(node),
		forbidden: forbidden(node),
		format: node.attributes.Format_Specification,
		codes: codesOf(node),
	});
	return toRules(normalize(message, (group, parent) => level(group) > level(parent)), node => `${node.name} ${node.attributes.Counter}`, {
		group: node => ({ required: required(node), max: max(node) }),
		segment: node => ({
			kind: 'segment', tag: node.name.slice(2), name: node.attributes.Name ?? '', required: required(node), max: max(node),
			elements: node.children.filter(c => /^[CD]_/.test(c.name)).map(child => ({
				name: child.attributes.Name ?? child.name,
				required: required(child),
				forbidden: forbidden(child),
				components: child.name.startsWith('C_')
					? child.children.filter(c => c.name.startsWith('D_')).map(c => field(c, `${child.name}/`))
					: [field(child)],
			})),
		}),
	});
}

function readAhb(message: XmlNode, mig: Rule[]): Rule[] {
	const parentOf = new Map<string, string | undefined>();
	const layouts: SegmentRule[] = [];
	const collect = (rules: Rule[], parent?: string) => rules.forEach(rule => {
		if (rule.kind === 'group') {
			parentOf.set(rule.id, parent);
			collect(rule.children, rule.id);
		} else {
			layouts.push(rule);
		}
	});
	collect(mig);

	return toRules(normalize(message, (group, parent) => parentOf.get(group.name.slice(2)) === parent.name.slice(2)), node => node.name, {
		group: node => ({ required: isUnconditionalMust(node), max: Infinity }),
		segment: node => {
			const tag = node.name.slice(2);
			const name = node.attributes.Name ?? '';
			const candidates = layouts.filter(l => l.tag === tag);
			const layout = candidates.find(l => l.name === name)
				?? candidates.sort((a, b) => b.elements.length - a.elements.length)[0];
			return {
				kind: 'segment', tag, name, required: isUnconditionalMust(node), max: Infinity,
				elements: layout ? overlay(node, layout.elements) : [],
			};
		},
	});
}

/** Überträgt die AHB-Angaben auf die Feldpositionen der MIG. Was das AHB nicht nennt, ist nicht vorgesehen. */
function overlay(segment: XmlNode, layout: ElementRule[]): ElementRule[] {
	const elements = layout.map(e => ({
		...e, required: false, forbidden: true,
		components: e.components.map(c => ({ key: c.key, name: c.name, required: false, forbidden: true } as FieldRule)),
	}));
	const free = elements.flatMap((element, e) => element.components.map((rule, c) => ({ element, rule, usedInMig: !layout[e].components[c].forbidden && !layout[e].forbidden })));
	const fields = segment.children.flatMap(child => child.name.startsWith('C_')
		? child.children.filter(c => c.name.startsWith('D_')).map(node => ({ node, key: `${child.name}/${node.name}` }))
		: child.name.startsWith('D_') ? [{ node: child, key: child.name }] : []);
	for (const { node, key } of fields) {
		const matching = free.filter(f => f.rule.key === key && f.rule.forbidden);
		const target = matching.find(f => f.usedInMig && f.rule.name === node.attributes.Name) ?? matching.find(f => f.usedInMig) ?? matching[0];
		if (!target) {
			continue;
		}
		const states = [node, ...node.children.filter(c => c.name === 'Code')].map(n => n.attributes.AHB_Status ?? '');
		target.rule.name = node.attributes.Name ?? target.rule.name;
		target.rule.forbidden = target.element.forbidden = false;
		target.rule.required = states.some(isPresenceUnconditional);
		target.rule.codes = codesOf(node);
		target.element.required ||= target.rule.required;
	}
	return elements;
}

/** Bedingte Angaben ("Muss [3]") lassen sich nicht automatisch auswerten und gelten nicht als Pflicht. */
function isUnconditionalMust(node: XmlNode): boolean {
	return (node.attributes.AHB_Status ?? '').trim() === 'Muss';
}

/** Hinweise [500-899] und Formatbedingungen [900-999] ändern nichts daran, dass ein Wert anzugeben ist. */
function isPresenceUnconditional(status: string): boolean {
	return /^(X|Muss)(\s|\[|\(|$)/.test(status)
		&& [...status.matchAll(/\[([^\]]*)\]/g)].every(([, id]) => /^[5-9]\d\d$/.test(id));
}
