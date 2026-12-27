import * as vscode from 'vscode';
import { EdiDiagnostics, LocatedFinding, summarizeAll } from './diagnostics';
import { EdiStore, isEdiDocument } from './document';
import { looksLikeEdifact } from './edifact/parser';
import { EdiResultsProvider } from './resultsView';
import { RuleStore } from './ruleStore';
import { EdiStructureView } from './structureView';
import { EdiSymbolProvider } from './symbols';
import { EdiTreeProvider, TreeNode } from './tree';

const REFRESH_DELAY_MS = 300;

export function activate(context: vscode.ExtensionContext) {
	const store = new EdiStore();
	const tree = new EdiTreeProvider(store, async () => (await store.findFiles()).map(uri => ({ type: 'file', uri })));
	const structure = new EdiStructureView(store);
	const refreshTrees = () => {
		tree.refresh();
		structure.refresh();
	};
	const rules = new RuleStore();
	const diagnostics = new EdiDiagnostics(store, rules);
	const results = new EdiResultsProvider(diagnostics, () => structure.activeUri);
	const timers = new Map<string, NodeJS.Timeout>();

	const debounce = (key: string, action: () => void) => {
		clearTimeout(timers.get(key));
		timers.set(key, setTimeout(() => {
			timers.delete(key);
			action();
		}, REFRESH_DELAY_MS));
	};
	const refreshTree = () => debounce('tree', refreshTrees);

	const onOpen = async (document: vscode.TextDocument) => {
		if (document.languageId === 'plaintext' && document.uri.scheme === 'file' && looksLikeEdifact(document.getText())) {
			// Löst erneut onDidOpenTextDocument aus, dann mit der Sprache "edifact".
			await vscode.languages.setTextDocumentLanguage(document, 'edifact');
		} else if (isEdiDocument(document)) {
			// Die Sprache kann erst nach dem Öffnen des Editors erkannt worden sein.
			structure.followEditor();
			await diagnostics.check(document.uri);
			refreshTree();
		}
	};

	const checkFile = async (node?: TreeNode) => {
		const uri = node?.type === 'file' ? node.uri : vscode.window.activeTextEditor?.document.uri;
		if (!uri) {
			vscode.window.showWarningMessage('EDI: Keine Datei geöffnet.');
			return;
		}
		await showResult(await diagnostics.check(uri), vscode.workspace.asRelativePath(uri));
	};

	const checkAll = async () => {
		const files = await store.findFiles();
		const findings: LocatedFinding[] = [];
		for (const uri of files) {
			findings.push(...await diagnostics.check(uri));
		}
		await showResult(findings, `${files.length} Datei(en)`);
	};

	const onFileChanged = async (uri: vscode.Uri) => {
		store.invalidate(uri);
		if (diagnostics.get(uri)) {
			await diagnostics.check(uri);
		}
		refreshTree();
	};
	const chooseRules = async () => {
		const [folder] = await vscode.window.showOpenDialog({
			canSelectFolders: true, canSelectFiles: false, title: 'Ordner mit den MIG- und AHB-Dateien (BDEW-XML)', openLabel: 'Als Regelwerk verwenden',
		}) ?? [];
		if (folder) {
			await vscode.workspace.getConfiguration('edifact-energy').update('regelwerk', folder.fsPath, vscode.ConfigurationTarget.Global);
		}
	};
	const watcher = vscode.workspace.createFileSystemWatcher('**/*.{edi,edifact,txt}');

	context.subscriptions.push(
		diagnostics,
		rules,
		rules.onDidChange(() => debounce('regelwerk', () => void diagnostics.recheck())),
		diagnostics.onDidChange(() => results.refresh()),
		structure.onDidChangeDocument(() => results.refresh()),
		vscode.window.registerTreeDataProvider('edifact-energy.ergebnis', results),
		structure,
		watcher,
		watcher.onDidCreate(refreshTree),
		watcher.onDidChange(onFileChanged),
		watcher.onDidDelete(uri => {
			store.invalidate(uri);
			diagnostics.clear(uri);
			refreshTree();
		}),
		vscode.window.createTreeView('edifact-energy.dateien', { treeDataProvider: tree, showCollapseAll: true }),
		vscode.languages.registerDocumentSymbolProvider('edifact', new EdiSymbolProvider(store), { label: 'EDI' }),
		vscode.workspace.onDidOpenTextDocument(onOpen),
		vscode.workspace.onDidChangeTextDocument(({ document }) => {
			if (isEdiDocument(document)) {
				debounce(document.uri.toString(), () => {
					if (!document.isClosed) {
						void diagnostics.check(document.uri);
						refreshTrees();
					}
				});
			}
		}),
		vscode.workspace.onDidCloseTextDocument(document => {
			if (document.languageId === 'edifact') {
				// Verworfene Änderungen dürfen nicht im Cache bleiben.
				store.invalidate(document.uri);
				diagnostics.clear(document.uri);
				structure.documentClosed(document.uri);
				refreshTree();
			}
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('edifact-energy.regelwerk')) {
				rules.reload();
			}
			if (event.affectsConfiguration('edifact-energy.dateimuster')) {
				refreshTree();
			}
		}),
		vscode.commands.registerCommand('edifact-energy.pruefen', checkFile),
		vscode.commands.registerCommand('edifact-energy.allePruefen', checkAll),
		vscode.commands.registerCommand('edifact-energy.regelwerkWaehlen', chooseRules),
		vscode.commands.registerCommand('edifact-energy.aktualisieren', () => {
			store.invalidate();
			rules.reload();
			refreshTrees();
		}),
		{ dispose: () => timers.forEach(timer => clearTimeout(timer)) },
	);

	vscode.workspace.textDocuments.forEach(document => void onOpen(document));

	// Für die Integrationstests.
	return { structureView: structure.view, results };
}

async function showResult(findings: LocatedFinding[], subject: string) {
	const message = `${subject} geprüft. ${summarizeAll(findings)}`;
	if (findings.length > 0) {
		await vscode.commands.executeCommand('workbench.actions.view.problems');
	}
	if (findings.some(f => f.severity === 'error')) {
		vscode.window.showErrorMessage(message);
	} else if (findings.some(f => f.severity === 'warning')) {
		vscode.window.showWarningMessage(message);
	} else {
		vscode.window.showInformationMessage(message);
	}
}

// This method is called when your extension is deactivated
export function deactivate() {}
