import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';
import { EdiStore } from '../document';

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

	test('Gliederung reicht bis zur Komponente', async () => {
		const { uri } = await vscode.workspace.openTextDocument(example('mscons-gueltig.edi'));
		let symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>('vscode.executeDocumentSymbolProvider', uri);
		const details: string[] = [];
		for (const label of ['Übertragungsdatei', 'UNB', 'Element 2', 'Komponente 2']) {
			const symbol = symbols.find(s => s.name.startsWith(label))!;
			assert.ok(symbol, label);
			details.push(symbol.detail);
			symbols = symbol.children;
		}
		assert.strictEqual(details[3], details[2].split(' : ')[1]);
	});

	test('Probleme nennen die Stufe EDIFACT, MIG und AHB', async () => {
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

	test('Kommandos aus package.json sind registriert, und nur diese', async () => {
		const extension = vscode.extensions.getExtension('MartinBoeschen.edifact-energy')!;
		await extension.activate();
		const declared = (extension.packageJSON.contributes.commands as { command: string }[]).map(c => c.command);
		const registered = (await vscode.commands.getCommands(true)).filter(c => /^edifact-energy\.[^.]+$/.test(c));
		assert.deepStrictEqual(registered.sort(), declared.sort());
	});
});
