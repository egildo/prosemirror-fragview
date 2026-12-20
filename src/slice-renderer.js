/**
 * The slice renderer, made by `sliceRenderer(words)` for a words registry and kept as `renderSlice` for the default one, and the two walks that read its position map: `pointAt` (a position to the DOM point that shows it) and `posAt` (a DOM point to the position it stands for).
 *
 * @remarks
 * The slice is `doc.slice(from, to, true)`: with its parents included it is rooted at the document, so its content opens with the ancestors of `from` as partial nodes, and the schema's own `DOMSerializer` writes them as elements cut where the fragment begins (`<ul><li>` holding only what follows the cut). That is the hollow ancestor a page engine otherwise builds by hand, and the plan's first gift.
 *
 * While the serializer writes, the renderer records for every DOM node it creates the model range that node stands for, in a `WeakMap`, so `pointAt` and `posAt` answer from the map and never walk the DOM against the document. The recording rides on the serializer's own recursion: `serializeNodeInner` and `serializeMark` are replaced on one serializer instance, the first with the six lines of the original written out so the content element is in hand. Those two methods are marked internal in `prosemirror-model` 1.25.12; a release that renames them breaks this file and nothing else.
 *
 * Positions inside the open ancestors are virtual (their opening tokens lie before `from`), so every recorded range is clamped to the slice: an open ancestor starts, for this map, at `from`, the first position the fragment shows. The exception is an ancestor that opens at `from` itself, when `from` is the first position inside one or more nodes (a cut at the first line of a list item): those nodes are wholly the fragment's, so the clamp is `openedAt(doc, from)`, the position before the outermost of them, and their opening positions are shown here.
 *
 * An empty textblock, or one ending in a hard break, gets a trailing `<br>` with no entry in the map, as `prosemirror-view` does, so it has a line's height and a place for the caret. Only a textblock: an empty inline node (an empty `span` that carries generated content) is left empty.
 *
 * The fragment a paginator's CSS expects (phase 3, docs/plan.md). The renderer marks elements with one attribute holding a space-separated list of words, adding a word to what an element already carries and never setting the whole attribute. The attribute and the six words are a WORDS REGISTRY (`Words`), a parameter of `sliceRenderer` and of the two sheets: a paginator whose CSS reads these marks passes its own attribute and spellings, and the default, `DEFAULT_WORDS`, is this package's own (`data-fragview`, the words in plain English). Below, each word by its registry key:
 * - `away` on a SHALLOW SIBLING: at every open depth of the slice whose node holds blocks (the document, and each divided ancestor), the children before the live one, `$from.index(d)` of them, are written as empty elements with their tag and attributes, so `:nth-child`, `+` and `~` read as in the source. None are written after the cut: those siblings are on later fragments. A textblock's inline children before the cut are not written: they are the previous fragment's lines. A node the page does not draw (its spec says `unshown`) is no sibling.
 * - `split` on every element the fragment divides: an ancestor opened at the start (it began on an earlier fragment) or cut at the end (it goes on in a later one).
 * - `end` on a divided piece that holds the box's end (opened at the start only); `start` on one that holds its beginning (cut at the end only). A piece divided at both edges carries neither.
 * - `fragment` on the root of a divided piece, the outermost divided element, a child of the fragment itself.
 * - `adjoin` on the first-child chain after a cut between boxes: the nodes that open where the fragment starts (from `openedAt(doc, from)` to `from`), whose top margin adjoins the cut and is truncated. The renderer knows no style, so a container settles the chain once the slice is in the document (`settleAdjoin`). A fragment starts inside a textblock, as every cut does.
 * The two stylesheets a host adopts for these words are `awaySheet(words)` and `continuationSheet(words)`; `AWAY_SHEET` and `CONTINUATION_SHEET` are the default registry's.
 *
 * ORDINALS. An `ol` the fragment opens shows its items from the live one, its earlier items `away` and so without boxes, so the first displayed `li` gets HTML's own `value` attribute, its ordinal by HTML's algorithm (§4.4.8: the list's `start`, else the count of its items when `reversed`, else 1; an earlier item's `value` resets the count; each item counts one, down when `reversed`), unless it carries a `value` of its own. A `reversed` list cut at the end holds fewer items than the source, and Chromium counts down from the items present, so its first item is numbered the same way.
 *
 * STRUCTURED MARKS. A mark type whose spec says `structured: true` carries `{ instance, parent }` among its attributes (the studio's generic schema, `buildSchema({ marks: 'structured' })`). A schema whose marks are not all structured or all ordinary is refused by name (`refuseMixedMarks`), by the view at construction and by the first render, since its ordinary marks would be lost. For such marks the inline tree is rebuilt from each run's chain of instances, as the studio's own serializer does: adjacent runs sharing an instance share one element, the parent pointers fix the nesting, and ProseMirror's rank order is never used. Each element written for an instance carries `data-txt-i="<instance>"` (`INSTANCE_STAMP`), and so does an inline atom whose attributes carry an `instance` (the studio's empty inline), so a reparse can recover identity. A schema without structured marks is serialized as ProseMirror does, and stamps nothing.
 *
 * A node type whose spec says `unshown: true` (the studio's whitespace and comment leaves between blocks) is drawn as nothing: it keeps its positions and has no DOM, as the studio's page serializer does.
 *
 * A node with a node view is written as a STAND-IN (`standIn`): the wrapper is what the map records for the node. A leaf's drawing has no entry; a block's keeps the entries it has without a wrapper, its rows and cells included, so a fragmentainer cuts the stand-in as it cuts the bare drawing.
 *
 * Shallow siblings, the dressing words, the `value` and the stamps map to no position: the map is what it was without them.
 *
 * @packageDocumentation
 */

