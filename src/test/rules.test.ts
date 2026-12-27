import * as assert from 'assert';
import { readFileSync } from 'fs';
import * as path from 'path';
import { checkAll } from '../edifact/check';
import { parse } from '../edifact/parser';
import { RuleBook } from '../edifact/rules';
import { parseXml } from '../edifact/xml';

const read = (name: string) => readFileSync(path.join(__dirname, '../../src/test/regelwerk', name), 'utf8');

const BODY = [
	'BGM+Z36+DOK1', 'NAD+MS+9900000000001::293', 'NAD+MR+9900000000002::293',
	'IDE+24+V1', 'LOC+172+X1', 'STS+Z23+Z33', 'RFF+Z13:25001', 'SEQ+Z37', 'QTY+220:1.5', 'SEQ+Z37', 'QTY+220:2',
];
const message = (body: string[], version = 'T1') =>
	`UNB+UNOC:3+A:500+B:500+261201:0815+R1'UNH+1+UTILTS:D:18A:UN:${version}'${body.map(s => `${s}'`).join('')}UNT+${body.length + 2}+1'UNZ+1+R1'`;

suite('MIG- und AHB-Prüfung', () => {
	const book = new RuleBook();
	suiteSetup(() => {
		assert.ok(book.add(read('mig.xml')));
		assert.ok(book.add(read('ahb.xml')));
	});

	const check = (body: string[], rules = book, version?: string) =>
		checkAll(parse(message(body, version)), rules).map(f => `${f.category} ${f.code}`);
	const replace = (from: string, ...to: string[]) => BODY.flatMap(s => s === from ? to : [s]);

	test('gültige Nachricht ohne Befunde', () => assert.deepStrictEqual(check(BODY), []));
	test('mehrere Vorgänge', () => assert.deepStrictEqual(check([...BODY, ...BODY.slice(3)]), []));

	test('MIG: Pflichtgruppe fehlt, AHB meldet sie nicht doppelt', () =>
		assert.deepStrictEqual(check(replace('NAD+MR+9900000000002::293')), ['MIG segment-fehlt']));
	test('MIG: Pflichtsegment in Gruppe fehlt', () =>
		assert.deepStrictEqual(check(replace('QTY+220:2')), ['MIG segment-fehlt']));
	test('MIG: unbekannter Qualifier und Code', () => {
		assert.deepStrictEqual(check(replace('NAD+MR+9900000000002::293', 'NAD+XX+9900000000002::293')), ['MIG code']);
		assert.deepStrictEqual(check(replace('STS+Z23+Z33', 'STS+Z23+Z99')), ['MIG code']);
	});
	test('MIG: Segment nicht vorgesehen', () =>
		assert.deepStrictEqual(check([...BODY.slice(0, 7), 'CCI+Z30', ...BODY.slice(7)]), ['MIG segment-unerwartet']));
	test('MIG: Reihenfolge', () =>
		assert.deepStrictEqual(check(['BGM+Z36+DOK1', ...BODY.slice(1, 4), 'STS+Z23+Z33', 'LOC+172+X1', ...BODY.slice(6)]), ['MIG reihenfolge']));
	test('MIG: Wiederholung', () =>
		assert.deepStrictEqual(check(replace('LOC+172+X1', 'LOC+172+X1', 'LOC+172+X2')), ['MIG wiederholung']));
	test('MIG: Format, fehlende und nicht vorgesehene Angabe', () => {
		assert.deepStrictEqual(check(replace('QTY+220:2', 'QTY+220:abc')), ['MIG format']);
		assert.deepStrictEqual(check(replace('QTY+220:2', 'QTY+220:123456')), ['MIG format']);
		assert.deepStrictEqual(check(replace('NAD+MS+9900000000001::293', 'NAD+MS+9900000000001')), ['MIG angabe-fehlt']);
		assert.deepStrictEqual(check(replace('NAD+MS+9900000000001::293', 'NAD+MS+9900000000001:X:293')), ['MIG angabe-unerwartet']);
	});

	test('AHB: Muss-Segment fehlt, bedingtes Muss bleibt unbeanstandet', () => {
		assert.deepStrictEqual(check(replace('LOC+172+X1')), ['AHB segment-fehlt']);
		assert.deepStrictEqual(check(replace('STS+Z23+Z33')), []);
	});
	test('AHB: Code laut MIG erlaubt, für den Prüfidentifikator nicht', () => {
		assert.deepStrictEqual(check(replace('BGM+Z36+DOK1', 'BGM+Z37+DOK1')), ['AHB code']);
		assert.deepStrictEqual(check(replace('STS+Z23+Z33', 'STS+Z23+Z34')), ['AHB code']);
	});
	test('AHB: Segment und Gruppe für den Prüfidentifikator nicht vorgesehen', () => {
		const other = ['BGM+Z37+DOK1', ...BODY.slice(1, 4), 'STS+Z23+Z33', 'RFF+Z13:25002'];
		assert.deepStrictEqual(check(other), []);
		assert.deepStrictEqual(check([...other.slice(0, 4), 'LOC+172+X1', ...other.slice(4)]), ['AHB segment-unerwartet']);
		// Die Gruppe wird gemeldet, ihr Inhalt nicht zusätzlich.
		assert.deepStrictEqual(check([...other, 'SEQ+Z37', 'QTY+220:1']), ['AHB segment-unerwartet']);
	});
	test('AHB: unbekannter Prüfidentifikator', () =>
		assert.deepStrictEqual(check(replace('RFF+Z13:25001', 'RFF+Z13:99999')), ['AHB pruefidentifikator']));

	test('ohne Regelwerk wird die übersprungene Prüfung gemeldet', () => {
		assert.deepStrictEqual(check(BODY, new RuleBook()), ['MIG nicht-geprueft', 'AHB nicht-geprueft']);
		assert.deepStrictEqual(check(BODY, book, 'X9'), ['MIG nicht-geprueft', 'AHB nicht-geprueft']);
		const migOnly = new RuleBook();
		migOnly.add(read('mig.xml'));
		assert.deepStrictEqual(check(BODY, migOnly), ['AHB nicht-geprueft']);
	});
	test('Syntaxfehler bleiben EDIFACT, allgemeine Vorgaben zählen zur MIG', () => {
		const text = message(BODY).replace('UNOC:3', 'UNOA:1').replace('UNZ+1', 'UNZ+2');
		assert.deepStrictEqual(checkAll(parse(text), book).map(f => f.category), ['MIG', 'EDIFACT']);
	});
	test('übersteht abgeschnittene Nachrichten', () => {
		const text = message(BODY);
		for (let length = 0; length <= text.length; length++) {
			checkAll(parse(text.slice(0, length)), book);
		}
	});

	test('XML: Entitäten, Kommentare und Fehler', () => {
		const node = parseXml('<?xml version="1.0"?><!-- <x> --><a n="1 &gt; 0"><b/>T&#228;&amp;<![CDATA[<c>]]></a>');
		assert.strictEqual(node.attributes.n, '1 > 0');
		assert.strictEqual(node.text, 'Tä&<c>');
		assert.throws(() => parseXml('<a><b></a>'));
		assert.throws(() => parseXml('<a>'));
		assert.strictEqual(new RuleBook().add('<andere/>'), false);
	});
});
