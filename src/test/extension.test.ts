import * as assert from 'assert';
import { formatEdi } from '../ediFormatter';

suite('EDI Extension Test Suite', () => {
    test('formatEdi - already formatted document remains unchanged', () => {
        const input = 'ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *220101*1200*^*00501*000000001*0*P*:~\nGS*PO*SENDER*RECEIVER*20220101*1200*1*X*005010~\nST*850*0001~\nSE*1*0001~\nGE*1*1~\nIEA*1*000000001~\n';
        const result = formatEdi(input);
        assert.strictEqual(result, input);
    });

    test('formatEdi - places each segment on its own line', () => {
        const input = 'ISA*00*          *00*          *ZZ*SENDER         *ZZ*RECEIVER       *220101*1200*^*00501*000000001*0*P*:~GS*PO*SENDER*RECEIVER*20220101*1200*1*X*005010~ST*850*0001~SE*1*0001~GE*1*1~IEA*1*000000001~';
        const result = formatEdi(input);
        const lines = result.split('\n').filter(l => l.length > 0);
        assert.strictEqual(lines.length, 6);
        assert.ok(lines[0].startsWith('ISA'));
        assert.ok(lines[1].startsWith('GS'));
        assert.ok(lines[2].startsWith('ST'));
        assert.ok(lines[3].startsWith('SE'));
        assert.ok(lines[4].startsWith('GE'));
        assert.ok(lines[5].startsWith('IEA'));
    });

    test('formatEdi - trims leading/trailing whitespace from each segment', () => {
        const input = '  ISA*00*~\n  GS*PO*~\n';
        const result = formatEdi(input);
        const lines = result.split('\n').filter(l => l.length > 0);
        assert.ok(lines[0].startsWith('ISA'));
        assert.ok(lines[1].startsWith('GS'));
    });

    test('formatEdi - handles empty input', () => {
        const result = formatEdi('');
        assert.strictEqual(result, '');
    });

    test('formatEdi - handles Windows-style line endings', () => {
        const input = 'ISA*00*~\r\nGS*PO*~\r\n';
        const result = formatEdi(input);
        const lines = result.split('\n').filter(l => l.length > 0);
        assert.ok(lines[0].startsWith('ISA'));
        assert.ok(lines[1].startsWith('GS'));
    });
});