import { DOMSerializer } from 'prosemirror-model';

/** @import { Node as PMNode, Schema, Fragment, Mark } from 'prosemirror-model' */
/** @import { RenderedSlice, Span } from './fragmentainer.js' */

/** The class of the display-only break an empty textblock receives. */
export const TRAILING_BREAK = 'fragview-trailing-break';

/** The attribute that carries a structured mark's instance on the element written for it. */
export const INSTANCE_STAMP = 'data-txt-i';

/** The attribute that marks a stand-in, the wrapper the view fills with its face: empty, or `placed` while it holds the face. */
export const FACE_STAMP = 'data-fragview-face';

/**
 * Which node types have a node view, and the size of a leaf's face once it has one: what the view tells the renderer.
 * @typedef {{ has(type: import('prosemirror-model').NodeType): boolean, sizeOf(node: PMNode): { inline: number, block: number } | null }} Faces
 */

/**
 * The attribute the renderer marks elements with, and the six words it writes there. A paginator whose CSS reads these marks passes its own; a partial registry takes the rest from `DEFAULT_WORDS`.
 * @typedef {object} Words
 * @property {string} attribute The attribute holding the space-separated list of words.
 * @property {string} fragment On the root of a divided piece.
 * @property {string} split On every element the fragment divides.
 * @property {string} start On a divided piece that holds the box's beginning.
 * @property {string} end On a divided piece that holds the box's end.
 * @property {string} away On a shallow sibling, which takes no box.
 * @property {string} adjoin On the first-child chain after a cut between boxes.
 */

/** This package's own registry: its attribute, and the words in plain English. @type {Readonly<Words>} */
export const DEFAULT_WORDS = Object.freeze({ attribute: 'data-fragview', fragment: 'fragment', split: 'split', start: 'start', end: 'end', away: 'away', adjoin: 'adjoin' });

/**
 * A full registry from a partial one.
 * @param {Partial<Words>} [words]
 * @returns {Words}
 */
const registry = (words) => ({ ...DEFAULT_WORDS, ...words });

/**
 * The selector of elements carrying `word`: `[attribute~="word"]`.
 * @param {Words} words
 * @param {string} word
 */
const carrying = (words, word) => `[${words.attribute}~="${word}"]`;

/**
 * The rule a host adopts so a shallow sibling takes no box: it stays an element, so structural selectors read as in the source.
 * @param {Partial<Words>} [partial]
 */
export function awaySheet(partial) {
  const words = registry(partial);
  return `${carrying(words, words.away)} { display: none !important; }`;
}

