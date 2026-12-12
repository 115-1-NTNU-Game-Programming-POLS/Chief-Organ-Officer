import { activeFights, fissionShare, type BossFight, BACKLASH_WARNING, backlashCount, hpMax, LEVEL_CAP, LOAN_EXTEND, META_STEP, LOAN_REFUND, LOAN_SIZES, MAX_DUTIES, MAX_WEAPONS, OVERTIME_AT, REGION, regionAt, REST_RADIUS, REST_STAND, weaponSlotsUsed, xpNeeded, type World } from '../sim/index.ts';
import { ADVANCE_TEXT, BOSS_INTRO, BOSS_KIND_PHASES, BOSS_LINES, BOSS_NAMES, buildSummary, cardMarkup, decisionTitle, describeCard, DUTY_NAMES, FIRST_LANDMARK_LINE, formatTime, ICONS, infectionView, LANDMARK_ICONS, LANDMARKS, REGION_TEXT, TERRAIN_LINES, WEAPON_NAMES, type Line } from './text.ts';
import { WEAPON_IDS, type WeaponId } from '../sim/index.ts';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`missing #${id}`);
  return node as T;
}

export class Hud {
  private readonly root = el('hud');
  private readonly xp = this.root.querySelector<HTMLElement>('#xpbar i')!;
  private readonly hpFill = el('hpFill');
  private readonly hpText = el('hpText');
  private readonly time = el('time');
  private readonly overtime = el('overtime');
  private readonly level = el('level');
  private readonly value = el('value');
  private readonly chips = el('weapons');
  private readonly debug = el('debug');
  private readonly cards = el('cards');
  private readonly cardRow = this.cards.querySelector<HTMLElement>('.row')!;
  private readonly vignette = el('vignette');
  private readonly adapt = el('adapt');
  private readonly cardsTitle = el('cardsTitle');
  private readonly cardsHint = el('cardsHint');
  private readonly forecast = el('forecast');
  private readonly infectionBox = el('infection');
  private infectionShown = '';
  private readonly rerollBtn = el<HTMLButtonElement>('reroll');
  private readonly debtBox = el('debt');
  private readonly debtN = el('debtN');
  private readonly loanName = el('loanName');
  private readonly loanFill = el('loanFill');
  private readonly hpHeld = el('hpHeld');
  private readonly backlash = el('backlash');
  private readonly restHint = el('restHint');
  private readonly restArrow = el('restArrow');
  private readonly restText = el('restText');
  private readonly lmHint = el('lmHint');
  private readonly lmArrow = el('lmArrow');
  private readonly lmIcon = el('lmIcon');
  private readonly lmText = el('lmText');
  private readonly regionBox = el('region');
  private regionShown = -1;
  private readonly regionSeen = new Set<number>();
  private landmarkSeen = false;
  private readonly status = el('status');
  private readonly bossBox = el('boss');
  /** One health bar per boss under way, built on demand and kept for reuse. */
  private readonly bossRows: { row: HTMLElement; name: HTMLElement; phase: HTMLElement; fill: HTMLElement }[] = [];
  private readonly bankStat = el('bankStat');
  private readonly bank = el('bank');
  private readonly forgeKey = el('forgeKey');
  private readonly tint = el('tint');
  private readonly line = el('line');
  private lineUntil = 0;
  private phaseShown = -1;
  /** Later boss kinds already introduced this run. */
  private readonly kindsMet = new Set<string>();
  private chipKey = '';
  private statusKey = '';

  show(visible: boolean): void {
    this.root.hidden = !visible;
  }

  setDebug(text: string | null): void {
    this.debug.hidden = text === null;
    if (text !== null) this.debug.textContent = text;
  }

  flashHurt(): void {
    this.vignette.classList.add('hit');
    requestAnimationFrame(() => requestAnimationFrame(() => this.vignette.classList.remove('hit')));
  }

