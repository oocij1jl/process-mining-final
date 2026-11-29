import { describe, expect, test } from 'vitest';
import { displayEngineText } from './kpiCatalog';

describe('displayEngineText (display only)', () => {
  test('metric IDs become plain names and long decimals are rounded', () => {
    expect(displayEngineText('stage_recheck_rate measured 11.11111111111111 % against a maximum target of 8 %.')).toBe(
      'Stage technical recheck share measured 11.11% against a maximum target of 8%.',
    );
  });
  test('resource keys are labelled; short numbers and plain text unchanged', () => {
    expect(displayEngineText('@resource:["shared","EMP-7"] did 12.5 steps')).toBe('EMP-7 did 12.5 steps');
  });
});
