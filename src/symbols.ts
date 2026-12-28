import * as vscode from 'vscode';
import { EdiDocument, EdiStore } from './document';
import { MESSAGE_TYPES, SEGMENTS } from './edifact/catalog';
import { Element, valueOf } from './edifact/parser';
import { EdiNode, spanOf } from './edifact/structure';

/** Bei größeren Dateien endet die Gliederung beim Segment, sonst wird VS Code träge. */
const MAX_SEGMENTS_WITH_ELEMENTS = 5000;

/** Speist Gliederung (Outline), Breadcrumbs und "Gehe zu Symbol". */
export class EdiSymbolProvider implements vscode.DocumentSymbolProvider {
	constructor(private readonly store: EdiStore) { }

	async provideDocumentSymbols(document: vscode.TextDocument): Promise<vscode.DocumentSymbol[]> {
		const edi = await this.store.get(document.uri);
		const withElements = edi.parsed.segments.length <= MAX_SEGMENTS_WITH_ELEMENTS;
		return edi.nodes.map(node => toSymbol(node, edi, withElements));
	}
}

function toSymbol(node: EdiNode, document: EdiDocument, withElements: boolean): vscode.DocumentSymbol {
	const { label, detail } = describe(node, document.text);
	const kind = { interchange: vscode.SymbolKind.Package, message: vscode.SymbolKind.Class, segment: vscode.SymbolKind.Field }[node.kind];
	const head = node.kind === 'segment' ? node.segment : node.head ?? spanOf(node);
	const symbol = new vscode.DocumentSymbol(label, detail, kind, document.range(spanOf(node)), document.range(head));
	const elements = withElements && node.kind === 'segment' ? node.segment.elements.map((element, index) => elementSymbol(element, index, document)) : [];
	symbol.children = [...elements, ...node.children.map(child => toSymbol(child, document, withElements))];
	return symbol;
}

function elementSymbol(element: Element, index: number, document: EdiDocument): vscode.DocumentSymbol {
	const { components } = element;
	const symbol = valueSymbol(`Element ${index + 1}`, components.map(c => c.value).join(' : '), document.range(element));
	if (components.length > 1) {
		symbol.children = components.map((c, i) => valueSymbol(`Komponente ${i + 1}`, c.value, document.range(c)));
	}
	return symbol;
}

function valueSymbol(label: string, value: string, range: vscode.Range): vscode.DocumentSymbol {
	return new vscode.DocumentSymbol(label, value || '(leer)', vscode.SymbolKind.String, range, range);
}

/** Beschriftung eines Knotens. */
function describe(node: EdiNode, text: string): { label: string; detail: string } {
	if (node.kind === 'segment') {
		const { tag, start, end } = node.segment;
		const name = SEGMENTS[tag];
		return { label: name ? `${tag} – ${name}` : tag || '?', detail: text.slice(start + tag.length + 1, end) };
	}
	const head = node.head!;
	if (node.kind === 'interchange') {
		return { label: `Übertragungsdatei ${valueOf(head, 5)}`, detail: `${valueOf(head, 2)} → ${valueOf(head, 3)}` };
	}
	const type = valueOf(head, 2);
	const name = MESSAGE_TYPES[type];
	return {
		label: name ? `${type} – ${name}` : type || 'Nachricht',
		detail: [valueOf(head, 2, 5), `Ref. ${valueOf(head, 1)}`].filter(Boolean).join(' · '),
	};
}