/**
 * The rules a host adopts for a divided box: a resumed piece gives up the margin, border and padding at its top edge, its indent and its list marker, which stand on the piece that began it; a cut-off piece gives up its bottom margin, border and padding; the first-child chain after a cut between boxes gives up its top margin. A paginator's own continuation rules go further (counters, `::before` and `::after`, `box-decoration-break: clone`); these are the ones this renderer's output needs, since it continues HTML's list numbering through `value` and no other counter.
 * @param {Partial<Words>} [partial]
 */
export function continuationSheet(partial) {
  const words = registry(partial);
  const w = (/** @type {string} */ word) => carrying(words, word);
  return [
    `${w(words.split)}:not(${w(words.start)}) { margin-top: 0 !important; border-top-width: 0 !important; padding-top: 0 !important; text-indent: 0 !important; }`,
    `li${w(words.split)}:not(${w(words.start)})::marker { content: none; }`,
    `${w(words.split)}:not(${w(words.end)}) { margin-bottom: 0 !important; border-bottom-width: 0 !important; padding-bottom: 0 !important; }`,
    `${w(words.adjoin)} { margin-top: 0 !important; }`,
  ].join('\n');
}

/** `awaySheet` for the default registry. */
export const AWAY_SHEET = awaySheet();

/** `continuationSheet` for the default registry. */
export const CONTINUATION_SHEET = continuationSheet();

/**
 * Add a word to an element's list, keeping what it carries.
 * @param {Element} el
 * @param {string} word
 * @param {string} [attribute] The registry's attribute; the default registry's when omitted.
 */
export function addWord(el, word, attribute = DEFAULT_WORDS.attribute) {
  const words = (el.getAttribute(attribute) ?? '').split(/\s+/).filter(Boolean);
  if (!words.includes(word)) el.setAttribute(attribute, [...words, word].join(' '));
}

/**
 * Settle the `adjoin` marks of a slice that is in the document, where its style can be read. The renderer marks every node that opens at the cut, and knows no style: a margin adjoins the cut only through boxes with no top border and no top padding (CSS 2.1 §8.3.1), so a first paragraph inside a padded box keeps its own. From each outermost mark the chain is written again over the elements themselves, the first child of each, what a `toDOM` draws around its content included, and ends at the first box with a top border or a top padding, which is marked.
 *
 * A container calls it when it shows a slice, before it measures; `OverflowBox` does. An element outside a document has no computed style, and its chain runs to the end, as the renderer's does. A block formatting context (`overflow: hidden`, `display: flow-root`) ends no chain: its children's margins do not collapse through it either, and are truncated all the same.
 * @param {Element} root The element the slice was put in.
 * @param {Partial<Words>} [partial]
 */
export function settleAdjoin(root, partial) {
  const words = registry(partial);
  const { attribute, adjoin } = words;
  const mark = carrying(words, adjoin);
  const tops = [...root.querySelectorAll(mark)].filter((el) => !el.parentElement?.closest(mark));
  for (const top of tops) {
    for (const el of top.querySelectorAll(mark)) {
      const left = /** @type {string} */ (el.getAttribute(attribute)).split(/\s+/).filter((word) => word && word !== adjoin);
      if (left.length) el.setAttribute(attribute, left.join(' '));
      else el.removeAttribute(attribute);
    }
    for (let el = /** @type {Element | null} */ (top); el; el = el.firstElementChild) {
      addWord(el, adjoin, attribute);
      const style = /** @type {Window} */ (el.ownerDocument.defaultView).getComputedStyle(el);
      if (parseFloat(style.borderTopWidth) > 0 || parseFloat(style.paddingTop) > 0) break;
    }
  }
}

/** @type {WeakMap<Schema, DOMSerializer>} */
const serializers = new WeakMap();

/**
 * Refuse a schema that mixes structured and ordinary marks: the inline tree of such a schema is rebuilt from the structured instances alone, so its ordinary marks would never be drawn.
 * @param {Schema} schema
 * @throws {RangeError} Naming both kinds of mark.
 */
