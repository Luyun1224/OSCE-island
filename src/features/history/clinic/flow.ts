import type { NewEvent } from '../../training/types';
import type { DomainResult } from '../../training/interactionEngine';
import type { Mood } from '../types';
import type { ClinicScenario, DecisionNode, KeyJudgment, PathId, ScenarioOption, StageId } from './scenarioTypes';
import { PACING, STAGE_LABEL } from './pacing';

/**
 * 8 分鐘問診引導：流程引擎（純函式，與情境內容無關）
 */
export interface FlowLine {
  id: number;
  who: 'doctor' | 'patient' | 'scene';
  text: string;
  ref: string;
}

export interface FlowPick {
  nodeId: string;
  optionId: string;
  stage: StageId;
  t: number;
}

/** 選擇後的下一步：stay 留在同一決策點；advance 進入下一個；end 結束 */
type After = 'stay' | 'advance' | 'end';

export type Outcome = 'completed' | 'safety-stop' | 'escalated';

export interface FlowState {
  path: PathId;
  index: number;
  /** 插入式節點（病人主動表達擔憂） */
  interrupt: string | null;
  cueShown: boolean;
  picks: FlowPick[];
  /** 已取得的資訊 → 來源（選項代碼或 'patient'） */
  known: Record<string, string>;
  lines: FlowLine[];
  mood: Mood;
  stageAt: Partial<Record<StageId, number>>;
  /** 引導模式：選擇後先看理由，按「繼續」才往下 */
  pending: After | null;
  lastPick: string | null;
  delays: number;
  /** 引導模式：看完理由後要套用的結果 */
  endOutcome: Outcome | null;
  outcome: Outcome | null;
}

export type FlowAction = { type: 'pick'; optionId: string; t: number } | { type: 'continue'; t: number } | { type: 'leave'; t: number } | { type: 'jumpClose'; t: number };

/** 危險徵象分支：連續延誤幾次後由他人啟動求助 */
const MAX_DELAYS = 2;

export const getNode = (sc: ClinicScenario, id: string) => sc.nodes.find((n) => n.id === id)!;
export const pathOf = (sc: ClinicScenario, id: PathId) => sc.paths.find((p) => p.id === id)!;

export function createFlowState(sc: ClinicScenario, path: PathId): FlowState {
  return {
    path,
    index: 0,
    interrupt: null,
    cueShown: false,
    picks: [],
    known: {},
    lines: [],
    mood: sc.patient.baselineMood,
    stageAt: { [getNode(sc, pathOf(sc, path).nodes[0]).stage]: 0 },
    pending: null,
    lastPick: null,
    delays: 0,
    endOutcome: null,
    outcome: null,
  };
}

/** 目前要作答的決策點 */
export function currentNode(sc: ClinicScenario, s: FlowState): DecisionNode | null {
  if (s.outcome) return null;
  if (s.interrupt) return getNode(sc, s.interrupt);
  const id = pathOf(sc, s.path).nodes[s.index];
  return id ? getNode(sc, id) : null;
}

/** 決策點上目前可選的選項（已選過、條件不符者不顯示） */
export function visibleOptions(node: DecisionNode, s: FlowState): ScenarioOption[] {
  const picked = new Set(s.picks.filter((p) => p.nodeId === node.id).map((p) => p.optionId));
  return node.options.filter((o) => {
    if (picked.has(o.id)) return false;
    if (o.hideIfKnown?.some((f) => s.known[f])) return false;
    if (o.showIfKnown && !o.showIfKnown.every((f) => s.known[f])) return false;
    return true;
  });
}

export const picksIn = (s: FlowState, nodeId: string) => s.picks.filter((p) => p.nodeId === nodeId).length;

/** 選項在此路徑的回答 */
export function resolveReply(o: ScenarioOption, s: FlowState) {
  const v = o.byPath?.[s.path];
  if (v) return { reply: v.reply, mood: v.mood ?? o.mood, reveals: v.reveals ?? [], urgent: !!v.urgent };
  if (o.altReply && !s.known[o.altReply.ifMissing]) return { reply: o.altReply.reply, mood: o.mood, reveals: [...(o.reveals ?? []), ...o.altReply.reveals], urgent: false };
  return { reply: o.reply, mood: o.mood, reveals: o.reveals ?? [], urgent: false };
}

