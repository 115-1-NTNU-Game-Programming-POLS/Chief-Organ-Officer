import { masteryMax, type MasteryId, type World } from '../sim/index.ts';
import { masteryBlock } from './mastery.ts';
import type { MetaStore } from './meta.ts';
import { ICONS } from './text.ts';
import { buildTree, type TabId, type TreeNode, type TreeRoot, type TreeTab } from './treedata.ts';

type State = TreeNode['state'];
type Detail = { title: string; tag?: string; body: string; fact?: string; growth?: string; note?: string; lines?: string[] };
type Skill = {
  key: string;
  title: string;
  tag?: string;
  icon?: string;
  state?: State;
  detail: Detail;
  tab?: TabId;
  focusRoot?: string;
  mastery?: MasteryId;
  /** The permanent mastery level, as `精通 n/max`, shown on the node so it can be read without opening it. */
  mastered?: string;
};
type Point = { skill: Skill; x: number; y: number };
type Link = { parent: string; child: string; path: string };
type Diagram = { root: Point; leaves: Point[]; links: Link[]; height: number; trunk?: string };

const STATE = { taken: '已取得', open: '可取得', locked: '未解鎖' } as const;
const TAB_ICONS: Record<TabId, string> = {
  overview: ICONS.advance!, weapons: ICONS.macrophage!, duties: ICONS.summon!,
  perks: ICONS.speed!, advance: ICONS.advance!, decisions: ICONS.heal!, manual: ICONS.present!,
};
const SVG = 'http://www.w3.org/2000/svg';

function element<K extends keyof HTMLElementTagNameMap>(tag: K, css = '', label?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (css) el.className = css;
  if (label !== undefined) el.textContent = label;
  return el;
}

function fromRoot(r: TreeRoot, plain = false): Skill {
  return {
    key: r.key, title: r.title, tag: r.badge || (plain ? r.tag : undefined), icon: r.icon || undefined,
    state: plain ? undefined : r.state === 'owned' ? 'taken' : r.state, detail: r, mastery: r.mastery,
  };
}

function fromNode(key: string, n: TreeNode, plain = false): Skill {
  return { key, title: n.title, tag: n.tag, state: plain ? undefined : n.state, detail: n };
}

function tabRoot(tab: TreeTab): Skill {
  const title = tab.id === 'overview' ? '局內成長' : tab.label;
  return { key: tab.id, title, icon: TAB_ICONS[tab.id], detail: { title, body: tab.intro, lines: tab.lines } };
}

/** Allocate room for labels separately from the SVG so branches and focusable nodes share the same anchors. */
function canopy(stem: Skill, skills: Skill[]): Diagram {
  const rows = Math.ceil(skills.length / 2);
  const root = { skill: stem, x: 500, y: rows ? 123 + (rows - 1) * 70 : 102 };
  const forks = Array.from({ length: rows }, (_, row) => ({ x: row % 2 === 0 ? 489 : 514, y: 86 + row * 70 }));
  const leaves = skills.map((skill, index): Point => {
    const row = Math.floor(index / 2);
    const side = index % 2 === 0 ? -1 : 1;
    const x = skills.length === 1 ? 500 : 500 + side * (row % 2 ? 275 : 301);
    return { skill, x, y: 49 + row * 70 + (side === 1 ? 7 : 0) };
  });
  const links = leaves.map(({ skill, x, y }, index): Link => {
    const fork = forks[Math.floor(index / 2)]!;
    return {
      parent: stem.key, child: skill.key,
      path: 'M ' + fork.x + ' ' + fork.y + ' C ' + fork.x + ' ' + (y + 10) + ', ' + ((x + 500) / 2) + ' ' + y + ', ' + x + ' ' + y,
    };
  });
  let trunk = 'M 500 ' + root.y;
  let previous: { x: number; y: number } = root;
  for (let i = forks.length - 1; i >= 0; i--) {
    const fork = forks[i]!;
    const mid = (previous.y + fork.y) / 2;
    trunk += ' C ' + previous.x + ' ' + mid + ', ' + fork.x + ' ' + mid + ', ' + fork.x + ' ' + fork.y;
    previous = fork;
  }
  return { root, leaves, links, height: root.y + 60, trunk: rows ? trunk : undefined };
}

