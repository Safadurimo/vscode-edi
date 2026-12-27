import * as vscode from 'vscode';
import { ParseResult, looksLikeEdifact, parse } from './edifact/parser';
import { EdiNode, buildTree } from './edifact/structure';

/** Geparste EDI-Datei samt Umrechnung von Offsets in Editorpositionen. */
export class EdiDocument {
	readonly parsed: ParseResult;
	readonly nodes: EdiNode[];
	private readonly lineStarts = [0];

	constructor(readonly uri: vscode.Uri, readonly text: string) {
		this.parsed = parse(text);
		this.nodes = buildTree(this.parsed.segments);
		for (const match of text.matchAll(/\r\n|\r|\n/g)) {
			this.lineStarts.push(match.index + match[0].length);
		}
	}

	range({ start, end }: { start: number; end: number }): vscode.Range {
		return new vscode.Range(this.position(start), this.position(end));
	}

	private position(offset: number): vscode.Position {
		let low = 0;
		let high = this.lineStarts.length - 1;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if (this.lineStarts[middle] <= offset) {
				low = middle;
			} else {
				high = middle - 1;
			}
		}
		return new vscode.Position(low, offset - this.lineStarts[low]);
	}
}

/** Liefert EDI-Dateien aus geöffneten Editoren (auch ungespeichert) oder von der Platte. */
export class EdiStore {
	private readonly cache = new Map<string, EdiDocument>();

	invalidate(uri?: vscode.Uri): void {
		if (uri) {
			this.cache.delete(uri.toString());
		} else {
			this.cache.clear();
		}
	}

	async get(uri: vscode.Uri): Promise<EdiDocument> {
		const key = uri.toString();
		const open = vscode.workspace.textDocuments.find(d => d.uri.toString() === key);
		const cached = this.cache.get(key);
		if (cached && (!open || cached.text === open.getText())) {
			return cached;
		}
		const document = new EdiDocument(uri, open ? open.getText() : decode(await vscode.workspace.fs.readFile(uri)));
		this.cache.set(key, document);
		return document;
	}

	/** Alle EDI-Dateien des Arbeitsbereichs sowie geöffnete EDI-Dokumente. */
	async findFiles(): Promise<vscode.Uri[]> {
		const pattern = vscode.workspace.getConfiguration('edifact-energy').get<string>('dateimuster', '**/*.{edi,edifact,txt}');
		const candidates = await vscode.workspace.findFiles(pattern, '**/{node_modules,.git}/**');
		const found = new Map<string, vscode.Uri>();
		for (const uri of candidates) {
			if (/\.(edi|edifact)$/i.test(uri.path) || await this.isEdifact(uri)) {
				found.set(uri.toString(), uri);
			}
		}
		for (const document of vscode.workspace.textDocuments) {
			if (isEdiDocument(document)) {
				found.set(document.uri.toString(), document.uri);
			}
		}
		return [...found.values()].sort((a, b) => a.path.localeCompare(b.path));
	}

	private async isEdifact(uri: vscode.Uri): Promise<boolean> {
		try {
			return looksLikeEdifact(decode(await vscode.workspace.fs.readFile(uri)));
		} catch {
			return false; // zwischenzeitlich gelöscht oder nicht lesbar
		}
	}
}

export function isEdiDocument(document: vscode.TextDocument): boolean {
	return document.languageId === 'edifact' && ['file', 'untitled', 'vscode-remote'].includes(document.uri.scheme);
}

/** UNOC entspricht ISO 8859-1; manche Werkzeuge speichern dennoch UTF-8. */
export function decode(bytes: Uint8Array): string {
	try {
		return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
	} catch {
		return new TextDecoder('latin1').decode(bytes);
	}
}