  showBuild(w: World): void {
    const box = el('build');
    box.replaceChildren();
    for (const it of buildSummary(w)) {
      const row = document.createElement('div');
      row.className = `item ${it.kind}`;
      const icon = document.createElement('div');
      icon.innerHTML = it.icon;
      const text = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = it.name;
      const body = document.createElement('span');
      body.className = 'rule';
      body.textContent = it.body;
      text.append(name, body);
      const lv = document.createElement('em');
      lv.textContent = `Lv ${it.level}`;
      row.append(icon, text, lv);
      box.append(row);
    }
  }

  /** Clears what a finished run left on screen. */
  reset(): void {
    this.tint.className = '';
    this.line.hidden = true;
    this.lineUntil = 0;
    this.phaseShown = -1;
    this.kindsMet.clear();
    this.regionShown = -1;
    this.regionSeen.clear();
    this.landmarkSeen = false;
    this.infectionShown = '';
  }

  private updateInfection(w: World): void {
    if (w.infection === this.infectionShown) return;
    this.infectionShown = w.infection;
    this.infectionBox.hidden = false;
    this.infectionBox.textContent = infectionView(w.infection).label;
    this.infectionBox.dataset.kind = w.infection;
  }

  private updateRegion(w: World): void {
    const reg = regionAt(w.player.x, w.player.z);
    if (reg === this.regionShown) return;
    this.regionShown = reg;
    const text = reg === REGION.cytoplasm ? null : REGION_TEXT[reg as keyof typeof REGION_TEXT];
    this.regionBox.hidden = text === null;
    if (text === null) return;
    this.regionBox.textContent = text.label;
    // The run starts in the perinuclear zone; the line is for entering it later, not for the opening seconds.
    if (w.time > 2 && !this.regionSeen.has(reg) && this.say(w, text.line, 8, true)) this.regionSeen.add(reg);
  }