function progress(stem: Skill, roots: TreeRoot[], plain: boolean): Diagram {
  const root = { skill: stem, x: 500, y: 240 };
  const leaves: Point[] = [];
  const links: Link[] = [];
  roots.forEach((r, index) => {
    const first = r.branches[0]!.nodes[0]!, last = r.branches[0]!.nodes[1]!;
    const x = ((index + 0.5) / roots.length) * 1000;
    const branch = fromRoot(r);
    branch.tag = first.tag;
    branch.state = plain ? undefined : first.state;
    branch.detail = { ...r, note: first.note };
    const final = fromNode(r.key + '-final', last, plain);
    final.detail = { ...last, title: r.title + '・完全體' };
    leaves.push({ skill: branch, x, y: 142 }, { skill: final, x, y: 50 });
    links.push(
      { parent: stem.key, child: branch.key, path: 'M 500 240 C 500 186, ' + x + ' 215, ' + x + ' 142' },
      { parent: branch.key, child: final.key, path: 'M ' + x + ' 142 V 50' },
    );
  });
  return { root, leaves, links, height: 300 };
}

/** `mastery` is given where skills can be mastered for good; `inRun` says the world on screen is a run already under way. */
interface Mastering { store: MetaStore; inRun: boolean }

function inspector(panel: HTMLElement, skill: Skill, tab: TreeTab, mastering?: Mastering, again?: () => void): void {
  const d = skill.detail;
  const heading = element('div', 'tinspector-heading');
  if (skill.icon) {
    const icon = element('i', 'tinspector-icon');
    icon.innerHTML = skill.icon;
    icon.setAttribute('aria-hidden', 'true');
    heading.append(icon);
  }
  const titles = element('div');
  titles.append(element('h3', '', d.title));
  if (skill.state) titles.append(element('span', 'tskill-state ' + skill.state, STATE[skill.state]));
  heading.append(titles);
  const children: HTMLElement[] = [heading];
  if (d.tag) children.push(element('p', 'tinspector-tag', d.tag));
  if (d.fact) children.push(element('p', 'fact', d.fact));
  children.push(element('p', 'rule', d.body));
  if (d.growth) children.push(element('p', 'tinspector-growth', d.growth));
  if (d.note) children.push(element('p', 'tinspector-note', d.note));
  if (d.lines?.length) {
    const lines = element('ul', 'tinspector-lines');
    lines.append(...d.lines.map((line) => element('li', '', line)));
    children.push(lines);
  }
  if (mastering && skill.mastery && again) children.push(masteryBlock(mastering.store, skill.mastery, mastering.inRun, again));
  if (tab.id !== 'overview' && d.body !== tab.intro) {
    const rules = element('details', 'tinspector-rules');
    rules.append(element('summary', '', '分頁規則'), element('p', '', tab.intro));
    children.push(rules);
  }
  panel.replaceChildren(...children);
  panel.scrollTop = 0;
}

function drawMap(diagram: Diagram, map: HTMLElement, initial: Skill, onSelect: (skill: Skill) => void): void {
  const { root, leaves, links, height, trunk } = diagram;
  map.style.minHeight = height + 'px';
  const graph = document.createElementNS(SVG, 'svg');
  graph.classList.add('tconnections');
  graph.setAttribute('viewBox', '0 0 1000 ' + height);
  graph.setAttribute('preserveAspectRatio', 'none');
  graph.setAttribute('aria-hidden', 'true');
  const path = (d: string, css: string): SVGPathElement => {
    const edge = document.createElementNS(SVG, 'path');
    edge.setAttribute('d', d);
    edge.setAttribute('class', css);
    graph.append(edge);
    return edge;
  };
  for (const [offset, reach] of [[-145, 48], [-79, 44], [5, 51], [83, 46], [154, 50]]) {
    const y = root.y;
    path('M 500 ' + (y + 12) + ' Q ' + (500 + offset * 0.37) + ' ' + (y + 39) + ', ' + (500 + offset) + ' ' + (y + reach), 'trootlet');
  }
  if (trunk) path(trunk, 'ttrunk');
  const skills = new Map([root, ...leaves].map(({ skill }) => [skill.key, skill]));
  const edges = links.map((link) => {
    const skill = skills.get(link.child)!;
    const el = path(link.path, 'tlink ' + (skill.state ?? ''));
    if (skill.tab) el.dataset.route = skill.tab;
    return { ...link, el };
  });
  map.append(graph);
  const buttons = new Map<string, HTMLButtonElement>();
  const activate = (choice: Skill): void => {
    for (const [key, button] of buttons) {
      const skill = skills.get(key)!;
      if (!skill.tab && !skill.focusRoot) button.setAttribute('aria-pressed', String(choice.key === key));
    }
    const trace = new Set<string>();
    let key = choice.key;
    for (let edge = edges.find((e) => e.child === key); edge; edge = edges.find((e) => e.child === key)) {
      trace.add(edge.child);
      key = edge.parent;
    }
    for (const edge of edges) edge.el.classList.toggle('is-traced', trace.has(edge.child));
    onSelect(choice);
  };
  for (const point of [root, ...leaves]) {
    const { skill, x, y } = point;
    const button = element('button', 'tmap-node ' + (point === root ? 'tmap-origin ' : '') + (skill.state ?? ''));
    button.type = 'button';
    if (skill.tab) button.dataset.route = skill.tab;
    button.style.left = x / 10 + '%';
    button.style.top = (y / height) * 100 + '%';
    const glyph = element('span', 'tmap-glyph');
    glyph.setAttribute('aria-hidden', 'true');
    if (skill.icon) glyph.innerHTML = skill.icon;
    else glyph.classList.add('tmap-glyph-empty');
    const label = element('span', 'tmap-label');
    label.append(element('b', '', skill.title));
    if (skill.tag) label.append(element('small', '', skill.tag));
    if (skill.mastered) label.append(element('small', 'tmap-mastery' + (skill.mastered.startsWith('精通 0/') ? ' none' : ''), skill.mastered));
    button.append(glyph, label);
    if (skill.state || skill.mastered) button.setAttribute('aria-label', [skill.detail.title, skill.tag, skill.state && STATE[skill.state], skill.mastered].filter(Boolean).join('，'));
    button.addEventListener('click', () => activate(skill));
    buttons.set(skill.key, button);
    map.append(button);
  }
  activate(initial);
}

