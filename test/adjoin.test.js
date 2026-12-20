/**
 * The margin at a cut is truncated through the boxes it collapses through, and no further (`settleAdjoin`): where the first paragraph of a box that opens a fragment stands, below the fragment's top.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { open } from '../scripts/browser.mjs';

let session, tops;
before(async () => {
  session = await open('test/blank.html');
  tops = await session.page.evaluate(async () => (await import('/test/adjoin.fixtures.js')).run());
});
after(() => session?.close());

test('a margin that collapses through its box into the cut is truncated', () => {
  assert.equal(tops.plain, 0);
});

test('a margin below a top padding or a top border is kept', () => {
  assert.equal(tops.padding, 12 + 14);
  assert.equal(tops.border, 1 + 14);
});

test('what a toDOM draws around its content is walked as the boxes are', () => {
  assert.equal(tops.paddedWrapper, 12 + 14);
  assert.equal(tops.marginedWrapper, 0);
  // The title's margin adjoins the cut; the paragraph after it keeps its own, 14px over the title's 10px.
  assert.equal(tops.title, 20 + 14);
});
