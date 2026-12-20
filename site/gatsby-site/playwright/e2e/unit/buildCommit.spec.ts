import { expect } from '@playwright/test';
import os from 'os';
import { execFileSync } from 'child_process';
import { buildCommit } from '../../../plugins/build-version/commit';
import { test } from '../../utils';

test.describe('Build commit', () => {
  test('Should use GATSBY_COMMIT_SHA when it is set', async () => {
    expect(buildCommit({ env: { GATSBY_COMMIT_SHA: 'abc1234' } })).toBe('abc1234');
  });

  test("Should fall back to the checkout's HEAD", async () => {
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

    expect(buildCommit({ env: {} })).toBe(head);
  });

  test('Should be null outside a git checkout', async () => {
    expect(buildCommit({ env: {}, cwd: os.tmpdir() })).toBeNull();
  });
});