export class TreeView {
  private tab: TabId = 'overview';
  private tabs: TreeTab[] = [];
  private readonly picked = new Map<TabId, string>();
  /** The node last opened on each view, so redrawing after a purchase keeps it open instead of going back to the root. */
  private readonly opened = new Map<string, string>();
  private readonly tabBar: HTMLElement;
  private readonly body: HTMLElement;

  private world: World | null = null;
  private readonly mastering: () => Mastering;

  /** `mastering` is asked each time the panel draws, because whether a run is under way changes. */
  constructor(tabs: HTMLElement, body: HTMLElement, mastering: () => Mastering) {
    this.tabBar = tabs;
    this.body = body;
    this.mastering = mastering;
  }

  render(w: World, tab?: TabId): void {
    this.world = w;
    this.tabs = this.build(w);
    if (tab) this.tab = tab;
    this.picked.set('advance', w.character);
    this.tabBar.replaceChildren(...this.tabs.map((tab, index) => {
      const button = element('button', 'ttab', tab.label);
      button.type = 'button';
      button.id = 'tree-tab-' + tab.id;
      button.setAttribute('role', 'tab');
      button.setAttribute('aria-controls', this.body.id);
      button.addEventListener('click', () => this.switchTo(tab.id));
      button.addEventListener('keydown', (event) => {
        const key = event.key;
        let next = index;
        if (key === 'ArrowRight') next = (index + 1) % this.tabs.length;
        else if (key === 'ArrowLeft') next = (index - 1 + this.tabs.length) % this.tabs.length;
        else if (key === 'Home') next = 0;
        else if (key === 'End') next = this.tabs.length - 1;
        else return;
        event.preventDefault();
        this.switchTo(this.tabs[next]!.id, true);
      });
      return button;
    }));
    this.switchTo(this.tab);
  }

  /** A purchase changes the ceilings the diagram shows, so its text is built again; what is selected stays. */
  private refresh(): void {
    if (this.world) this.tabs = this.build(this.world);
  }

  /** Between runs the tree is a reference showing what the stored masteries allow; during one it shows the build under way. */
  private build(w: World): TreeTab[] {
    const { store, inRun } = this.mastering();
    return buildTree(w, inRun ? w.mastery : store.mastery, !inRun);
  }

  private switchTo(id: TabId, focus = false): void {
    this.tab = id;
    this.body.setAttribute('aria-labelledby', 'tree-tab-' + id);
    for (const button of this.tabBar.querySelectorAll<HTMLButtonElement>('[role="tab"]')) {
      const active = button.id === 'tree-tab-' + id;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      if (active && focus) button.focus();
    }
    this.renderPanel(this.tabs.find((tab) => tab.id === id)!);
  }