/** 摘要：已取得的資訊可直接使用，未取得的關鍵資訊標示「尚未確認」 */
export function buildSummary(sc: ClinicScenario, s: Pick<FlowState, 'known'>) {
  const usable = sc.facts.filter((f) => s.known[f.id] && f.id !== 'identity');
  const unconfirmed = sc.facts.filter((f) => f.key && !s.known[f.id]);
  const main = usable.filter((f) => f.kind !== 'concern').map((f) => f.label);
  const concern = usable.filter((f) => f.kind === 'concern').map((f) => f.label);
  const text = [`${sc.complaint}`, ...main, ...concern.map((c) => `您最在意的是${c}`)].join('；');
  return { usable, unconfirmed, text };
}

export function fillSummary(text: string, sc: ClinicScenario, s: Pick<FlowState, 'known'>) {
  return text.replace('{summary}', buildSummary(sc, s).text);
}

/* ------------------------------------------------------------------ */
/* reducer                                                              */
/* ------------------------------------------------------------------ */

export function makeFlowReducer(sc: ClinicScenario, guided: boolean) {
  const nodesOf = (s: FlowState) => pathOf(sc, s.path).nodes;

  const enterStage = (s: FlowState, stage: StageId, t: number): FlowState => (s.stageAt[stage] !== undefined ? s : { ...s, stageAt: { ...s.stageAt, [stage]: t } });

  const pushLine = (s: FlowState, l: Omit<FlowLine, 'id'>): FlowState => ({ ...s, lines: [...s.lines, { ...l, id: (s.lines[s.lines.length - 1]?.id ?? 0) + 1 }] });

  const reveal = (s: FlowState, facts: string[], source: string): FlowState => {
    const known = { ...s.known };
    for (const f of facts) if (!known[f]) known[f] = source;
    return { ...s, known };
  };

  /** 顯示病人主動表達擔憂的插入節點 */
  const showCue = (s: FlowState): FlowState => {
    if (!sc.cue || s.cueShown || s.path !== 'stable') return s;
    if (sc.cue.skipIfKnown.some((f) => s.known[f])) return { ...s, cueShown: true };
    const cue = getNode(sc, sc.cue.nodeId);
    let n: FlowState = { ...s, cueShown: true, interrupt: cue.id, mood: cue.patientMood ?? s.mood };
    if (cue.patientLine) n = pushLine(n, { who: 'patient', text: cue.patientLine, ref: cue.id });
    return reveal(n, cue.patientReveals ?? [], 'patient');
  };

  const advance = (s: FlowState, t: number): FlowState => {
    if (s.interrupt) return { ...s, interrupt: null };
    const leaving = getNode(sc, nodesOf(s)[s.index]);
    let n: FlowState = s;
    // 離開聚焦追問時，病人若尚未表達擔憂，就在此時主動說出
    if (leaving.stage === 'focus' && !n.cueShown) {
      n = { ...showCue(n), index: n.index + 1 };
    } else {
      n = { ...n, index: n.index + 1 };
    }
    const next = nodesOf(n)[n.index];
    if (!next) return { ...n, outcome: 'completed' };
    return enterStage(n, getNode(sc, next).stage, t);
  };

  const apply = (s: FlowState, after: After, t: number): FlowState => {
    if (after === 'stay') {
      // 問滿或沒有可問的題目時，自動進入下一階段
      const node = currentNode(sc, s);
      if (node?.kind === 'pool' && (picksIn(s, node.id) >= (node.maxPicks ?? Infinity) || visibleOptions(node, s).length === 0)) return advance(s, t);
      return s;
    }
    if (after === 'advance') return advance(s, t);
    return { ...s, outcome: s.endOutcome ?? 'completed' };
  };

  return (s: FlowState, a: FlowAction): DomainResult<FlowState> => {
    if (s.outcome) return { state: s };
    const events: NewEvent[] = [];

    if (a.type === 'continue') {
      if (!s.pending) return { state: s };
      return { state: apply({ ...s, pending: null }, s.pending, a.t) };
    }

    if (a.type === 'leave') {
      const node = currentNode(sc, s);
      if (!node || node.kind !== 'pool' || s.pending || s.interrupt || picksIn(s, node.id) < (node.minPicks ?? 0)) return { state: s };
      events.push({ stepId: node.stage, kind: 'action', code: `leave:${node.id}`, message: `進入下一階段（${STAGE_LABEL[node.stage]}結束）` });
      return { state: advance(s, a.t), events };
    }

    if (a.type === 'jumpClose') {
      const nodes = nodesOf(s);
      const closeIdx = nodes.findIndex((id) => getNode(sc, id).stage === 'close');
      if (closeIdx < 0 || s.index >= closeIdx) return { state: s };
      events.push({ stepId: 'close', kind: 'action', code: 'jump-close', message: '直接進入摘要與收尾' });
      return { state: enterStage({ ...s, index: closeIdx, interrupt: null, pending: null }, 'close', a.t), events };
    }

    // pick
    const node = currentNode(sc, s);
    if (!node || s.pending) return { state: s };
    const o = visibleOptions(node, s).find((x) => x.id === a.optionId);
    if (!o) return { state: s };
    const r = resolveReply(o, s);
    let n: FlowState = { ...s, lastPick: o.id, picks: [...s.picks, { nodeId: node.id, optionId: o.id, stage: node.stage, t: a.t }], mood: r.mood ?? s.mood };
    n = pushLine(n, { who: 'doctor', text: fillSummary(o.text, sc, s), ref: o.id });
    n = pushLine(n, { who: 'patient', text: r.reply, ref: o.id });
    n = reveal(n, r.reveals, o.id);
    events.push({ stepId: node.stage, kind: o.quality === 'poor' ? 'error' : 'action', code: `pick:${o.id}`, message: o.text, why: o.why });

    let after: After = 'advance';
    let outcome: Outcome | null = null;

    if (node.kind === 'urgent') {
      if (o.safety) {
        outcome = 'safety-stop';
        after = 'end';
      } else {
        n = { ...n, delays: n.delays + 1 };
        after = 'stay';
        if (n.delays >= MAX_DELAYS) {
          n = pushLine(n, { who: 'scene', text: '（護理師聽見病人的聲音，立即呼叫支援，推來監測儀器。本次由他人啟動求助。）', ref: 'escalated' });
          outcome = 'escalated';
          after = 'end';
        }
      }
    } else if (node.kind === 'pool') {
      after = 'stay';
      if (node.stage === 'focus' && sc.cue && picksIn(n, node.id) >= sc.cue.afterPicks && !n.cueShown) {
        n = showCue(n);
      }
    } else if (node.stage === 'close') {
      outcome = 'completed';
      after = 'end';
    }

    // 回答出現急性危險徵象：進入安全分支
    if (r.urgent) {
      n = enterStage(n, 'safety', a.t);
      events.push({ stepId: 'safety', kind: 'system', code: 'red-flag', message: '病人出現急性危險徵象' });
    }

    if (after === 'end') n = { ...n, endOutcome: outcome };
    if (guided) return { state: { ...n, pending: after }, events };
    return { state: apply(n, after, a.t), events };
  };
}