export function refuseMixedMarks(schema) {
  const all = Object.values(schema.marks), structured = all.filter((m) => m.spec.structured);
  if (!structured.length || structured.length === all.length) return;
  const names = (/** @type {typeof all} */ marks) => marks.map((m) => m.name).join(', ');
  throw new RangeError(`prosemirror-fragview: the schema mixes structured marks (${names(structured)}) with ordinary ones (${names(all.filter((m) => !m.spec.structured))}); the slice renderer draws only the structured ones, so make every mark structured or none`);
}

/**
 * The slice renderer that writes the words of `words`, a registry or part of one: the view builds one from its `words` prop and hands it to every fill.
 * @param {Partial<Words>} [words]
 * @param {Faces} [faces] Which leaf types have a node view; such a leaf is written as a stand-in.
 * @param {DOMSerializer} [domSerializer] The serializer whose `nodes` and `marks` the renderer writes with, as `clipboardSerializer` is for `EditorView`'s copy; the schema's own when omitted.
 */
export function sliceRenderer(words, faces, domSerializer) {
  const full = registry(words);
  /**
   * Render the slice of `doc` from `from` to `to` (to the end when `to` is null) with the schema's `DOMSerializer`, and record the position map.
   * @param {PMNode} doc
   * @param {number} from
   * @param {number | null} to
   * @param {Document} [document] The document to create nodes in; the global one when omitted.
   * @returns {RenderedSlice}
   */
  return (doc, from, to, document = globalThis.document) => render(full, doc, from, to, document, faces, domSerializer);
}

/** The depth in the document of the node every element the renderer wrote for a node stands for, for the view to find a node's pieces in the shown DOM (a node selection, a node decoration). A WeakMap, so a measuring copy let go is gone from it. @type {WeakMap<globalThis.Node, number>} */
export const DEPTHS = new WeakMap();

/** The slice renderer of the default registry. */
export const renderSlice = sliceRenderer();

/**
 * @param {Words} words
 * @param {PMNode} doc
 * @param {number} from
 * @param {number | null} to
 * @param {Document} document
 * @param {Faces} [faces]
 * @param {DOMSerializer} [given]
 * @returns {RenderedSlice}
 */
