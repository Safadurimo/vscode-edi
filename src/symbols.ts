import * as vscode from 'vscode';
import { EdiDocument, EdiStore } from './document';
import { EdiNode, spanOf } from './edifact/structure';
import { describe } from './tree';

/** Speist Gliederung (Outline), Breadcrumbs und "Gehe zu Symbol". */
export class EdiSymbolProvider implements vscode.DocumentSymbolProvider {
	constructor(private readonly store: EdiStore) { }

	async provideDocumentSymbols(document: vscode.TextDocument): Promise<vscode.DocumentSymbol[]> {
		const edi = await this.store.get(document.uri);
		return edi.nodes.map(node => toSymbol(node, edi));
	}
}

function toSymbol(node: EdiNode, document: EdiDocument): vscode.DocumentSymbol {
	const { label, detail } = describe(node, document.text);
	const kind = { interchange: vscode.SymbolKind.Package, message: vscode.SymbolKind.Class, segment: vscode.SymbolKind.Field }[node.kind];
	const head = node.kind === 'segment' ? node.segment : node.head ?? spanOf(node);
	const symbol = new vscode.DocumentSymbol(label, detail, kind, document.range(spanOf(node)), document.range(head));
	symbol.children = node.children.map(child => toSymbol(child, document));
	return symbol;
}
