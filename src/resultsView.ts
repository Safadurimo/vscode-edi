import * as vscode from 'vscode';
import { EdiDiagnostics, LocatedFinding, summarize } from './diagnostics';
import { CATEGORIES, Category } from './edifact/check';
import { openCommand } from './tree';

export type ResultNode = { type: 'category'; category: Category } | { type: 'finding'; finding: LocatedFinding };

/** Ansicht "Prüfergebnis": Befunde des aktiven Dokuments, getrennt nach EDIFACT, MIG und AHB. */
export class EdiResultsProvider implements vscode.TreeDataProvider<ResultNode> {
	private readonly changed = new vscode.EventEmitter<void>();
	readonly onDidChangeTreeData = this.changed.event;

	constructor(private readonly diagnostics: EdiDiagnostics, private readonly activeUri: () => vscode.Uri | undefined) { }

	refresh(): void {
		this.changed.fire();
	}

	getChildren(parent?: ResultNode): ResultNode[] {
		const findings = this.findings();
		if (!parent) {
			return findings ? CATEGORIES.map(category => ({ type: 'category', category })) : [];
		}
		return parent.type === 'category'
			? (findings ?? []).filter(f => f.category === parent.category).map(finding => ({ type: 'finding', finding }))
			: [];
	}

	getTreeItem(node: ResultNode): vscode.TreeItem {
		if (node.type === 'category') {
			const own = (this.findings() ?? []).filter(f => f.category === node.category);
			const item = new vscode.TreeItem(node.category, own.length ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
			item.id = node.category;
			item.description = summarize(own, node.category);
			item.iconPath = icon(own.some(f => f.severity === 'error') ? 'error' : own.some(f => f.severity === 'warning') ? 'warning' : own.length ? 'info' : 'pass');
			return item;
		}
		const { finding } = node;
		const item = new vscode.TreeItem(finding.message);
		item.description = `Zeile ${finding.range.start.line + 1}`;
		item.tooltip = finding.message;
		item.iconPath = icon(finding.severity);
		item.command = openCommand(this.activeUri()!, finding.range);
		return item;
	}

	private findings(): LocatedFinding[] | undefined {
		const uri = this.activeUri();
		return uri && this.diagnostics.get(uri);
	}
}

function icon(id: 'error' | 'warning' | 'info' | 'pass'): vscode.ThemeIcon {
	const color = { error: 'list.errorForeground', warning: 'list.warningForeground', info: undefined, pass: 'testing.iconPassed' }[id];
	return new vscode.ThemeIcon(id, color ? new vscode.ThemeColor(color) : undefined);
}