function render(words, doc, from, to, document, faces, given) {
  const end = to ?? doc.content.size;
  const schema = doc.type.schema;
  let base = given ?? serializers.get(schema);
  if (!base) {
    refuseMixedMarks(schema);
    serializers.set(schema, (base = DOMSerializer.fromSchema(schema)));
  }
  /** @type {WeakMap<globalThis.Node, Span>} */
  const positions = new WeakMap();
  const fragment = document.createDocumentFragment();
  if (from >= end) return { fragment, positions, from, to: end };

  const slice = doc.slice(from, end, true);
  const $from = doc.resolve(from);
  const opened = openedAt(doc, from);
  const clamp = (/** @type {number} */ p) => Math.min(end, Math.max(opened, p));
  const structured = Object.values(schema.marks).some((m) => m.spec.structured);
  /** @type {HTMLElement[]} */
  const marks = [];
  let cursor = from - slice.openStart;
  /** The depth of the last divided ancestor met on the way down the slice's open start. */
  let depth = 0;
  /** The depth of the node being written. */
  let level = 0;
  const add = (/** @type {globalThis.Node} */ el, /** @type {string} */ word) => addWord(/** @type {Element} */ (el), word, words.attribute);

  // One instance per render, so the cursor and the map are this render's alone.
  const serializer = new DOMSerializer(base.nodes, base.marks);
  const options = { document };
  /** @type {any} */ (serializer).serializeMark = (/** @type {any} */ mark, /** @type {boolean} */ inline) => {
    const toDOM = base.marks[mark.type.name];
    const spec = toDOM && DOMSerializer.renderSpec(document, toDOM(mark, inline), null, mark.attrs);
    if (spec) {
      positions.set(spec.dom, { start: clamp(cursor), end: clamp(cursor), mark: true });
      marks.push(/** @type {HTMLElement} */ (spec.dom));
    }
    return spec;
  };
  /** @type {any} */ (serializer).serializeNodeInner = (/** @type {PMNode} */ node, /** @type {any} */ opts = options) => {
    const start = cursor;
    if (node.isText) {
      const text = document.createTextNode(/** @type {string} */ (node.text));
      cursor = start + node.nodeSize;
      positions.set(text, { start: clamp(start), end: clamp(cursor) });
      return text;
    }
    if (node.type.spec.unshown) {
      cursor = start + node.nodeSize;
      return document.createDocumentFragment();
    }
    const { dom, contentDOM } = DOMSerializer.renderSpec(document, base.nodes[node.type.name](node), null, node.attrs);
    const own = ++level;
    /** @type {Span} */
    const span = { start: clamp(start), end: clamp(start + node.nodeSize) };
    // Virtual positions: an ancestor opened at the start begins before what is shown, one cut at the end runs past it (its slice node closes after `end`).
    const resumed = start < opened, cutOff = start + node.nodeSize > end;
    if (resumed || cutOff) add(dom, words.split);
    if (resumed && !cutOff) add(dom, words.end);
    if (cutOff && !resumed) add(dom, words.start);
    if (!resumed && !node.isInline && start >= opened && start < from) add(dom, words.adjoin);
    if (node.isInline && node.isLeaf && structured && typeof node.attrs.instance === 'string') /** @type {Element} */ (dom).setAttribute(INSTANCE_STAMP, node.attrs.instance);
    // A node drawn with no content hole is one unit for the caret, as `prosemirror-view` draws it (`NodeViewDesc.create`): the browser puts no caret in the text an atom shows.
    if (!contentDOM && dom.nodeType === 1 && dom.nodeName !== 'BR' && !(/** @type {Element} */ (dom).hasAttribute('contenteditable'))) /** @type {Element} */ (dom).setAttribute('contenteditable', 'false');
    if (contentDOM) {
      if (node.isLeaf) throw new RangeError('Content hole not allowed in a leaf node spec');
      // A divided ancestor is the open node at the next depth of `$from`: its children before the live one go first, put away.
      const container = resumed && !node.inlineContent && depth < $from.depth ? $from.node(++depth) : null;
      if (container) writeSiblings(container, $from.index(depth), /** @type {HTMLElement} */ (contentDOM));
      cursor = start + 1;
      serializer.serializeFragment(node.content, opts, /** @type {HTMLElement} */ (contentDOM));
      // A reversed list without `start` counts down from its number of items, and a list cut at the end shows only some: it is numbered from the whole list too.
      const list = container ?? (cutOff && contentDOM.nodeName === 'OL' && /** @type {Element} */ (contentDOM).hasAttribute('reversed') ? doc.nodeAt(start) : null);
      if (list && contentDOM.nodeName === 'OL') numberFirst(list, /** @type {HTMLElement} */ (contentDOM));
      const content = { contentStart: clamp(start + 1), contentEnd: clamp(start + node.nodeSize - 1) };
      if (contentDOM === dom) Object.assign(span, content);
      else positions.set(contentDOM, { start: content.contentStart, end: content.contentEnd, ...content });
      if (node.isTextblock && (!contentDOM.lastChild || contentDOM.lastChild.nodeName === 'BR')) {
        const br = document.createElement('br');
        br.className = TRAILING_BREAK;
        contentDOM.appendChild(br);
      }
    }
    cursor = start + node.nodeSize;
    level = own - 1;
    if (faces?.has(node.type) && dom.nodeType === 1) {
      const wrapper = standIn(document, /** @type {HTMLElement} */ (dom), node, faces);
      // A block's drawing keeps its own entry, its content's included; the wrapper's is the node's alone.
      if (node.isLeaf) positions.set(wrapper, span);
      else { positions.set(dom, span); positions.set(wrapper, { start: span.start, end: span.end }); }
      DEPTHS.set(wrapper, own);
      return wrapper;
    }
    positions.set(dom, span);
    DEPTHS.set(dom, own);
    return dom;
  };
  if (structured) {
    // The inline tree from the instances' chains: the studio's `Serializer.serializeFragment` (src/schema-generic.js), with the elements made through `serializeMark` so they are recorded, and stamped.
    /** @type {any} */ (serializer).serializeFragment = (/** @type {Fragment} */ content, /** @type {any} */ opts = options, /** @type {any} */ target) => {
      if (!content.firstChild?.isInline) return DOMSerializer.prototype.serializeFragment.call(serializer, content, opts, target);
      target ??= document.createDocumentFragment();
      /** @type {Set<string>} */
      const outer = opts.outer ?? new Set();
      /** @type {{ instance: string, dom: globalThis.Node }[]} */
      const stack = [];
      content.forEach((node) => {
        const own = node.marks.filter((m) => m.type.spec.structured);
        const chain = chainOf(own.filter((m) => !outer.has(m.attrs.instance)));
        let keep = 0;
        while (keep < stack.length && keep < chain.length && stack[keep].instance === chain[keep].attrs.instance) keep++;
        stack.length = keep;
        for (const m of chain.slice(keep)) {
          const spec = /** @type {any} */ (serializer).serializeMark(m, true);
          if (!spec) continue;
          /** @type {Element} */ (spec.dom).setAttribute(INSTANCE_STAMP, m.attrs.instance);
          (stack.at(-1)?.dom ?? target).appendChild(spec.dom);
          stack.push({ instance: m.attrs.instance, dom: spec.contentDOM ?? spec.dom });
        }
        // ProseMirror marks an inline node and the text inside it alike: the node's own content leaves out the instances it stands inside.
        const inner = node.isText ? opts : { ...opts, outer: new Set([...outer, ...own.map((m) => m.attrs.instance)]) };
        (stack.at(-1)?.dom ?? target).appendChild(/** @type {any} */ (serializer).serializeNodeInner(node, inner));
      });
      return target;
    };
  }

  /**
   * Write the first `count` children of `container` into `into` as shallow siblings: each node's outer element, with its attributes and no children, put away.
   * @param {PMNode} container
   * @param {number} count
   * @param {Node | DocumentFragment} into
   */
  function writeSiblings(container, count, into) {
    for (let i = 0; i < count; i++) {
      const el = shallow(container.child(i));
      if (el) into.appendChild(el);
    }
  }
  /** @param {PMNode} node */
  function shallow(node) {
    if (node.isText || node.type.spec.unshown) return null;
    const { dom } = DOMSerializer.renderSpec(document, base.nodes[node.type.name](node), null, node.attrs);
    const el = /** @type {Element} */ (dom.cloneNode(false));
    add(el, words.away);
    return el;
  }
  /**
   * Give the first displayed `li` of an opened `ol` its ordinal as `value`, by HTML's algorithm over the items before it, which are put away.
   * @param {PMNode} list
   * @param {HTMLElement} ol
   */
  function numberFirst(list, ol) {
    const first = [...ol.children].find((c) => !c.matches(carrying(words, words.away)));
    if (!first || first.nodeName !== 'LI' || integer(first.getAttribute('value')) != null) return;
    const step = ol.hasAttribute('reversed') ? -1 : 1;
    let n = integer(ol.getAttribute('start'));
    if (n == null) {
      n = 1;
      if (step < 0) { n = 0; list.forEach((child) => { if (shallow(child)?.nodeName === 'LI') n++; }); }
    }
    for (const el of ol.children) {
      if (el === first) break;
      if (el.nodeName !== 'LI') continue;
      n = integer(el.getAttribute('value')) ?? n;
      n += step;
    }
    first.setAttribute('value', String(n));
  }

  writeSiblings(doc, $from.index(0), fragment);
  serializer.serializeFragment(slice.content, options, fragment);
  for (const el of fragment.children) {
    // A stand-in's drawing is the piece, as it is without the wrapper.
    const piece = el.hasAttribute(FACE_STAMP) ? el.firstElementChild : el;
    if (piece?.matches(carrying(words, words.split))) add(piece, words.fragment);
  }

  // A mark's element was recorded before its content existed; its end is its last content's end. Inner marks were created after outer ones, so the reverse order settles the inner first.
  for (let i = marks.length - 1; i >= 0; i--) {
    const last = lastSpan(marks[i], positions);
    const span = /** @type {Span} */ (positions.get(marks[i]));
    if (last) span.end = last.end;
  }
  return { fragment, positions, from: opened, to: end };
}

