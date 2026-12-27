// Syntaxprüfung: Umschlag (UNB/UNH/UNT/UNZ), Zähler, Referenzen und formale Regeln.
// Prüft nicht gegen MIG oder AHB.

import { MESSAGE_TYPES, SEGMENTS } from './catalog';
import { Issue, ParseResult, Segment, Severity, parse, valueOf } from './parser';

export function validate(text: string): Issue[] {
	return validateParsed(parse(text));
}

export function validateParsed({ segments, issues: syntaxIssues, delimiters }: ParseResult): Issue[] {
	const issues = [...syntaxIssues];
	const report = (at: { start: number; end: number }, severity: Severity, code: string, message: string) =>
		issues.push({ start: at.start, end: Math.max(at.end, at.start + 1), severity, code, message });
	const elementOrSegment = (segment: Segment, element: number) => segment.elements[element - 1] ?? segment;

	if (segments.length === 0) {
		report({ start: 0, end: 1 }, 'error', 'datei-leer', 'Die Datei enthält keine EDIFACT-Segmente.');
		return issues;
	}

	let unb: Segment | undefined;
	let unh: Segment | undefined;
	let hasGroups = false;
	let messageCount = 0;
	let segmentCount = 0;
	let references = new Set<string>();
	let strayReported = false;

	const closeMessage = () => {
		if (unh) {
			report(unh, 'error', 'unt-fehlt', `Nachricht "${valueOf(unh, 1)}" wird nicht mit UNT abgeschlossen.`);
			unh = undefined;
		}
	};
	const closeInterchange = () => {
		closeMessage();
		if (unb) {
			report(unb, 'error', 'unz-fehlt', 'Die Übertragungsdatei wird nicht mit UNZ abgeschlossen.');
			unb = undefined;
		}
	};
	const checkCount = (segment: Segment, actual: number, what: string) => {
		const stated = valueOf(segment, 1);
		if (!/^\d+$/.test(stated) || Number(stated) !== actual) {
			report(elementOrSegment(segment, 1), 'error', 'zaehler', `${segment.tag} nennt "${stated}" ${what}, gezählt wurden ${actual}.`);
		}
	};
	const checkReference = (segment: Segment, expected: string, head: string) => {
		if (valueOf(segment, 2) !== expected) {
			report(elementOrSegment(segment, 2), 'error', 'referenz', `Referenz "${valueOf(segment, 2)}" im ${segment.tag} stimmt nicht mit "${expected}" aus dem ${head} überein.`);
		}
	};

	if (segments[0].tag !== 'UNB') {
		report(segments[0], 'error', 'unb-fehlt', 'Die Übertragungsdatei muss mit UNB beginnen (davor ist nur UNA zulässig).');
	}

	for (const segment of segments) {
		segmentCount++;
		checkFormat(segment);

		switch (segment.tag) {
			case 'UNB':
				closeInterchange();
				unb = segment;
				messageCount = 0;
				hasGroups = false;
				references = new Set();
				checkUnb(segment);
				break;
			case 'UNG':
			case 'UNE':
				hasGroups = true;
				report(segment, 'warning', 'gruppen', 'Nachrichtengruppen (UNG/UNE) sind in EDI@Energy nicht vorgesehen.');
				break;
			case 'UNH':
				closeMessage();
				unh = segment;
				segmentCount = 1;
				messageCount++;
				strayReported = false;
				checkUnh(segment);
				break;
			case 'UNT':
				if (!unh) {
					report(segment, 'error', 'unh-fehlt', 'UNT ohne zugehöriges UNH.');
					break;
				}
				checkCount(segment, segmentCount, 'Segmente');
				checkReference(segment, valueOf(unh, 1), 'UNH');
				unh = undefined;
				break;
			case 'UNZ':
				closeMessage();
				if (!unb) {
					if (segments[0].tag === 'UNB') {
						report(segment, 'error', 'unb-fehlt', 'UNZ ohne zugehöriges UNB.');
					}
					break;
				}
				if (!hasGroups) {
					checkCount(segment, messageCount, 'Nachrichten');
				}
				if (messageCount === 0) {
					report(unb, 'error', 'keine-nachricht', 'Die Übertragungsdatei enthält keine Nachricht.');
				}
				checkReference(segment, valueOf(unb, 5), 'UNB');
				unb = undefined;
				break;
			default:
				if (!unh && !strayReported) {
					report(segment, 'error', 'ausserhalb', `Segment ${segment.tag} steht außerhalb einer Nachricht (UNH bis UNT).`);
					strayReported = true;
				}
				if (segment.tag === 'DTM') {
					checkDtm(segment);
				}
		}
	}
	closeInterchange();
	return issues.sort((a, b) => a.start - b.start);

	function checkFormat(segment: Segment) {
		if (/^[A-Z][A-Z0-9]{2}$/.test(segment.tag) && !Object.hasOwn(SEGMENTS, segment.tag)) {
			report({ start: segment.start, end: segment.start + 3 }, 'warning', 'segment-unbekannt', `Segment ${segment.tag} ist in EDI@Energy-Nachrichten nicht bekannt.`);
		}
		const lastElement = segment.elements.at(-1);
		if (!lastElement) {
			if (/^[A-Z][A-Z0-9]{2}$/.test(segment.tag)) {
				report(segment, 'error', 'segment-ohne-daten', `Segment ${segment.tag} enthält keine Daten.`);
			}
			return;
		}
		if (lastElement.components.every(c => c.value === '')) {
			report({ start: lastElement.start - 1, end: lastElement.end }, 'warning', 'trennzeichen-ueberzaehlig', `Überzähliges Trennzeichen "${delimiters.element}" am Segmentende.`);
		}
		for (const element of segment.elements) {
			const last = element.components.at(-1)!;
			if (element.components.length > 1 && last.value === '') {
				report({ start: last.start - 1, end: last.end }, 'warning', 'trennzeichen-ueberzaehlig', `Überzähliges Trennzeichen "${delimiters.component}" am Ende des Datenelements.`);
			}
		}
	}

	function required(segment: Segment, element: number, component: number, name: string) {
		if (valueOf(segment, element, component) === '') {
			report(elementOrSegment(segment, element), 'error', 'pflichtangabe', `Pflichtangabe fehlt im ${segment.tag}: ${name}.`);
		}
	}

	function checkUnb(segment: Segment) {
		required(segment, 1, 1, 'Syntaxbezeichner');
		required(segment, 2, 1, 'Absender');
		required(segment, 3, 1, 'Empfänger');
		required(segment, 4, 1, 'Erstellungsdatum');
		required(segment, 4, 2, 'Erstellungszeit');
		required(segment, 5, 1, 'Datenaustauschreferenz');
		const syntax = `${valueOf(segment, 1, 1)}:${valueOf(segment, 1, 2)}`;
		if (valueOf(segment, 1, 1) && syntax !== 'UNOC:3') {
			report(elementOrSegment(segment, 1), 'warning', 'syntaxkennung', `EDI@Energy verwendet UNOC:3, angegeben ist "${syntax}".`);
		}
		const date = valueOf(segment, 4, 1);
		const time = valueOf(segment, 4, 2);
		if (date && time && !(/^\d{6}$/.test(date) && /^\d{4}$/.test(time) && isDateTime(`20${date}${time}`))) {
			report(elementOrSegment(segment, 4), 'error', 'datum', `Ungültiger Erstellungszeitpunkt "${date}:${time}": erwartet wird JJMMTT:HHMM.`);
		}
	}

	function checkUnh(segment: Segment) {
		required(segment, 1, 1, 'Nachrichtenreferenznummer');
		required(segment, 2, 1, 'Nachrichtentyp');
		required(segment, 2, 2, 'Versionsnummer');
		required(segment, 2, 3, 'Freigabenummer');
		required(segment, 2, 4, 'Verwaltende Organisation');
		const reference = valueOf(segment, 1);
		if (reference && references.has(reference)) {
			report(elementOrSegment(segment, 1), 'error', 'referenz', `Nachrichtenreferenz "${reference}" kommt mehrfach vor.`);
		}
		references.add(reference);
		const type = valueOf(segment, 2);
		if (type && !Object.hasOwn(MESSAGE_TYPES, type)) {
			report(elementOrSegment(segment, 2), 'warning', 'nachrichtentyp', `Nachrichtentyp "${type}" ist in EDI@Energy nicht bekannt.`);
		}
	}

	function checkDtm(segment: Segment) {
		if (segment.elements.length > 1) {
			report(segment.elements[1], 'error', 'datum', `DTM hat nur ein Datenelement. Fehlt vor "${delimiters.element}" das Freigabezeichen "${delimiters.release}"?`);
			return;
		}
		const value = valueOf(segment, 1, 2);
		const format = DATE_FORMATS[valueOf(segment, 1, 3)];
		if (value && format && !(format.pattern.test(value) && isDateTime(value))) {
			report(segment.elements[0].components[1], 'error', 'datum', `"${value}" passt nicht zum Format ${valueOf(segment, 1, 3)} (${format.label}).`);
		}
	}
}

const DATE_FORMATS: Record<string, { pattern: RegExp; label: string } | undefined> = {
	102: { pattern: /^\d{8}$/, label: 'JJJJMMTT' },
	203: { pattern: /^\d{12}$/, label: 'JJJJMMTTHHMM' },
	303: { pattern: /^\d{12}[+-]\d{2}$/, label: 'JJJJMMTTHHMM mit Zeitzone, z. B. ?+00' },
	602: { pattern: /^\d{4}$/, label: 'JJJJ' },
	610: { pattern: /^\d{6}$/, label: 'JJJJMM' },
};

/** Prüft JJJJ[MM[TT[HHMM]]] auf ein real existierendes Datum. */
function isDateTime(value: string): boolean {
	const part = (from: number, to: number, fallback: number) => value.length >= to ? Number(value.slice(from, to)) : fallback;
	const [year, month, day, hour, minute] = [part(0, 4, 0), part(4, 6, 1), part(6, 8, 1), part(8, 10, 0), part(10, 12, 0)];
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCMonth() === month - 1 && date.getUTCDate() === day && hour < 24 && minute < 60;
}
