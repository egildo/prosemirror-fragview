/**
 * The margin at a cut, read in a real layout: the page side of `adjoin.test.js`. Each case is a paragraph and then a box whose first child is a paragraph with a 14px top margin, filled from inside that paragraph, so the box opens the fragment whole.
 *
 * @packageDocumentation
 */

import { Schema } from 'prosemirror-model';
import { OverflowBox } from '../src/overflow-box.js';
import { renderSlice, AWAY_SHEET, CONTINUATION_SHEET } from '../src/slice-renderer.js';

const drawings = {
  plain: ['aside', 0],
  padding: ['aside', { style: 'padding-top: 12px' }, 0],
  border: ['aside', { style: 'border-top: 1px solid' }, 0],
  paddedWrapper: ['aside', ['div', { style: 'padding-top: 12px' }, 0]],
  marginedWrapper: ['aside', ['div', { style: 'margin-top: 30px' }, 0]],
  title: ['aside', ['h4', { style: 'margin: 10px 0; line-height: 20px' }, 'T'], ['div', 0]],
};

export async function run() {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`${AWAY_SHEET}\n${CONTINUATION_SHEET}\np { margin: 14px 0; } aside { margin: 20px 0; }`);
  document.adoptedStyleSheets = [sheet];
  const tops = {};
  for (const [name, drawn] of Object.entries(drawings)) {
    const schema = new Schema({ nodes: {
      doc: { content: 'block+' },
      paragraph: { group: 'block', content: 'text*', toDOM: () => ['p', 0] },
      box: { group: 'block', content: 'block+', toDOM: () => /** @type {any} */ (drawn) },
      text: {},
    } });
    const p = (text) => schema.node('paragraph', null, [schema.text(text)]);
    const doc = schema.node('doc', null, [p('before'), schema.node('box', null, [p('inside'), p('after')])]);
    const box = new OverflowBox({ width: 300 });
    document.body.appendChild(box.dom);
    await box.fill(doc, doc.child(0).nodeSize + 2, renderSlice);
    tops[name] = box.content.querySelector('aside p').getBoundingClientRect().top - box.content.getBoundingClientRect().top;
    box.dom.remove();
  }
  return tops;
}