/**
 * The stand-in of a node with a node view: a wrapper around what `toDOM` draws, its content included for a block, which the position map records for the node and the view later fills with the face where the node stands whole.
 *
 * @remarks
 * The wrapper is the plainest box of its level, `display: block` around a block and `display: inline` around an inline node, because anything else moves what it wraps. Measured 2026-11-07 under a real paged-media engine's page: these two cut a document where no wrapper cuts it, a `width: 50%` image included; an `inline-block` collapses a percentage to nothing, and the engine's block walk skips a `display: contents` box and all it holds, so its page lost the leaf's height. The one exception is a block leaf drawn as an inline-level element: alone in its block, it is a line of its own there, which it is not when bare, so a block leaf's `toDOM` should draw a block-level box.
 *
 * Once a leaf has a face, the drawing is pinned to the face's border box, so the cut is made against what the page will show; an inline drawing is made `inline-block` for it, since an inline box takes no size. A block's drawing is pinned to nothing: measured 2026-11-08, a table's height is a minimum, and a pinned table that is divided gives every piece the pinned height, so the row before the cut is stretched past the foot and shows on no page.
 * @param {Document} document
 * @param {HTMLElement} dom
 * @param {PMNode} node
 * @param {Faces} faces
 */
function standIn(document, dom, node, faces) {
  const wrapper = document.createElement(node.isInline ? 'span' : 'div');
  wrapper.setAttribute(FACE_STAMP, '');
  wrapper.setAttribute('contenteditable', 'false');
  wrapper.style.display = node.isInline ? 'inline' : 'block';
  const box = node.isLeaf ? faces.sizeOf(node) : null;
  if (box) {
    Object.assign(dom.style, { boxSizing: 'border-box', inlineSize: box.inline + 'px', blockSize: box.block + 'px' });
    if (node.isInline) dom.style.display = 'inline-block';
  }
  wrapper.appendChild(dom);
  return wrapper;
}

