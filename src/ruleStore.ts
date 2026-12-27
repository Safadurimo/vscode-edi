import * as path from 'path';
import * as vscode from 'vscode';
import { decode } from './document';
import { RuleBook } from './edifact/rules';

/** Lädt MIG- und AHB-Dateien (BDEW-XML) aus den eingestellten Ordnern und beobachtet sie. */
export class RuleStore implements vscode.Disposable {
	private readonly changed = new vscode.EventEmitter<void>();
	readonly onDidChange = this.changed.event;
	private book: Promise<RuleBook> | undefined;
	private watchers: vscode.Disposable[] = [];

	constructor() {
		this.watch();
	}

	get(): Promise<RuleBook> {
		return this.book ??= this.load();
	}

	/** Nach geänderter Einstellung oder auf Wunsch neu einlesen. */
	reload(): void {
		this.watch();
		this.invalidate();
	}

	dispose(): void {
		this.watchers.forEach(w => w.dispose());
		this.changed.dispose();
	}

	private invalidate(): void {
		this.book = undefined;
		this.changed.fire();
	}

	private folders(): vscode.Uri[] {
		const configured = vscode.workspace.getConfiguration('edifact-energy').get<string>('regelwerk', '').trim();
		if (!configured) {
			return [];
		}
		return path.isAbsolute(configured)
			? [vscode.Uri.file(configured)]
			: (vscode.workspace.workspaceFolders ?? []).map(f => vscode.Uri.joinPath(f.uri, configured));
	}

	private watch(): void {
		this.watchers.forEach(w => w.dispose());
		this.watchers = this.folders().flatMap(folder => {
			const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(folder, '**/*.xml'));
			const invalidate = () => this.invalidate();
			return [watcher, watcher.onDidCreate(invalidate), watcher.onDidChange(invalidate), watcher.onDidDelete(invalidate)];
		});
	}

	private async load(): Promise<RuleBook> {
		const book = new RuleBook();
		const failed: string[] = [];
		for (const folder of this.folders()) {
			for (const file of await xmlFiles(folder)) {
				try {
					book.add(decode(await vscode.workspace.fs.readFile(file)));
				} catch (error) {
					failed.push(`${path.basename(file.path)}: ${error instanceof Error ? error.message : error}`);
				}
			}
		}
		if (failed.length > 0) {
			void vscode.window.showWarningMessage(`EDI: Regelwerk nicht vollständig lesbar. ${failed.join(' ')}`);
		}
		return book;
	}
}

async function xmlFiles(folder: vscode.Uri): Promise<vscode.Uri[]> {
	let entries: [string, vscode.FileType][];
	try {
		entries = await vscode.workspace.fs.readDirectory(folder);
	} catch {
		return []; // Ordner nicht vorhanden: dann gibt es keine Regeln
	}
	const files: vscode.Uri[] = [];
	for (const [name, type] of entries) {
		const uri = vscode.Uri.joinPath(folder, name);
		if (type === vscode.FileType.Directory) {
			files.push(...await xmlFiles(uri));
		} else if (/\.xml$/i.test(name)) {
			files.push(uri);
		}
	}
	return files;
}
