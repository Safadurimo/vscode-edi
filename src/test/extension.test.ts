import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';
import { EdiStore } from '../document';
import { EdiResultsProvider } from '../resultsView';
import { EdiTreeProvider, TreeNode, documentNodes } from '../tree';

const example = (name: string) => vscode.Uri.joinPath(vscode.workspace.workspaceFolders![0].uri, name);

async function waitFor(condition: () => boolean) {
	for (let i = 0; i < 100 && !condition(); i++) {
		await new Promise(resolve => setTimeout(resolve, 50));
	}
	assert.ok(condition(), 'Zeitüberschreitung');
}

suite('Erweiterung in VS Code', function () {
	this.timeout(10000);

	const setRules = (folder: string | undefined) =>
		vscode.workspace.getConfiguration('edifact-energy').update('regelwerk', folder, vscode.ConfigurationTarget.Global);
	// Unabhängig davon, ob unter examples/regelwerk echte BDEW-Dateien liegen.
	suiteSetup(() => setRules(path.join(__dirname, '../../src/test/regelwerk')));
	suiteTeardown(() => setRules(undefined));

	test('gültige Datei: Sprache, Zeichensatz, Gliederung, keine Befunde', async () => {
		const document = await vscode.workspace.openTextDocument(example('mscons-gueltig.edi'));
		assert.strictEqual(document.languageId, 'edifact');
		assert.ok(document.getText().includes('Erika Müller'));
		const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>('vscode.executeDocumentSymbolProvider', document.uri);
		assert.strictEqual(symbols[0].name, 'Übertragungsdatei REF0001');
		assert.ok(symbols[0].children.some(s => s.name.startsWith('MSCONS')));
		// Für MSCONS enthält das Test-Regelwerk nichts: nur die beiden Hinweise darauf.
		await waitFor(() => vscode.languages.getDiagnostics(document.uri).length > 0);
		assert.deepStrictEqual(vscode.languages.getDiagnostics(document.uri).map(d => `${d.source} ${d.code}`), ['MIG nicht-geprueft', 'AHB nicht-geprueft']);
	});

	test('fehlerhafte Datei: Befunde erscheinen und folgen Änderungen', async () => {
		const document = await vscode.workspace.openTextDocument(example('utilmd-fehlerhaft.edi'));
		const codes = () => vscode.languages.getDiagnostics(document.uri).filter(d => d.source === 'EDIFACT').map(d => d.code);
		await waitFor(() => codes().length > 0);
		assert.deepStrictEqual(codes(), ['datum', 'datum', 'segmentende-fehlt', 'zaehler', 'referenz', 'zaehler']);
		assert.strictEqual(vscode.languages.getDiagnostics(document.uri).find(d => d.code === 'segmentende-fehlt')!.range.start.line, 11);

		const edit = new vscode.WorkspaceEdit();
		edit.insert(document.uri, document.lineAt(11).range.end, '\'');
		await vscode.workspace.applyEdit(edit);
		await waitFor(() => !codes().includes('segmentende-fehlt'));
	});

	test('Baum: Datei > Übertragungsdatei > Nachricht > Segment > Element', async () => {
		const store = new EdiStore();
		const tree = new EdiTreeProvider(store, async () => (await store.findFiles()).map(uri => ({ type: 'file', uri })));
		const files = await tree.getChildren();
		assert.ok(files.length >= 2);
		let node: TreeNode = files.find(f => f.type === 'file' && f.uri.path.endsWith('mscons-gueltig.edi'))!;
		const labels: string[] = [];
		for (const label of ['Übertragungsdatei', 'MSCONS', 'BGM', 'Element 2']) {
			const children: TreeNode[] = await tree.getChildren(node);
			node = children.find(c => String(tree.getTreeItem(c).label).startsWith(label))!;
			assert.ok(node, label);
			labels.push(String(tree.getTreeItem(node).description));
		}
		assert.strictEqual(labels.at(-1), 'MSG0001');
	});

	test('findet das Segment an jeder Textposition', async () => {
		const store = new EdiStore();
		const document = await store.get(example('mscons-gueltig.edi'));
		const tree = new EdiTreeProvider(store, async () => documentNodes(document));
		for (const segment of document.parsed.segments) {
			for (const offset of [segment.start, segment.end]) {
				const found = await tree.findAt(offset);
				assert.ok(found?.type === 'edi' && found.node.kind === 'segment');
				assert.strictEqual(found.node.segment, segment);
			}
		}
	});

	test('Dokumentstruktur folgt aktivem Editor und Cursor', async () => {
		const extension = vscode.extensions.all.find(e => e.packageJSON.name === 'edifact-energy')!;
		const { structureView: view } = await extension.activate() as { structureView: vscode.TreeView<TreeNode> };
		await vscode.commands.executeCommand('edifact-energy.struktur.focus');
		await waitFor(() => view.visible);

		await vscode.window.showTextDocument(example('utilmd-fehlerhaft.edi'));
		await waitFor(() => view.description === 'utilmd-fehlerhaft.edi');
		await vscode.window.showTextDocument(example('mscons-gueltig.edi'));
		await waitFor(() => view.description === 'mscons-gueltig.edi');

		const selectedTag = () => {
			const [item] = view.selection;
			return item?.type === 'edi' && item.node.kind === 'segment' ? item.node.segment.tag : undefined;
		};
		// cursorMove zählt als Tastatureingabe: UNA, UNB, UNH, BGM.
		await vscode.commands.executeCommand('cursorTop');
		await vscode.commands.executeCommand('cursorMove', { to: 'down', by: 'line', value: 3 });
		await waitFor(() => selectedTag() === 'BGM');
		// QTY liegt fünf Ebenen tief und war noch nicht aufgeklappt.
		await vscode.commands.executeCommand('cursorMove', { to: 'down', by: 'line', value: 14 });
		await waitFor(() => selectedTag() === 'QTY');

		const other = await vscode.workspace.openTextDocument({ content: 'kein EDI' });
		await vscode.window.showTextDocument(other);
		await waitFor(() => view.description === undefined);
	});

	test('Prüfergebnis trennt EDIFACT, MIG und AHB', async () => {
		const extension = vscode.extensions.all.find(e => e.packageJSON.name === 'edifact-energy')!;
		const { results } = await extension.activate() as { results: EdiResultsProvider };
		// Je ein Fehler: Zähler im UNZ (EDIFACT), Menge ohne Zahl (MIG), LOC fehlt (AHB).
		const document = await vscode.workspace.openTextDocument({
			language: 'edifact',
			content: [
				'UNB+UNOC:3+A:500+B:500+261201:0815+R1', 'UNH+1+UTILTS:D:18A:UN:T1', 'BGM+Z36+DOK1',
				'NAD+MS+9900000000001::293', 'NAD+MR+9900000000002::293', 'IDE+24+V1', 'RFF+Z13:25001',
				'SEQ+Z37', 'QTY+220:abc', 'UNT+9+1', 'UNZ+5+R1',
			].map(s => `${s}'`).join('\n'),
		});
		await vscode.window.showTextDocument(document);
		await waitFor(() => vscode.languages.getDiagnostics(document.uri).length === 3);
		assert.deepStrictEqual(
			vscode.languages.getDiagnostics(document.uri).map(d => `${d.source} ${d.code}`).sort(),
			['AHB segment-fehlt', 'EDIFACT zaehler', 'MIG format'],
		);
		const categories = results.getChildren();
		assert.deepStrictEqual(categories.map(c => results.getTreeItem(c)).map(i => `${i.label}: ${i.description}`), ['EDIFACT: 1 Fehler', 'MIG: 1 Fehler', 'AHB: 1 Fehler']);
		assert.deepStrictEqual(categories.map(c => results.getChildren(c).length), [1, 1, 1]);

		// Ohne Regelwerk entfallen MIG- und AHB-Befunde, der EDIFACT-Befund bleibt.
		await setRules('gibt-es-nicht');
		await waitFor(() => vscode.languages.getDiagnostics(document.uri).filter(d => d.code === 'nicht-geprueft').length === 2);
		assert.strictEqual(vscode.languages.getDiagnostics(document.uri).length, 3);
	});

	test('.txt mit EDIFACT-Inhalt wird erkannt, anderer Text nicht', async () => {
		const edi = example('tmp-edi.txt');
		const other = example('tmp-notiz.txt');
		try {
			await vscode.workspace.fs.writeFile(edi, Buffer.from('UNA:+.? \'UNB+UNOC:3\''));
			await vscode.workspace.fs.writeFile(other, Buffer.from('Nur eine Notiz'));
			await vscode.workspace.openTextDocument(edi);
			await waitFor(() => vscode.workspace.textDocuments.some(d => d.uri.toString() === edi.toString() && d.languageId === 'edifact'));
			const files = (await new EdiStore().findFiles()).map(u => u.toString());
			assert.ok(files.includes(edi.toString()));
			assert.ok(!files.includes(other.toString()));
		} finally {
			await vscode.workspace.fs.delete(edi);
			await vscode.workspace.fs.delete(other);
		}
	});

	test('Kommando "Alle Dateien prüfen" läuft durch', async () => {
		await vscode.commands.executeCommand('edifact-energy.allePruefen');
		assert.ok(vscode.languages.getDiagnostics(example('utilmd-fehlerhaft.edi')).length > 0);
	});
});