/* ------------------------------------------------------------------ */
/* 形成性回顧                                                            */
/* ------------------------------------------------------------------ */

export interface JudgmentResult {
  j: KeyJudgment;
  /** 2：做到；1：部分做到或順序可再提早；0：未做到 */
  score: 0 | 1 | 2;
  /** 已問，但排在低相關問題之後 */
  lateAfter: ScenarioOption | null;
  at: number | null;
}

const optionById = (sc: ClinicScenario, id: string) => {
  for (const n of sc.nodes) {
    const o = n.options.find((x) => x.id === id);
    if (o) return o;
  }
  return null;
};

export function evaluateFlow(sc: ClinicScenario, s: FlowState) {
  const order = s.picks.map((p) => p.optionId);
  const pickOf = (id: string) => s.picks.find((p) => p.optionId === id) ?? null;
  const judgments = sc.judgments.filter((j) => j.paths.includes(s.path));

  const results: JudgmentResult[] = judgments.map((j) => {
    const hit = j.anyOf.map(pickOf).find(Boolean) ?? null;
    const partial = (j.partialOf ?? []).some((id) => order.includes(id));
    const bad = (j.noneOf ?? []).some((id) => order.includes(id));
    let score: 0 | 1 | 2 = hit ? 2 : partial ? 1 : 0;
    let lateAfter: ScenarioOption | null = null;
    if (hit && j.before) {
      const idx = order.indexOf(hit.optionId);
      const earlier = j.before.find((b) => order.includes(b) && order.indexOf(b) < idx);
      if (earlier) {
        lateAfter = optionById(sc, earlier);
        score = 1;
      }
    }
    if (hit && j.firstTryIn) {
      const first = s.picks.find((p) => p.nodeId === j.firstTryIn);
      if (first && first.optionId !== hit.optionId) score = 1;
    }
    if (bad) score = Math.min(score, 1) as 0 | 1;
    return { j, score, lateAfter, at: hit?.t ?? null };
  });

  const score = results.reduce((n, r) => n + r.score, 0);
  const max = results.length * 2;
  return { results, score, max };
}