  private updateLandmarkHint(w: World): void {
    let best = -1, bestD = Infinity;
    for (let i = 0; i < w.landmarks.length; i++) {
      const m = w.landmarks[i]!;
      const d = Math.hypot(m.x - w.player.x, m.z - w.player.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    this.lmHint.hidden = best < 0;
    if (best < 0) return;
    const m = w.landmarks[best]!;
    const info = LANDMARKS[m.kind]!;
    const kind = String(m.kind);
    if (this.lmHint.dataset.kind !== kind) {
      this.lmHint.dataset.kind = kind;
      this.lmIcon.innerHTML = LANDMARK_ICONS[m.kind] ?? '';
    }
    this.lmArrow.style.transform = `rotate(${Math.atan2(m.z - w.player.z, m.x - w.player.x)}rad)`;
    this.lmText.textContent = `${info.name} ${Math.round(bestD)} 公尺　${info.gain}　剩 ${Math.ceil(m.life)} 秒`;
    if (!this.landmarkSeen && this.say(w, FIRST_LANDMARK_LINE, 7, true)) this.landmarkSeen = true;
  }

  /** Shows a line of dialogue for a while; the clock is game time, so pausing holds it. */
  say(w: World, line: string | Line, seconds = 6, soft = false): boolean {
    if (soft && !this.line.hidden && w.time < this.lineUntil) return false;
    delete this.line.dataset.terrain;
    const parts = typeof line === 'string' ? { rule: line } : line;
    const blocks: HTMLElement[] = [];
    for (const kind of ['fact', 'rule'] as const) {
      const text = parts[kind];
      if (!text) continue;
      const p = document.createElement('p');
      p.className = kind;
      p.textContent = text;
      blocks.push(p);
    }
    this.line.replaceChildren(...blocks);
    this.line.hidden = false;
    this.lineUntil = w.time + seconds;
    return true;
  }

  sayTerrain(w: World, kind: number): void {
    const line = TERRAIN_LINES[kind];
    if (line && this.say(w, line, 7, kind >= 4) && kind < 4) this.line.dataset.terrain = String(kind);
  }

  update(w: World): void {
    if (!this.line.hidden && w.time >= this.lineUntil) this.line.hidden = true;
    const hp = Math.max(0, w.player.hp);
    const held = w.loan ? w.loan.held : 0;
    this.hpFill.style.width = `${(hp / w.stats.maxHp) * 100}%`;
    this.hpHeld.style.width = `${(held / w.stats.maxHp) * 100}%`;
    this.hpText.textContent = held > 0 ? `${Math.ceil(hp)} / ${hpMax(w)}（扣押 ${held}）` : `${Math.ceil(hp)} / ${w.stats.maxHp}`;
    this.time.textContent = formatTime(w.time);
    this.overtime.hidden = w.time < OVERTIME_AT;
    const capped = w.level >= LEVEL_CAP;
    this.level.textContent = capped ? `${w.level} MAX` : String(w.level);
    this.value.textContent = String(Math.round(w.killValue));
    this.xp.style.width = capped ? '100%' : `${Math.min(100, (w.xp / xpNeeded(w.level)) * 100)}%`;
    this.xp.parentElement?.classList.toggle('capped', capped);
    this.bankStat.hidden = this.forgeKey.hidden = !capped;
    if (capped) this.bank.textContent = String(Math.floor(w.bank));
    let worst = 0;
    let worstId: WeaponId = 'macrophage';
    for (const id of WEAPON_IDS) if (w.adapt[id] > worst) { worst = w.adapt[id]; worstId = id; }
    this.adapt.hidden = worst < 0.04;
    if (!this.adapt.hidden) this.adapt.textContent = `敵人對「${WEAPON_NAMES[worstId]}」的抵抗力上升，傷害 -${Math.round(worst * 100)}%。多用幾種不同的武器。`;
    this.updateDebt(w);
    this.updateBoss(w);
    const key = `${w.branch}${w.rank}|` + w.weapons.map((x) => `${x.id}${x.level}${x.mods}`).join() + '|' + w.duties.map((x) => `${x.id}${x.level}`).join() + '|' + Object.entries(w.perkLevels).map(([k, v]) => `${k}${v}`).join();
    if (key !== this.chipKey) {
      this.chipKey = key;
      const parts: string[] = [`<div class="slots">武器欄 ${weaponSlotsUsed(w)}/${MAX_WEAPONS}　勤務欄 ${w.duties.length}/${MAX_DUTIES}</div>`];
      if (w.branch !== '') parts.push(`<div class="chip adv" title="${ADVANCE_TEXT[w.branch].title}">${ICONS.advance}<small>${w.rank === 2 ? 'II' : 'I'}</small></div>`);
      for (const x of w.weapons) parts.push(`<div class="chip" title="${WEAPON_NAMES[x.id]}">${ICONS[x.id]}<small>${x.level}</small></div>`);
      for (const x of w.duties) parts.push(`<div class="chip duty" title="${DUTY_NAMES[x.id]}">${ICONS[x.id]}<small>${x.level}</small></div>`);
      for (const [id, lv] of Object.entries(w.perkLevels)) if (lv > 0) parts.push(`<div class="chip perk">${ICONS[id]}<small>${lv}</small></div>`);
      this.chips.innerHTML = parts.join('');
    }
  }

  private updateBoss(w: World): void {
    const fights = activeFights(w);
    const b = fights[0];
    this.bossBox.hidden = b === undefined;
    if (!b) { this.phaseShown = -1; return; }
    if (b.phase !== this.phaseShown) {
      this.phaseShown = b.phase;
      if (b.kind === 'virus' && b.phase === 0 && b.variant === 0) this.say(w, BOSS_LINES.intro);
      else if (b.kind === 'virus' && b.phase === 1 && b.variant === 0) this.say(w, BOSS_LINES.guards);
    }
    for (const f of fights) {
      if (f.kind === 'virus' || this.kindsMet.has(f.kind)) continue;
      this.kindsMet.add(f.kind);
      this.say(w, BOSS_INTRO[f.kind], 9);
    }
    // Pieces of one divided bacterium share a row: one boss, with a bar that only falls and a count of what is left.
    const rows: BossFight[][] = [];
    for (const f of fights) {
      const same = f.root !== undefined ? rows.find((r) => r[0]!.root === f.root) : undefined;
      if (same) same.push(f); else rows.push([f]);
    }
    while (this.bossRows.length < rows.length) {
      const row = document.createElement('div');
      row.className = 'boss-row';
      row.innerHTML = '<div class="name"><span></span><em></em></div><div class="bar"><i></i></div>';
      this.bossBox.append(row);
      this.bossRows.push({ row, name: row.querySelector('span')!, phase: row.querySelector('em')!, fill: row.querySelector('i')! });
    }
    for (const [k, r] of this.bossRows.entries()) {
      const group = rows[k];
      r.row.hidden = !group;
      if (!group) continue;
      const f = group[0]!;
      const phase = Math.max(...group.map((x) => x.phase));
      const share = f.kind === 'fission' ? fissionShare(group) : f.hp / f.maxHp;
      r.row.dataset.phase = String(phase);
      r.name.textContent = `${f.bounty !== undefined ? '召喚的' : ''}${BOSS_NAMES[f.kind]}${f.variant > 0 ? `　變異 ${f.variant + 1} 號` : ''}${group.length > 1 ? `　剩 ${group.length} 隻` : ''}`;
      r.phase.textContent = BOSS_KIND_PHASES[f.kind][phase] ?? '';
      r.fill.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
    }
  }

  private updateDebt(w: World): void {
    const l = w.loan;
    this.debtBox.hidden = !l;
    if (l) {
      const warn = l.left <= BACKLASH_WARNING + META_STEP.warning * w.meta.warning;
      this.loanName.textContent = `借貸：${decisionTitle(l.id)}`;
      this.debtN.textContent = `${Math.ceil(l.left)} 秒`;
      this.loanFill.style.width = `${Math.max(0, Math.min(100, (l.left / (LOAN_SIZES[l.size].secs + (l.extended ? LOAN_EXTEND : 0))) * 100))}%`;
      this.backlash.classList.toggle('warn', warn);
      const rule = `扣押 ${l.held} ATP・受到的傷害 ×${l.amp}${l.every > 0 ? `・下次效果 ${Math.ceil(l.clock)} 秒後` : ''}`;
      this.backlash.textContent = warn
        ? `${rule}
${Math.ceil(l.left)} 秒後到期：歸還扣押的 ${Math.round(LOAN_REFUND * 100)}%，${backlashCount(w)} 個蛋白質聚集體來襲`
        : `${rule}
到期歸還扣押的 ${Math.round(LOAN_REFUND * 100)}%，來襲 ${backlashCount(w)} 個聚集體；提早還清則全數歸還`;
    } else {
      this.backlash.classList.remove('warn');
      this.backlash.textContent = '';
    }

    const r = w.rest;
    this.restHint.hidden = !r.active;
    if (r.active) {
      const dx = r.x - w.player.x, dz = r.z - w.player.z, d = Math.hypot(dx, dz);
      this.restArrow.style.transform = `rotate(${Math.atan2(dz, dx)}rad)`;
      this.restText.textContent = d < REST_RADIUS
        ? `在粒線體旁休息中 ${r.progress.toFixed(1)} / ${REST_STAND} 秒，完成後還清借貸`
        : `粒線體 ${Math.round(d)} 公尺　剩 ${Math.ceil(r.life)} 秒　站到旁邊 ${REST_STAND} 秒可還清借貸`;
    }

    this.updateRegion(w);
    this.updateInfection(w);
    this.updateLandmarkHint(w);

    const t = w.timers;
    const items: Array<[boolean, string, number]> = [
      [true, '病毒附著：敵群即將湧入', w.terrain.gasAt - w.time],
      [true, '發炎體過度活化：移動變慢、持續損失 ATP', t.sick],
      [true, '蛋白質合成受抑：標記失效、武器變慢', t.suppress],
      [true, '檢查點暫停：武器與勤務停火', t.disarm],
      [false, '整合壓力反應：加速並增傷', t.stress],
      [false, '粒線體衝刺：加速，前一小段時間無敵', t.rush],
      [false, '全面超載：所有傷害 ×3', t.triple],
      [false, '加速蛋白質合成：所有傷害 +100%', t.overdrive],
      [false, '經驗加倍', t.xpBoost],
      [false, '略過檢查點：經驗 ×3', t.surge],
      [false, '細胞質流動：移動 +25%', t.flow],
      [false, '鎖住鐵離子：入侵細菌無法移動，且多受 100% 傷害', t.cloak],
      [false, '自噬回收：受到的傷害 -20%', t.shield],
    ];
    const live = items.filter((x) => x[2] > 0);
    const key = live.map((x) => `${x[1]}${Math.ceil(x[2])}`).join('|');
    if (key !== this.statusKey) {
      this.statusKey = key;
      this.status.innerHTML = live.map((x) => `<span class="${x[0] ? 'bad' : ''}">${x[1]} ${Math.ceil(x[2])} 秒</span>`).join('');
    }
    this.tint.className = t.sick > 0 ? 'sick' : t.suppress > 0 ? 'suppress' : '';
  }

  showCards(w: World, pick: (index: number) => void, reroll?: () => void): void {
    const canReroll = w.rerolls > 0 && w.choiceKind !== 'opening' && w.choiceKind !== 'advance';
    this.rerollBtn.hidden = !canReroll;
    this.rerollBtn.textContent = `重抽（剩 ${w.rerolls} 次，按 R）`;
    this.rerollBtn.onclick = canReroll && reroll ? reroll : null;
    const view = w.choiceKind === 'opening' ? infectionView(w.infection) : null;
    this.forecast.hidden = view === null;
    if (view) {
      this.forecast.dataset.kind = w.infection;
      this.forecast.replaceChildren();
      const head = document.createElement('b');
      head.textContent = `本局感染預告：${view.label}`;
      this.forecast.append(head);
      for (const line of [view.fact, view.rule]) {
        if (!line) continue;
        const p = document.createElement('p');
        p.textContent = line;
        this.forecast.append(p);
      }
    }
    if (w.choiceKind === 'opening') {
      this.cardsTitle.textContent = '選擇起始武器';
      this.cardsHint.textContent = '這是你搬運的第一件武器，之後還會遇到更多。按 1、2、3 也可以。';
    } else if (w.choiceKind === 'advance') {
      this.cardsTitle.textContent = '轉職進階';
      this.cardsHint.textContent = w.rank === 0
        ? '你可以分化成同一家族中的不同成員，選一個方向，選定後不能更改。按 1、2、3 也可以。'
        : '你選的方向發展到了完全體。按 1 也可以。';
    } else if (w.choiceKind === 'decision') {
      this.cardsTitle.textContent = '細胞決策';
      this.cardsHint.textContent = `借貸會扣押一部分 ATP 並放大你受到的傷害，好處在期間內週期性觸發；到期只歸還扣押 ATP 的 ${Math.round(LOAN_REFUND * 100)}% 並引來蛋白質聚集體，提早還清則全數歸還。同時只能借一筆。標示「擅長」的決策出現機率較高。也可以婉拒。按 1 到 4 也可以。`;
    } else {
      this.cardsTitle.textContent = '升級';
      this.cardsHint.textContent = '選擇一項。按 1、2、3 也可以。';
    }
    this.cardRow.replaceChildren();
    w.choices.forEach((c, i) => {
      const v = describeCard(c, w);
      const b = document.createElement('button');
      b.className = `card ${v.tone}`;
      b.innerHTML = cardMarkup(i, v);
      b.addEventListener('click', () => pick(i));
      this.cardRow.append(b);
    });
    this.cards.hidden = false;
    this.cardRow.querySelector<HTMLElement>('.card')?.focus({ preventScroll: true });
  }

  clearTint(): void {
    this.tint.className = '';
  }

  hideCards(): void {
    this.cards.hidden = true;
  }

  get cardsOpen(): boolean {
    return !this.cards.hidden;
  }
}