/**
 * HTML's rules for parsing an integer (§2.3.4.1), as `parseInt` reads them: null when there is none.
 * @param {string | null} text
 */
function integer(text) {
  if (text == null) return null;
  const n = parseInt(text.trim(), 10);
  return Number.isNaN(n) ? null : n;
}

/**
 * A run's structured marks, outermost first: from a root (its parent is not on the run) down the parent pointers. A mark a command made (parent `'*'`) stands innermost, inside whatever the run already wears; so does any mark whose pointers lead nowhere on this run. The studio's `chainOf` (src/schema-generic.js), as it is there.
 * @param {readonly Mark[]} marks
 * @returns {Mark[]}
 */
function chainOf(marks) {
  if (marks.length < 2) return [...marks];
  const ids = new Set(marks.map((m) => m.attrs.instance));
  const left = [...marks];
  const out = [];
  let cur = null;
  for (;;) {
    let i = left.findIndex((m) => m.attrs.parent !== '*' && (cur == null ? !ids.has(m.attrs.parent) : m.attrs.parent === cur));
    if (i < 0) i = left.findIndex((m) => m.attrs.parent !== '*' && !ids.has(m.attrs.parent));
    if (i < 0) break;
    cur = left[i].attrs.instance;
    out.push(...left.splice(i, 1));
  }
  return out.concat(left);
}

/**
 * The position before the outermost node that opens at `pos`: `pos` itself unless `pos` is the first position inside one or more nodes. A cut there opens those nodes, so the fragment that ends at the cut shows up to this position and the next fragment shows them from it.
 * @param {PMNode} doc
 * @param {number} pos
 */
export function openedAt(doc, pos) {
  const $pos = doc.resolve(pos);
  let end = pos;
  for (let d = $pos.depth; d > 0 && $pos.start(d) === end; d--) end = $pos.before(d);
  return end;
}

/**
 * The span of the last DOM descendant of `node` that has one, searching from the end.
 * @param {globalThis.Node} node
 * @param {WeakMap<globalThis.Node, Span>} positions
 * @returns {Span | null}
 */
