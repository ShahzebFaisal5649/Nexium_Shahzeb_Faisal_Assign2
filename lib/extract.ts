import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5';

export interface Article {
  title: string;
  author: string | null;
  published: string | null;
  text: string;
}

const SKIP = new Set([
  'script', 'style', 'noscript', 'template', 'nav', 'footer', 'aside', 'form', 'header', 'svg',
  'iframe', 'button', 'select', 'figure', 'dialog', 'menu',
]);
const NOISE = /(^|[\s_-])(ad|ads|advert|sidebar|comments?|share|social|related|newsletter|cookie|promo|breadcrumbs?)([\s_-]|$)/i;
const BLOCK = new Set(['p', 'li', 'blockquote', 'h2', 'h3', 'h4', 'pre']);

/**
 * Layout classes such as "has-sidebar" or "no-comments" describe a wrapper, not a sidebar,
 * and a box that holds the article is never noise whatever it is called.
 */
function isNoise(el: Tree.Element) {
  const names = `${attr(el, 'class')} ${attr(el, 'id')}`.split(/\s+/);
  if (!names.some((n) => !/^(has|with|no|without)[_-]/i.test(n) && NOISE.test(n))) return false;
  let holdsArticle = false;
  walk(el, (child) => {
    if (isElement(child) && (child.tagName === 'article' || child.tagName === 'main' || child.tagName === 'h1')) holdsArticle = true;
  });
  return !holdsArticle;
}

const isElement = (node: Tree.Node): node is Tree.Element => 'tagName' in node;
const attr = (el: Tree.Element, name: string) => el.attrs.find((a) => a.name === name)?.value ?? '';
// Also drops footnote markers such as [12].
const clean = (text: string) => text.replace(/\[\d{1,3}\]/g, '').replace(/\s+/g, ' ').trim();

/** Depth-first walk without recursion, so deeply nested pages cannot overflow the stack. */
function walk(root: Tree.Node, visit: (node: Tree.Node) => boolean | void) {
  const stack: Tree.Node[] = [root];
  while (stack.length) {
    const node = stack.pop()!;
    if (visit(node) === false) continue;
    if ('childNodes' in node) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    }
  }
}

function textOf(node: Tree.Node): string {
  let out = '';
  walk(node, (child) => {
    if (isElement(child) && SKIP.has(child.tagName)) return false;
    if (child.nodeName === '#text') out += (child as Tree.TextNode).value;
    if (child.nodeName === 'br') out += ' ';
  });
  return clean(out);
}

function linkedShare(node: Tree.Node, text: string) {
  let linked = 0;
  walk(node, (child) => {
    if (isElement(child) && child.tagName === 'a') {
      linked += textOf(child).length;
      return false;
    }
  });
  return linked / text.length;
}

export function extractArticle(html: string): Article {
  const document = parse(html);
  const meta = new Map<string, string>();
  let h1 = '';
  let docTitle = '';
  let time = '';
  walk(document, (node) => {
    if (!isElement(node)) return;
    if (node.tagName === 'meta') {
      const key = attr(node, 'property') || attr(node, 'name');
      if (key) meta.set(key.toLowerCase(), attr(node, 'content'));
    }
    if (node.tagName === 'h1' && !h1) h1 = textOf(node);
    if (node.tagName === 'title' && !docTitle) docTitle = textOf(node);
    if (node.tagName === 'time' && !time) time = attr(node, 'datetime');
  });

  // Collect text blocks, remembering which <article>/<main> each one sits in.
  const blocks: { text: string; container: 'article' | 'main' | 'body' }[] = [];
  const stack: { node: Tree.Node; container: 'article' | 'main' | 'body' }[] = [{ node: document, container: 'body' }];
  while (stack.length) {
    let { node, container } = stack.pop()!;
    if (isElement(node)) {
      const name = node.tagName;
      if (SKIP.has(name)) continue;
      if (name !== 'html' && name !== 'body' && name !== 'article' && name !== 'main' && isNoise(node)) continue;
      if (name === 'article') container = 'article';
      else if (name === 'main' && container === 'body') container = 'main';
      if (BLOCK.has(name)) {
        const text = textOf(node);
        // A block that is nearly all links is a menu or a "read more" list, not prose.
        if (text && linkedShare(node, text) < 0.75) blocks.push({ text: /[.!?۔؟:]["')\]]?$/.test(text) ? text : `${text}.`, container });
        continue;
      }
    }
    if ('childNodes' in node) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push({ node: node.childNodes[i], container });
    }
  }

  const join = (list: typeof blocks) => list.map((b) => b.text).join('\n');
  const inArticle = join(blocks.filter((b) => b.container === 'article'));
  const inMain = join(blocks.filter((b) => b.container !== 'body'));
  let text = inArticle.length >= 250 ? inArticle : inMain.length >= 250 ? inMain : join(blocks);

  // Pages built from bare <div>s have no paragraph tags at all.
  if (text.length < 250) {
    const body = textOf(document);
    if (body.length > text.length) text = body;
  }

  const published = meta.get('article:published_time') || meta.get('date') || time;
  const date = published ? new Date(published) : null;
  return {
    title: clean(meta.get('og:title') || h1 || docTitle).slice(0, 200) || 'Untitled article',
    author: clean(meta.get('author') || '').slice(0, 100) || null,
    published: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    text,
  };
}
