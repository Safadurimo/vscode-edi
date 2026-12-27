import * as vscode from 'vscode';
import { EdiDocument, EdiStore } from './document';
import { MESSAGE_TYPES, SEGMENTS } from './edifact/catalog';
import { Element, valueOf } from './edifact/parser';
import { EdiNode, spanOf } from './edifact/structure';

/** Beschriftung eines Knotens; gemeinsam genutzt von Baum und Gliederung. */
export function describe(node: EdiNode, text: string): { label: string; detail: string } {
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

interface Child {
	/** Aus Positionen im Baum gebildet, damit aufgeklappte Knoten Textänderungen überstehen. */
	id: string;
	parent?: TreeNode;
	document: EdiDocument;
}

export type TreeNode =
	| { type: 'file'; uri: vscode.Uri }
	| Child & { type: 'edi'; node: EdiNode }
	| Child & { type: 'value'; label: string; value: string; span: { start: number; end: number }; element?: Element };

/** Oberste Knoten einer Datei. */
export function documentNodes(document: EdiDocument, parent?: TreeNode): TreeNode[] {
	return document.nodes.map((node, index) => ({ type: 'edi', id: `${document.uri}#${index}`, parent, document, node }));
}

export class EdiTreeProvider implements vscode.TreeDataProvider<TreeNode> {
	private readonly changed = new vscode.EventEmitter<void>();
	readonly onDidChangeTreeData = this.changed.event;

	constructor(
		private readonly store: EdiStore,
		private readonly roots: () => Promise<TreeNode[]>,
		/** Übertragungsdateien und Nachrichten aufgeklappt anzeigen. */
		private readonly expandGroups = false,
	) { }

	refresh(): void {
		this.changed.fire();
	}

	getParent(item: TreeNode): TreeNode | undefined {
		return item.type === 'file' ? undefined : item.parent;
	}

	async getChildren(parent?: TreeNode): Promise<TreeNode[]> {
		if (!parent) {
			return this.roots();
		}
		if (parent.type === 'file') {
			return documentNodes(await this.store.get(parent.uri), parent);
		}
		const { document, id } = parent;
		if (parent.type === 'edi') {
			const { node } = parent;
			const values: TreeNode[] = node.kind !== 'segment' ? [] : node.segment.elements.map((element, index) => ({
				type: 'value', id: `${id}/e${index}`, parent, document, element, span: element,
				label: `Element ${index + 1}`,
				value: element.components.map(c => c.value).join(' : '),
			}));
			return [...values, ...node.children.map((child, index): TreeNode => ({ type: 'edi', id: `${id}/${index}`, parent, document, node: child }))];
		}
		return (parent.element?.components ?? []).map((component, index) => ({
			type: 'value', id: `${id}/k${index}`, parent, document, span: component, label: `Komponente ${index + 1}`, value: component.value,
		}));
	}

	/** Segment an einer Textposition (nur für Bäume, deren Wurzeln ein Dokument bilden). */
	async findAt(offset: number): Promise<TreeNode | undefined> {
		let found: TreeNode | undefined;
		for (; ;) {
			const next = (await this.getChildren(found)).filter(n => n.type === 'edi' && spanOf(n.node).start <= offset).at(-1);
			if (next?.type !== 'edi') {
				return found;
			}
			found = next;
			if (next.node.kind === 'segment' && offset <= next.node.segment.end) {
				return found;
			}
		}
	}

	getTreeItem(item: TreeNode): vscode.TreeItem {
		const { None, Collapsed, Expanded } = vscode.TreeItemCollapsibleState;
		if (item.type === 'file') {
			// resourceUri liefert Dateiname, Icon und die Einfärbung bei Syntaxfehlern.
			const file = new vscode.TreeItem(item.uri, Collapsed);
			const folder = vscode.workspace.asRelativePath(item.uri).split('/').slice(0, -1).join('/');
			file.id = item.uri.toString();
			file.description = folder;
			file.contextValue = 'datei';
			file.command = openCommand(item.uri);
			return file;
		}

		const uri = item.document.uri;
		if (item.type === 'value') {
			const expandable = (item.element?.components.length ?? 0) > 1;
			const value = new vscode.TreeItem(item.label, expandable ? Collapsed : None);
			value.id = item.id;
			value.description = item.value || '(leer)';
			value.iconPath = new vscode.ThemeIcon('symbol-field');
			value.command = openCommand(uri, item.document.range(item.span));
			return value;
		}

		const { node, document } = item;
		const { label, detail } = describe(node, document.text);
		const expandable = node.children.length > 0 || (node.kind === 'segment' && node.segment.elements.length > 0);
		const result = new vscode.TreeItem(label, !expandable ? None : this.expandGroups && node.kind !== 'segment' ? Expanded : Collapsed);
		const span = node.kind === 'segment' ? node.segment : node.head ?? spanOf(node);
		result.id = item.id;
		result.description = detail;
		result.tooltip = `${label}\n${detail}`;
		result.iconPath = new vscode.ThemeIcon({ interchange: 'package', message: 'mail', segment: 'symbol-structure' }[node.kind]);
		result.command = openCommand(uri, document.range(span));
		return result;
	}
}

export function openCommand(uri: vscode.Uri, selection?: vscode.Range): vscode.Command {
	const options: vscode.TextDocumentShowOptions = { selection, preserveFocus: true };
	return { command: 'vscode.open', title: 'Öffnen', arguments: [uri, options] };
}
