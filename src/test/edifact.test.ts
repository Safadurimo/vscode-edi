import * as assert from 'assert';
import { looksLikeEdifact, parse, valueOf } from '../edifact/parser';
import { EdiNode, buildTree } from '../edifact/structure';
import { validate } from '../edifact/validator';

const UNB = 'UNB+UNOC:3+A:500+B:500+261201:0815+R1\'';
const wrap = (body: string, count: number) => `${UNB}UNH+1+UTILMD:D:11A:UN:S1.1'${body}UNT+${count}+1'UNZ+1+R1'`;
const codes = (text: string) => validate(text).map(i => i.code);

suite('Parser', () => {
	test('löst Freigabezeichen auf', () => {
		const { segments } = parse('FTX+a?+b:c?\'d+??\'');
		assert.strictEqual(valueOf(segments[0], 1, 1), 'a+b');
		assert.strictEqual(valueOf(segments[0], 1, 2), 'c\'d');
		assert.strictEqual(valueOf(segments[0], 2), '?');
	});

	test('verwendet Trennzeichen aus UNA', () => {
		const { segments, issues } = parse('UNA|*.! ~BGM*E01|x*a!*b~');
		assert.deepStrictEqual(issues, []);
		assert.strictEqual(valueOf(segments[0], 1, 2), 'x');
		assert.strictEqual(valueOf(segments[0], 2), 'a*b');
	});

	test('Offsets zeigen auf den Originaltext', () => {
		const text = 'BGM+E01\'\r\nRFF+Z13:55?+1\'';
		const component = parse(text).segments[1].elements[0].components[1];
		assert.strictEqual(text.slice(component.start, component.end), '55?+1');
	});

	test('erkennt EDIFACT am Inhalt', () => {
		assert.ok(looksLikeEdifact('UNA:+.? \'UNB+UNOC:3'));
		assert.ok(looksLikeEdifact(UNB));
		assert.ok(!looksLikeEdifact('UNBEKANNT'));
		assert.ok(!looksLikeEdifact('Hello World!'));
	});

	test('übersteht beliebig abgeschnittene Eingaben', () => {
		const text = `UNA:+.? '${wrap('DTM+137:202612010815?+00:303\'', 3)}`;
		for (let length = 0; length <= text.length; length++) {
			validate(text.slice(0, length));
			buildTree(parse(text.slice(0, length)).segments);
		}
	});
});

suite('Syntaxprüfung', () => {
	test('gültige Datei ohne Befunde', () => assert.deepStrictEqual(codes(wrap('BGM+E01+X\'', 3)), []));
	test('leere Datei', () => assert.deepStrictEqual(codes(''), ['datei-leer']));
	test('fehlerhaftes UNA', () => assert.ok(codes(`UNA:+.?'${wrap('BGM+E01\'', 3)}`).includes('una-ungueltig')));
	test('falsche Segmentanzahl', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 9)), ['zaehler']));
	test('falsche Referenz im UNZ', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 3).replace('UNZ+1+R1', 'UNZ+1+R2')), ['referenz']));
	test('UNT fehlt', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 3).replace('UNT+3+1\'', '')), ['unt-fehlt']));
	test('UNZ fehlt', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 3).replace('UNZ+1+R1\'', '')), ['unz-fehlt']));
	test('letztes Segmentende fehlt', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 3).slice(0, -1)), ['segmentende-fehlt']));
	test('Segmentende am Zeilenende vergessen', () => assert.deepStrictEqual(codes(wrap('BGM+E01\nRFF+Z13:1\'', 4)), ['segmentende-fehlt']));
	test('Segment außerhalb einer Nachricht', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 3).replace('UNZ', 'FTX+a\'UNZ')), ['ausserhalb']));
	test('ungültiger Segmentbezeichner', () => assert.deepStrictEqual(codes(wrap('bgm+E01\'', 3)), ['segment-bezeichner']));
	test('unbekanntes Segment', () => assert.deepStrictEqual(codes(wrap('XYZ+1\'', 3)), ['segment-unbekannt']));
	test('überzählige Trennzeichen', () => assert.deepStrictEqual(codes(wrap('BGM+E01+\'RFF+Z13:\'', 4)), ['trennzeichen-ueberzaehlig', 'trennzeichen-ueberzaehlig']));
	test('fehlende Pflichtangabe im UNB', () => assert.deepStrictEqual(codes(wrap('BGM+E01\'', 3).replace('A:500', '')), ['pflichtangabe']));

	test('Datumsformate', () => {
		const dtm = (value: string) => codes(wrap(`DTM+137:${value}'`, 3));
		assert.deepStrictEqual(dtm('202612010815?+00:303'), []);
		assert.deepStrictEqual(dtm('20240229:102'), []);
		assert.deepStrictEqual(dtm('202612:610'), []);
		assert.deepStrictEqual(dtm('20260229:102'), ['datum']);
		assert.deepStrictEqual(dtm('202612012500?+00:303'), ['datum']);
		assert.deepStrictEqual(dtm('202612010815+00:303'), ['datum']);
	});
});

suite('Baumstruktur', () => {
	const outline = (nodes: EdiNode[]): unknown[] => nodes.map(n => {
		const name = n.kind === 'segment' ? n.segment.tag : n.kind;
		return n.children.length ? [name, outline(n.children)] : name;
	});

	test('verschachtelt Vorgänge einer UTILMD', () => {
		const { segments } = parse(wrap('BGM+E01\'NAD+MS\'CTA+IC\'COM+a:EM\'IDE+24+1\'DTM+92:1\'SEQ+Z01\'CCI+Z30\'CAV+Z\'SEQ+Z02\'NAD+Z09\'IDE+24+2\'', 14));
		assert.deepStrictEqual(outline(buildTree(segments)), [['interchange', ['UNB', ['message', [
			'UNH', 'BGM', ['NAD', [['CTA', ['COM']]]],
			['IDE', ['DTM', ['SEQ', [['CCI', ['CAV']]]], 'SEQ', 'NAD']],
			'IDE', 'UNT',
		]], 'UNZ']]]);
	});

	test('mehrere Nachrichten', () => {
		const { segments } = parse(`${UNB}UNH+1+APERAK:D:07B:UN'UNT+2+1'UNH+2+APERAK:D:07B:UN'UNT+2+2'UNZ+2+R1'`);
		assert.deepStrictEqual(outline(buildTree(segments)), [['interchange', ['UNB', ['message', ['UNH', 'UNT']], ['message', ['UNH', 'UNT']], 'UNZ']]]);
	});
});