  private renderPanel(tab: TreeTab): void {
    const stage = element('div', 'tstage');
    const tools = element('div', 'tstage-tools');
    const viewport = element('div', 'tviewport');
    const panel = element('aside', 'tinspector');
    panel.setAttribute('aria-label', '技能詳情');
    panel.setAttribute('aria-live', 'polite');
    panel.tabIndex = 0;
    viewport.setAttribute('aria-label', '技能分支圖');
    viewport.tabIndex = 0;

    const focusRoots = tab.id === 'weapons' || tab.id === 'duties';
    const advance = tab.id === 'advance';
    const choices = focusRoots ? [{ key: 'all', title: '全部' + tab.label }, ...tab.roots]
      : advance ? [...new Map(tab.roots.map((r) => [r.character!.key, r.character!])).values()] : [];
    const selected = choices.find((r) => r.key === this.picked.get(tab.id)) ?? choices[0];
    if (selected) {
      const select = element('select', 'tselect');
      select.setAttribute('aria-label', advance ? '查看角色' : '查看' + tab.label);
      for (const choice of choices) {
        const option = element('option', '', choice.title);
        option.value = choice.key;
        select.append(option);
      }
      select.value = selected.key;
      select.addEventListener('change', () => {
        this.picked.set(tab.id, select.value);
        this.renderPanel(tab);
        this.body.querySelector('select')?.focus();
      });
      const label = element('label', 'tselect-label', advance ? '角色' : tab.label);
      label.append(select);
      tools.append(label);
    }

    const stem = tabRoot(tab);
    let diagram: Diagram;
    if (tab.id === 'overview') {
      const branches = this.tabs.filter((t) => t.id !== 'overview').map((t) => ({ ...tabRoot(t), tab: t.id }));
      diagram = canopy(stem, branches);
    } else if (focusRoots && selected?.key === 'all') {
      diagram = canopy(stem, tab.roots.map((r) => ({ ...fromRoot(r, tab.plain), focusRoot: r.key })));
    } else if (focusRoots && selected) {
      const r = tab.roots.find((item) => item.key === selected.key)!;
      const skills = r.branches.flatMap((branch, b) => branch.nodes.map((n, i) => fromNode(r.key + '-' + b + '-' + i, n, tab.plain)));
      diagram = canopy(fromRoot(r, tab.plain), skills);
      if (r.branches.length > 0) tools.append(element('span', 'tstage-condition', r.branches.map((b) => b.label).join('　｜　')));
    } else if (advance && selected) {
      const roots = tab.roots.filter((r) => r.character!.key === selected.key);
      const character = roots[0]!.character!;
      diagram = progress({ key: character.key, title: character.title, icon: character.icon, detail: { title: character.title, body: tab.intro } }, roots, tab.plain === true);
    } else {
      diagram = canopy(stem, tab.roots.map((r) => fromRoot(r, tab.plain)));
    }

    if (tools.childElementCount) stage.append(tools);
    stage.append(viewport);
    if (tab.id !== 'overview' && !tab.plain) {
      const legend = element('div', 'tlegend');
      for (const state of ['taken', 'open', 'locked'] as const) legend.append(element('span', state, STATE[state]));
      stage.append(legend);
    }
    const mastering = this.mastering();
    const points = [diagram.root, ...diagram.leaves];
    for (const { skill } of points) {
      if (skill.mastery) skill.mastered = `精通 ${mastering.store.mastery[skill.mastery]}/${masteryMax(skill.mastery)}`;
    }

    const map = element('div', 'tmap' + (advance ? ' tmap-advance' : ''));
    viewport.append(map);
    const view = tab.id + '/' + (selected?.key ?? '');
    const initial = points.find((p) => p.skill.key === this.opened.get(view))?.skill ?? diagram.root.skill;
    drawMap(diagram, map, initial, (skill) => {
      if (skill.tab) this.switchTo(skill.tab, true);
      else if (skill.focusRoot) {
        this.picked.set(tab.id, skill.focusRoot);
        this.renderPanel(tab);
        this.body.querySelector<HTMLElement>('.tmap-origin')?.focus({ preventScroll: true });
      } else {
        this.opened.set(view, skill.key);
        inspector(panel, skill, tab, mastering, () => {
          const scroll = { map: viewport.scrollTop, panel: panel.scrollTop };
          this.refresh();
          this.switchTo(this.tab);
          const now = { map: this.body.querySelector<HTMLElement>('.tviewport'), panel: this.body.querySelector<HTMLElement>('.tinspector') };
          if (now.map) now.map.scrollTop = scroll.map;
          if (now.panel) now.panel.scrollTop = scroll.panel;
          this.body.querySelector<HTMLElement>('.tmasteryBuy')?.focus({ preventScroll: true });
        });
      }
    });
    this.body.replaceChildren(stage, panel);
  }
}