export interface ReviewSentences {
  good: string[];
  earlier: string[];
  nextTime: string[];
}

const quoted = (text: string) => text.replace(/^「|」$/g, '');

/** 回顧的三個問題：做得好的判斷、值得更早追問或應優先處理的線索、下次可以怎麼問 */
export function reviewSentences(sc: ClinicScenario, s: FlowState, outcome: Outcome | null, endReason: 'finished' | 'timeout', mode: string): ReviewSentences {
  const { results } = evaluateFlow(sc, s);
  const good: string[] = [];
  const earlier: string[] = [];
  const nextTime: string[] = [];

  const safeStop = s.path === 'urgent' && outcome === 'safety-stop';
  if (safeStop) {
    good.push('病人出現「現在還在跳、胸口很緊、快要昏倒」時，你暫停例行問診、立即求助並啟動緊急評估。這就是此分支的成功完成。');
  }

  const full = results.filter((r) => r.score === 2 && !(safeStop && r.j.firstTryIn));
  // 安全相關的判斷優先肯定
  for (const r of [...full.filter((r) => r.j.safety), ...full.filter((r) => !r.j.safety)]) {
    if (good.length >= 3) break;
    if (!good.some((g) => g.includes(r.j.good))) good.push(r.j.good);
  }

  if (endReason === 'timeout' && s.stageAt.close === undefined && s.path === 'stable') {
    earlier.push('時間到時還沒進入摘要。剩兩分鐘時，先補會影響安全或下一步判斷的缺口，最後一分鐘留給摘要。');
  }

  // 已問但排在低相關問題之後
  for (const r of results.filter((r) => r.lateAfter)) {
    earlier.push(`你有確認「${r.j.label.replace(/^篩檢：/, '')}」，但排在「${quoted(r.lateAfter!.text)}」之後。`);
    nextTime.push(`下次可把「${quoted(r.j.sayIt)}」放在問「${quoted(r.lateAfter!.text)}」之前，先確認會影響安全的線索。`);
  }
  // 未做到：安全相關優先
  const missed = results.filter((r) => r.score === 0 || (r.score === 1 && !r.lateAfter));
  for (const r of [...missed.filter((r) => r.j.safety), ...missed.filter((r) => !r.j.safety)]) {
    earlier.push(r.j.missing);
    if (nextTime.length < 3) nextTime.push(`下次可以這樣問：${r.j.sayIt}`);
  }
  // 病人核對摘要時才補充的資訊
  for (const [fact, src] of Object.entries(s.known)) {
    if (src === 'z_full') {
      const f = sc.facts.find((x) => x.id === fact);
      if (f) earlier.push(`「${f.label}」是病人在你請他核對摘要時才補充的，代表請病人核對很有用，也提醒這一項可以更早問到。`);
    }
  }
  if (mode === 'challenge' && s.path === 'stable') {
    const late = PACING.filter((p) => p.id !== 'opening' && s.stageAt[p.id] !== undefined && s.stageAt[p.id]! > p.to);
    if (late.length) earlier.push(`進入「${late.map((p) => p.label).join('」「')}」的時間比建議配速晚，可以練習在前面階段更快收斂。`);
  }

  if (!good.length) good.push('你完成了這次練習。下次試著先用開放式問題讓病人說，再依他的回答聚焦。');
  if (!earlier.length) earlier.push('這次的關鍵線索都在適當的時機問到了。可以試試 8 分鐘挑戰，或換另一條路徑練習。');
  if (!nextTime.length) nextTime.push('維持這次的順序：先開放式提問，依線索聚焦並及早篩檢危險徵象，最後摘要並請病人核對。');
  return { good: good.slice(0, 3), earlier: earlier.slice(0, 4), nextTime: nextTime.slice(0, 3) };
}
