import * as vscode from 'vscode';
import { EdiDiagnostics, LocatedFinding, summarizeAll } from './diagnostics';
import { EdiStore, isEdiDocument } from './document';
import { looksLikeEdifact } from './edifact/parser';
import { RuleStore } from './ruleStore';
import { EdiSymbolProvider } from './symbols';

const REFRESH_DELAY_MS = 300;

export function activate(context: vscode.ExtensionContext) {
	const store = new EdiStore();
	const rules = new RuleStore();
	const diagnostics = new EdiDiagnostics(store, rules);
	const timers = new Map<string, NodeJS.Timeout>();

	const debounce = (key: string, action: () => void) => {
		clearTimeout(timers.get(key));
		timers.set(key, setTimeout(() => {
			timers.delete(key);
			action();
		}, REFRESH_DELAY_MS));
	};

	const onOpen = async (document: vscode.TextDocument) => {
		if (document.languageId === 'plaintext' && document.uri.scheme === 'file' && looksLikeEdifact(document.getText())) {
			// Löst erneut onDidOpenTextDocument aus, dann mit der Sprache "edifact".
			await vscode.languages.setTextDocumentLanguage(document, 'edifact');
		} else if (isEdiDocument(document)) {
			await diagnostics.check(document.uri);
		}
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
	};
	const watcher = vscode.workspace.createFileSystemWatcher('**/*.{edi,edifact,txt}');

	context.subscriptions.push(
		diagnostics,
		rules,
		rules.onDidChange(() => debounce('regelwerk', () => void diagnostics.recheck())),
		watcher,
		watcher.onDidChange(onFileChanged),
		watcher.onDidDelete(uri => {
			store.invalidate(uri);
			diagnostics.clear(uri);
		}),
		vscode.languages.registerDocumentSymbolProvider('edifact', new EdiSymbolProvider(store), { label: 'EDI' }),
		vscode.workspace.onDidOpenTextDocument(onOpen),
		vscode.workspace.onDidChangeTextDocument(({ document }) => {
			if (isEdiDocument(document)) {
				debounce(document.uri.toString(), () => {
					if (!document.isClosed) {
						void diagnostics.check(document.uri);
					}
				});
			}
		}),
		vscode.workspace.onDidCloseTextDocument(document => {
			if (document.languageId === 'edifact') {
				// Verworfene Änderungen dürfen nicht im Cache bleiben.
				store.invalidate(document.uri);
				diagnostics.clear(document.uri);
			}
		}),
		vscode.workspace.onDidChangeConfiguration(event => {
			if (event.affectsConfiguration('edifact-energy.regelwerk')) {
				rules.reload();
			}
		}),
		vscode.commands.registerCommand('edifact-energy.allePruefen', checkAll),
		{ dispose: () => timers.forEach(timer => clearTimeout(timer)) },
	);

	vscode.workspace.textDocuments.forEach(document => void onOpen(document));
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
