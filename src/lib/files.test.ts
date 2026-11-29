import { describe, expect, test } from 'vitest';
import { engineRows, parseCsv, serializeCsv } from './files';

describe('serializeCsv', () => {
  test('escapes formula markers in exported text and dynamic headers', () => {
    const textValues = [
      '=1+1', '+7', '-001', '@표시',
      '\t검토', '\r確認', '\n確認',
      '＝合計', '＋合計', '－合計', '＠集計',
      '  =1+1', '\uFEFF=1+1', '\u200B=1+1', '=1+1\n메모',
    ];
    const sourceRows = Object.freeze(textValues.map((value) => Object.freeze({
      '=활동': value,
      '＠担当': '現場',
    })));
    const exported = serializeCsv(sourceRows);
    const parsed = parseCsv(exported);

    expect(exported.split('\r\n')[0]).toBe(`\uFEFF"'=활동","'＠担当"`);
    expect(parsed.headers).toEqual(["'=활동", "'＠担当"]);
    expect(parsed.malformed).toEqual([]);
    expect(parsed.rows).toEqual(textValues.map((value) => ({
      "'=활동": `'${value}`,
      "'＠担当": '現場',
    })));
    expect(sourceRows.map((row) => row['=활동'])).toEqual(textValues);
  });

  test('preserves column order, numeric KPIs and Korean and Japanese text', () => {
    const exported = serializeCsv([
      { activity: '입장', resource: '会場', case_id: '-12.5', roi_pct: -12.5, n: 0 },
      { n: 2, roi_pct: 18.75, case_id: '001', resource: '案内', activity: '준비' },
    ]);

    expect(exported).toBe([
      '\uFEFFactivity,resource,case_id,roi_pct,n',
      `입장,会場,"'-12.5",-12.5,0`,
      '준비,案内,001,18.75,2',
    ].join('\r\n'));
  });

  test('keeps quotes, line breaks and alternate separators inside their original fields', () => {
    const row = {
      '説明;열': '메모,"=1+1"\r\n다음;項目',
      user_input: '한글;日本語',
      resource: '담당\t現場',
      activity: '입장|退場',
      case_ids: ['-001', '002'],
    };
    const exported = serializeCsv([row]);

    expect(exported).toBe([
      '\uFEFF"説明;열",user_input,resource,activity,case_ids',
      '"메모,""=1+1""\r\n다음;項目","한글;日本語","담당\t現場","입장|退場","[""-001"",""002""]"',
    ].join('\r\n'));
    const parsed = parseCsv(exported);
    expect(parsed.malformed).toEqual([]);
    expect(parsed.rows).toEqual([{ ...row, case_ids: JSON.stringify(row.case_ids) }]);
  });
});

describe('parseCsv / engineRows (UI parsing boundary)', () => {
  test('keeps quoted commas, leading-zero case IDs and empty strings as strings', () => {
    const parsed = parseCsv('case_id,activity,timestamp,resource\n001,"Check, left",2026-11-27T00:00:00Z,\n0002,A,2026-11-27T00:01:00Z,R1\n');
    expect(parsed.malformed).toEqual([]);
    const { rows, rowMap } = engineRows(parsed);
    expect(rows).toEqual([
      { case_id: '001', activity: 'Check, left', timestamp: '2026-11-27T00:00:00Z', resource: '' },
      { case_id: '0002', activity: 'A', timestamp: '2026-11-27T00:01:00Z', resource: 'R1' },
    ]);
    expect(rowMap).toEqual([0, 1]);
  });

  test('flags TooManyFields / TooFewFields rows with their original row index', () => {
    const parsed = parseCsv('case_id,activity,timestamp\n1,A,t1\n2,B,t2,EXTRA\n3,C\n4,D,t4\n');
    expect(parsed.malformed.map((m) => [m.sourceRow, m.code])).toEqual([
      [1, 'TooManyFields'],
      [2, 'TooFewFields'],
    ]);
    // The raw parse result still contains the PapaParse artefacts; they must never reach the engine.
    expect('__parsed_extra' in parsed.rows[1]!).toBe(true);
  });

  test('engine rows are string-only, complete, and map back to original rows', () => {
    const parsed = parseCsv('case_id,activity,timestamp\n1,A,t1\n2,B,t2,EXTRA\n3,C\n4,D,t4\n');
    const { rows, rowMap } = engineRows(parsed);
    expect(rows).toEqual([
      { case_id: '1', activity: 'A', timestamp: 't1' },
      { case_id: '4', activity: 'D', timestamp: 't4' },
    ]);
    expect(rowMap).toEqual([0, 3]);
    for (const row of rows) {
      expect(Object.keys(row)).toEqual(['case_id', 'activity', 'timestamp']);
      expect(Object.values(row).every((v) => typeof v === 'string')).toBe(true);
    }
  });

  test('empty file and header-only file', () => {
    expect(parseCsv('').headers).toEqual([]);
    const headerOnly = parseCsv('case_id,activity,timestamp\n');
    expect(headerOnly.headers).toEqual(['case_id', 'activity', 'timestamp']);
    expect(engineRows(headerOnly).rows).toEqual([]);
  });
});
