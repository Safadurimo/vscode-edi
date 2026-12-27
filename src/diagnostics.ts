import * as vscode from 'vscode';
import { EdiStore } from './document';
import { CATEGORIES, Category, Finding, checkAll } from './edifact/check';
import { Severity } from './edifact/parser';
import { RuleStore } from './ruleStore';

const SEVERITIES: Record<Severity, vscode.DiagnosticSeverity> = {
	error: vscode.DiagnosticSeverity.Error,
	warning: vscode.DiagnosticSeverity.Warning,
	info: vscode.DiagnosticSeverity.Information,
};

export interface LocatedFinding extends Finding {
	range: vscode.Range;
}

/** Prüft Dateien und zeigt die Befunde im Panel "Probleme", Quelle ist EDIFACT, MIG oder AHB. */
export class EdiDiagnostics implements vscode.Disposable {
	private readonly collection = vscode.languages.createDiagnosticCollection('edifact');
	private readonly findings = new Map<string, LocatedFinding[]>();
	private readonly changed = new vscode.EventEmitter<vscode.Uri>();
	readonly onDidChange = this.changed.event;

	constructor(private readonly store: EdiStore, private readonly rules: RuleStore) { }

	async check(uri: vscode.Uri): Promise<LocatedFinding[]> {
		const [document, book] = await Promise.all([this.store.get(uri), this.rules.get()]);
		const findings = checkAll(document.parsed, book).map(f => ({ ...f, range: document.range(f) }));
		this.findings.set(uri.toString(), findings);
		this.collection.set(uri, findings.map(finding => {
			const diagnostic = new vscode.Diagnostic(finding.range, finding.message, SEVERITIES[finding.severity]);
			diagnostic.source = finding.category;
			diagnostic.code = finding.code;
			return diagnostic;
		}));
		this.changed.fire(uri);
		return findings;
	}

	/** Letztes Ergebnis, undefined wenn die Datei nicht geprüft ist. */
	get(uri: vscode.Uri): LocatedFinding[] | undefined {
		return this.findings.get(uri.toString());
	}

	/** Wiederholt die Prüfung aller bereits geprüften Dateien, etwa nach geändertem Regelwerk. */
	async recheck(): Promise<void> {
		for (const key of [...this.findings.keys()]) {
			try {
				await this.check(vscode.Uri.parse(key));
			} catch {
				this.clear(vscode.Uri.parse(key)); // Datei nicht mehr lesbar
			}
		}
	}

	clear(uri: vscode.Uri): void {
		this.findings.delete(uri.toString());
		this.collection.delete(uri);
		this.changed.fire(uri);
	}

	dispose(): void {
		this.collection.dispose();
		this.changed.dispose();
	}
}

/** Zählt Fehler, Warnungen und übersprungene Prüfungen einer Stufe in Worten. */
export function summarize(findings: Finding[], category: Category): string {
	const own = findings.filter(f => f.category === category);
	const errors = own.filter(f => f.severity === 'error').length;
	const warnings = own.filter(f => f.severity === 'warning').length;
	const parts = [
		errors && `${errors} Fehler`,
		warnings && `${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}`,
		own.some(f => f.code === 'nicht-geprueft') && 'nicht vollständig geprüft',
	].filter(Boolean);
	return parts.join(', ') || 'keine Fehler';
}

export function summarizeAll(findings: Finding[]): string {
	return CATEGORIES.map(category => `${category}: ${summarize(findings, category)}`).join(' · ');
}
