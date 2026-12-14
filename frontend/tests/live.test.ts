import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectorHtml, parseDetectorMessage, LEAF_MODEL_URL } from '../src/services/live/detectorPage';

test('live detector messages are parsed, junk is ignored', () => {
  assert.deepEqual(parseDetectorMessage('{"type":"stats","healthy":2,"diseased":1,"fps":4}'), { type: 'stats', healthy: 2, diseased: 1, fps: 4 });
  assert.equal(parseDetectorMessage('not json'), null);
  assert.equal(parseDetectorMessage('42'), null);
});

test('live detector page carries the status colours and the pinned model', () => {
  const html = detectorHtml({ healthy: '#3C7A43', diseased: '#B23A2E', unsure: '#A87A12', font: 'Plus Jakarta Sans' });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('"healthy":"#3C7A43"') && html.includes('"diseased":"#B23A2E"'));
  assert.ok(html.includes(LEAF_MODEL_URL) && /@[0-9a-f]{40}\//.test(LEAF_MODEL_URL));
});
