import * as vscode from 'vscode';
import { EdiStore, isEdiDocument } from './document';
import { EdiTreeProvider, documentNodes } from './tree';

const REVEAL_ATTEMPTS = 5;
const REVEAL_RETRY_MS = 200;

/** Ansicht "Dokumentstruktur": Baum des aktiven EDI-Dokuments, folgt dem Cursor. */
export class EdiStructureView implements vscode.Disposable {
	readonly view: vscode.TreeView<unknown>;
	private readonly tree: EdiTreeProvider;
	private readonly disposables: vscode.Disposable[];
	private uri: vscode.Uri | undefined;
	private readonly documentChanged = new vscode.EventEmitter<void>();
	/** Ein anderes EDI-Dokument (oder keines mehr) ist aktiv. */
	readonly onDidChangeDocument = this.documentChanged.event;

	constructor(store: EdiStore) {
		this.tree = new EdiTreeProvider(store, async () => this.uri ? documentNodes(await store.get(this.uri)) : [], true);
		const view = vscode.window.createTreeView('edifact-energy.struktur', { treeDataProvider: this.tree, showCollapseAll: true });
		this.view = view;

		let latest = 0;
		const revealCursor = async (editor: vscode.TextEditor) => {
			const request = ++latest;
			for (let attempt = 0; attempt < REVEAL_ATTEMPTS; attempt++) {
				if (request !== latest || !view.visible || editor.document.uri.toString() !== this.uri?.toString()) {
					return;
				}
				try {
					const node = await this.tree.findAt(editor.document.offsetAt(editor.selection.active));
					if (node) {
						await view.reveal(node, { select: true, focus: false });
					}
					return;
				} catch {
					// Der Baum wird gerade neu aufgebaut; gleich noch einmal versuchen.
					await new Promise(resolve => setTimeout(resolve, REVEAL_RETRY_MS));
				}
			}
		};

		this.disposables = [
			view,
			this.documentChanged,
			vscode.window.onDidChangeActiveTextEditor(() => this.followEditor()),
			vscode.window.onDidChangeTextEditorSelection(({ textEditor, kind }) => {
				// Nur echte Cursorbewegungen: Klicks im Baum setzen die Auswahl per Kommando.
				if (kind === vscode.TextEditorSelectionChangeKind.Mouse || kind === vscode.TextEditorSelectionChangeKind.Keyboard) {
					void revealCursor(textEditor);
				}
			}),
		];
		this.followEditor();
	}

	get activeUri(): vscode.Uri | undefined {
		return this.uri;
	}

	/** Übernimmt das aktive Dokument. Ohne aktiven Texteditor bleibt das letzte stehen. */
	followEditor(): void {
		const document = vscode.window.activeTextEditor?.document;
		if (document) {
			this.show(isEdiDocument(document) ? document.uri : undefined);
		}
	}

	documentClosed(uri: vscode.Uri): void {
		if (uri.toString() === this.uri?.toString()) {
			this.show(undefined);
			this.followEditor();
		}
	}

	refresh(): void {
		this.tree.refresh();
	}

	dispose(): void {
		this.disposables.forEach(d => d.dispose());
	}

	private show(uri: vscode.Uri | undefined): void {
		if (uri?.toString() !== this.uri?.toString()) {
			this.uri = uri;
			this.view.description = uri?.path.split('/').at(-1);
			this.tree.refresh();
			this.documentChanged.fire();
		}
	}
}
