import type { World } from '../sim/index.ts';
import { buildTree, type TabId, type TreeNode, type TreeRoot } from './treedata.ts';

const MARK = { taken: '已取得', open: '可選', locked: '' } as const;

function node(n: TreeNode): HTMLElement {
  const el = document.createElement('div');
  el.className = `tnode ${n.state}`;
  const head = document.createElement('div');
  head.className = 'thead';
  const tag = document.createElement('em');
  tag.textContent = n.tag;
  const title = document.createElement('b');
  title.textContent = n.title;
  const mark = document.createElement('span');
  mark.textContent = MARK[n.state];
  head.append(tag, title, mark);
  const body = document.createElement('p');
  body.className = 'rule';
  body.textContent = n.body;
  el.append(head, body);
  if (n.note) {
    const note = document.createElement('small');
    note.textContent = n.note;
    el.append(note);
  }
  return el;
}

function root(r: TreeRoot): HTMLElement {
  const el = document.createElement('details');
  el.className = `troot ${r.state}`;
  el.open = r.state === 'owned';
  const sum = document.createElement('summary');
  const icon = document.createElement('i');
  icon.innerHTML = r.icon;
  const text = document.createElement('div');
  const title = document.createElement('b');
  title.textContent = r.title;
  const tag = document.createElement('small');
  tag.textContent = r.tag;
  text.append(title, tag);
  const badge = document.createElement('span');
  badge.textContent = r.badge;
  sum.append(icon, text, badge);
  el.append(sum);
  const inner = document.createElement('div');
  inner.className = 'tinner';
  if (r.fact) {
    const f = document.createElement('p');
    f.className = 'fact';
    f.textContent = r.fact;
    inner.append(f);
  }
  const body = document.createElement('p');
  body.className = 'rule';
  body.textContent = r.body;
  inner.append(body);
  if (r.growth) {
    const g = document.createElement('p');
    g.className = 'tgrowth';
    g.textContent = r.growth;
    inner.append(g);
  }
  for (const b of r.branches) {
    const box = document.createElement('div');
    box.className = 'tbranch';
    const label = document.createElement('h4');
    label.textContent = b.label;
    box.append(label, ...b.nodes.map(node));
    inner.append(box);
  }
  el.append(inner);
  return el;
}

/** The skill tree overlay: every upgrade direction in the game, with what the walker carries lit up. */
export class TreeView {
  private tab: TabId = 'overview';
  private readonly tabs: HTMLElement;
  private readonly body: HTMLElement;

  constructor(tabs: HTMLElement, body: HTMLElement) {
    this.tabs = tabs;
    this.body = body;
  }

  render(w: World): void {
    const data = buildTree(w);
    this.tabs.replaceChildren(...data.map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ttab';
      b.textContent = t.label;
      b.setAttribute('aria-pressed', String(t.id === this.tab));
      b.addEventListener('click', () => { this.tab = t.id; this.render(w); });
      return b;
    }));
    const t = data.find((x) => x.id === this.tab) ?? data[0]!;
    const intro = document.createElement('p');
    intro.className = 'hint';
    intro.textContent = t.intro;
    const kids: HTMLElement[] = [intro];
    if (t.lines.length > 0) {
      const ol = document.createElement('ul');
      ol.className = 'tlines';
      for (const line of t.lines) {
        const li = document.createElement('li');
        li.textContent = line;
        ol.append(li);
      }
      kids.push(ol);
    }
    for (const r of t.roots) kids.push(root(r));
    this.body.replaceChildren(...kids);
  }
}