function lastSpan(node, positions) {
  for (let child = node.lastChild; child; child = child.previousSibling) {
    const span = positions.get(child) ?? lastSpan(child, positions);
    if (span) return span;
  }
  return null;
}

/**
 * The span of the first DOM descendant of `node` that has one.
 * @param {globalThis.Node} node
 * @param {WeakMap<globalThis.Node, Span>} positions
 * @returns {Span | null}
 */
function firstSpan(node, positions) {
  for (let child = node.firstChild; child; child = child.nextSibling) {
    const span = positions.get(child) ?? firstSpan(child, positions);
    if (span) return span;
  }
  return null;
}

/**
 * The DOM point under `root` that shows `pos`, read from the position map, or null when `pos` lies outside every span under `root`.
 *
 * @remarks
 * Between two pieces of inline content the point goes into the earlier one (the end of a bold run rather than the start of the plain text after it), as `prosemirror-view` does for a cursor with no side given. A position between two blocks is a point in their parent, before the later block.
 * @param {globalThis.Node} root
 * @param {WeakMap<globalThis.Node, Span>} positions
 * @param {number} pos
 * @returns {{ node: globalThis.Node, offset: number } | null}
 */
export function pointAt(root, positions, pos) {
  const first = firstSpan(root, positions), last = lastSpan(root, positions);
  if (!first || !last || pos < first.start || pos > last.end) return null;
  return pointIn(root, positions, pos);
}

/**
 * @param {globalThis.Node} parent
 * @param {WeakMap<globalThis.Node, Span>} positions
 * @param {number} pos
 * @returns {{ node: globalThis.Node, offset: number }}
 */
function pointIn(parent, positions, pos) {
  let offset = 0;
  const children = parent.childNodes;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const span = positions.get(child);
    if (!span) continue; // display only: the trailing break
    if (pos < span.start) return { node: parent, offset: i };
    if (pos > span.end) { offset = i + 1; continue; }
    if (child.nodeType === 3) return { node: child, offset: pos - span.start };
    if (span.contentStart != null) {
      if (pos >= span.contentStart && pos <= /** @type {number} */ (span.contentEnd)) return pointIn(child, positions, pos);
    } else if (span.mark) {
      return pointIn(child, positions, pos);
    } else if (child.firstChild && pos > span.start && pos < span.end) {
      return pointIn(child, positions, pos); // a node whose content sits in an inner element, as `<pre><code>`
    }
    if (pos === span.start) return { node: parent, offset: i };
    offset = i + 1;
  }
  return { node: parent, offset };
}

/**
 * The position the DOM point (`node`, `offset`) stands for, read from the position map, or null when nothing under or around the point is mapped.
 * @param {globalThis.Node} root The element the slice was rendered into; the walk up stops there.
 * @param {WeakMap<globalThis.Node, Span>} positions
 * @param {globalThis.Node} node
 * @param {number} offset
 * @returns {number | null}
 */
export function posAt(root, positions, node, offset) {
  const own = positions.get(node);
  if (node.nodeType === 3) {
    return own ? Math.min(own.start + offset, own.end) : posAround(root, positions, node);
  }
  const children = node.childNodes;
  for (let i = offset; i < children.length; i++) {
    const span = positions.get(children[i]) ?? firstSpan(children[i], positions);
    if (span) return span.start;
  }
  if (own?.contentEnd != null) return own.contentEnd;
  for (let i = Math.min(offset, children.length) - 1; i >= 0; i--) {
    const span = positions.get(children[i]) ?? lastSpan(children[i], positions);
    if (span) return span.end;
  }
  if (own) return own.contentStart ?? own.start;
  return posAround(root, positions, node);
}

/**
 * The position just before an unmapped node, read from its parent.
 * @param {globalThis.Node} root
 * @param {WeakMap<globalThis.Node, Span>} positions
 * @param {globalThis.Node} node
 * @returns {number | null}
 */
function posAround(root, positions, node) {
  const parent = node.parentNode;
  if (!parent || node === root) return null;
  return posAt(root, positions, parent, Array.prototype.indexOf.call(parent.childNodes, node));
}
