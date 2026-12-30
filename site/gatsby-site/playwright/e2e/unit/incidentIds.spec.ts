import { expect } from '@playwright/test';
import { parseIncidentIds } from '../../../src/utils/incidentIds';
import { test } from '../../utils';

test.describe('parseIncidentIds', () => {
  test('Reads lists, ranges and # numbers, each once', () => {
    expect(parseIncidentIds('12, 45\n101-103 #7 45')).toEqual({ ids: [12, 45, 101, 102, 103, 7], invalid: [] });
  });

  test('Reports what isn’t a number or a sensible range', () => {
    expect(parseIncidentIds('3 abc 9-2 1-5000')).toEqual({ ids: [3], invalid: ['abc', '9-2', '1-5000'] });

    expect(parseIncidentIds('')).toEqual({ ids: [], invalid: [] });
  });
});
