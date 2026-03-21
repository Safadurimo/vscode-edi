import * as vscode from 'vscode';
import { formatEdi } from './ediFormatter';

export { formatEdi };

export function activate(context: vscode.ExtensionContext) {
    console.log('EDI extension is now active');

    const formatDocument = vscode.commands.registerCommand('vscode-edi.formatDocument', () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor || editor.document.languageId !== 'edi') {
            return;
        }

        const document = editor.document;
        const text = document.getText();
        const formatted = formatEdi(text);

        editor.edit(editBuilder => {
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(text.length)
            );
            editBuilder.replace(fullRange, formatted);
        });
    });

    context.subscriptions.push(formatDocument);

    // Register document formatting provider
    const formattingProvider = vscode.languages.registerDocumentFormattingEditProvider('edi', {
        provideDocumentFormattingEdits(document: vscode.TextDocument): vscode.TextEdit[] {
            const text = document.getText();
            const formatted = formatEdi(text);
            const fullRange = new vscode.Range(
                document.positionAt(0),
                document.positionAt(text.length)
            );
            return [vscode.TextEdit.replace(fullRange, formatted)];
        }
    });

    context.subscriptions.push(formattingProvider);
}

export function deactivate() {}
