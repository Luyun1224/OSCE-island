import { useEffect, useMemo, useRef, useState } from 'react';
import { logPractice } from '../../../lib/practiceLog';
import { ConfirmDialog } from '../../training/components/Dialogs';
import { useInteractionEngine } from '../../training/interactionEngine';
import { getTrainingModes } from '../../training/modes';
import { MOOD_LABEL, PatientAvatar } from '../components/PatientAvatar';
import { QualityTag, shuffle } from '../components/Shell';
import { createFlowState, currentNode, buildSummary, getNode, makeFlowReducer, picksIn, visibleOptions, type FlowState, type Outcome } from './flow';
import { PACING, PACING_NOTE, STAGE_LABEL, clock, suggestedStage } from './pacing';
import type { ClinicScenario, DecisionNode, PathId, QuestionStyle, ScenarioOption } from './scenarioTypes';

export type ScenarioModeId = 'guided' | 'independent' | 'challenge';

export interface ScenarioResult {
  state: FlowState;
  path: PathId;
  mode: ScenarioModeId;
  durationSec: number;
  endReason: 'finished' | 'timeout';
  outcome: Outcome | null;
  drafts: Record<string, string>;
}

export const MODE_TITLE: Record<ScenarioModeId, string> = { guided: '引導練習', independent: '自主問診', challenge: '8 分鐘挑戰' };

export const STYLE_LABEL: Record<QuestionStyle, { label: string; cls: string }> = {
  open: { label: '開放式提問', cls: 'bg-sky-100 text-sky-800' },
  focused: { label: '依線索聚焦', cls: 'bg-violet-100 text-violet-800' },
  closed: { label: '封閉式確認', cls: 'bg-slate-200 text-slate-700' },
  action: { label: '安全行動', cls: 'bg-rose-100 text-rose-800' },
};

export function StyleTag({ style }: { style: QuestionStyle }) {
  const s = STYLE_LABEL[style];
  return <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${s.cls}`}>{s.label}</span>;
}

/** 8 分鐘問診引導：問診畫面 */
export function ScenarioSession({ sc, path, mode, onFinish, onExit }: { sc: ClinicScenario; path: PathId; mode: ScenarioModeId; onFinish: (r: ScenarioResult) => void; onExit: () => void }) {
  const guided = mode === 'guided';
  const config = getTrainingModes(sc.station.minutes)[mode];
  const reducer = useMemo(() => makeFlowReducer(sc, guided), [sc, guided]);
  const init = useMemo(() => () => createFlowState(sc, path), [sc, path]);
  const engine = useInteractionEngine(reducer, init, config);
  const { domain: s, elapsed, paused, finished } = engine.state;
  const node = currentNode(sc, s);
  const remaining = config.timeLimitSec !== null ? config.timeLimitSec - elapsed : null;
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [confirm, setConfirm] = useState<null | 'exit' | 'finish'>(null);
  const chat = useRef<HTMLDivElement>(null);

  // 每個決策點的選項順序在開始時隨機決定，避免「第一個就是答案」
  const order = useMemo(() => Object.fromEntries(sc.nodes.map((n) => [n.id, shuffle(n.options.map((o) => o.id))])), [sc]);

  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [s.lines.length]);

  useEffect(() => {
    logPractice({ island: 'history-taking', module: 'start', itemId: `${sc.id}-${path}`, itemTitle: `${sc.title}｜${sc.paths.find((p) => p.id === path)?.short}`, mode });
  }, [sc, path, mode]);

  // 流程結束（完成、安全中止、由他人求助）→ 結束計時
  useEffect(() => {
    if (s.outcome && !finished) engine.finish();
  }, [s.outcome, finished, engine]);

  // 只結算一次（完成或逾時）
  const reported = useRef(false);
  useEffect(() => {
    if (!finished || reported.current) return;
    reported.current = true;
    onFinish({ state: s, path, mode, durationSec: elapsed, endReason: finished, outcome: s.outcome ?? s.endOutcome, drafts });
  }, [finished, s, path, mode, elapsed, drafts, onFinish]);

  const t = () => Math.round(elapsed);
  const stage = node?.stage ?? 'close';
  const lastPatient = [...s.lines].reverse().find((l) => l.who !== 'doctor');
  const lastOption = s.pending && s.lastPick ? findOption(sc, s.lastPick) : null;
  const closeReachable = s.path === 'stable' && !['close', 'safety'].includes(stage);
  const suggest = suggestedStage(elapsed);

  return (
    <div className="flex h-full flex-col bg-gradient-to-br from-[#fdf6ec] via-[#fbfaf7] to-[#eaf6f4]">
      <header className="flex items-center gap-2 border-b border-white/70 bg-white/90 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] backdrop-blur md:px-5">
        <button type="button" onClick={() => setConfirm('exit')} className="rounded-full bg-slate-100 px-3 py-1.5 text-[12px] font-bold text-slate-600 hover:bg-slate-200">
          ← 離開
        </button>
        <p className="min-w-0 flex-1 truncate text-sm font-black text-slate-800">
          {sc.title} <span className="font-medium text-slate-400">・{MODE_TITLE[mode]}</span>
        </p>
        <span
          data-testid="clock"
          className={`rounded-xl px-3 py-1 font-mono text-sm font-bold tabular-nums ${remaining !== null && remaining <= 60 ? 'bg-rose-100 text-rose-700' : remaining !== null && remaining <= 120 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}
          aria-label={remaining !== null ? '剩餘時間' : '經過時間'}
        >
          {remaining !== null ? `剩 ${clock(remaining)}` : `⏱ ${clock(elapsed)}`}
        </span>
        {mode !== 'challenge' && (
          <button type="button" onClick={() => engine.setPaused(!paused)} className="hidden rounded-full bg-slate-100 px-3 py-1.5 text-[12px] font-bold text-slate-600 sm:block">
            {paused ? '▶ 繼續' : '⏸ 暫停'}
          </button>
        )}
        <button type="button" onClick={() => setConfirm('finish')} className="rounded-full bg-orange-500 px-3 py-1.5 text-[12px] font-bold text-white shadow hover:bg-orange-600">
          結束
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-6xl gap-3 p-3 md:p-4 lg:grid-cols-[1fr_1.15fr]">
          {/* 左上：配速、病人與對話 */}
          <section className="flex flex-col gap-3 lg:col-start-1 lg:row-start-1">
            <PacingBar stage={stage} mode={mode} elapsed={elapsed} />
            <div className="flex min-h-[16rem] flex-col rounded-3xl bg-white/90 p-3 shadow-sm ring-1 ring-orange-100 md:p-4">
              <div className="flex items-center gap-3">
                <PatientAvatar look={sc.patient} mood={s.mood} size={84} />
                <div className="min-w-0">
                  <p className="text-lg font-black text-slate-800">
                    {sc.patient.name}・{sc.patient.age} 歲
                  </p>
                  <p className="text-[12px] text-slate-500">{sc.patient.setting}</p>
                  <span className="mt-1 inline-block rounded-full bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700">情緒：{MOOD_LABEL[s.mood]}</span>
                </div>
              </div>
              <div ref={chat} className="mt-3 max-h-[30vh] min-h-[8rem] flex-1 space-y-2 overflow-y-auto rounded-2xl bg-[#f7f4ee] p-3 lg:max-h-[52vh]">
                <p className="text-center text-[12px] text-slate-400">{sc.openingLine}</p>
                {s.lines.map((l) =>
                  l.who === 'scene' ? (
                    <p key={l.id} className="rounded-xl bg-rose-50 px-3 py-2 text-center text-[13px] font-bold text-rose-800">
                      {l.text}
                    </p>
                  ) : (
                    <div key={l.id} className={`flex ${l.who === 'doctor' ? 'justify-end' : 'justify-start'}`}>
                      <p className={`max-w-[88%] rounded-2xl px-3 py-2 text-[14px] leading-relaxed ${l.who === 'doctor' ? 'rounded-tr-sm bg-teal-600 text-white' : 'rounded-tl-sm bg-white text-slate-700 ring-1 ring-slate-200'}`}>{l.text}</p>
                    </div>
                  ),
                )}
              </div>
            </div>
          </section>

          {/* 右：決策（手機版緊接在對話下方） */}
          <section className="space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
            {mode === 'challenge' && remaining !== null && remaining <= 120 && s.path === 'stable' && stage !== 'close' && (
              <p className="rounded-2xl bg-amber-50 px-4 py-3 text-[13px] leading-relaxed text-amber-900 ring-1 ring-amber-200">
                {remaining <= 60 ? '⏳ 最後一分鐘：開始收束，整理摘要並請病人核對。' : '⏳ 剩兩分鐘：優先補會影響安全或下一步判斷的缺口，延後低相關的背景問題。'}
              </p>
            )}
            {mode === 'challenge' && s.path === 'stable' && suggest.id !== stage && stage !== 'close' && elapsed > 30 && (
              <p className="rounded-2xl bg-white/80 px-4 py-2 text-[12px] text-slate-600 ring-1 ring-slate-200">依建議配速，此刻約在「{suggest.label}」。</p>
            )}

            {lastOption && s.pending ? (
              <FeedbackCard
                option={lastOption}
                guided={guided}
                draft={drafts[s.picks[s.picks.length - 1].nodeId]}
                pending={s.pending}
                isUrgentDelay={getNode(sc, s.picks[s.picks.length - 1].nodeId).kind === 'urgent' && !lastOption.safety}
                onContinue={() => engine.dispatch({ type: 'continue', t: t() })}
                text={s.lines.filter((l) => l.who === 'doctor').slice(-1)[0]?.text ?? lastOption.text}
                reply={s.lines.filter((l) => l.who !== 'doctor' && l.ref === lastOption.id).map((l) => l.text)}
                after={s.lines.filter((l) => l.who !== 'doctor' && l.ref !== lastOption.id && l.id > (s.lines.find((x) => x.ref === lastOption.id)?.id ?? 0)).map((l) => l.text)}
                endOutcome={s.endOutcome}
              />
            ) : node ? (
              <DecisionCard
                key={`${node.id}-${picksIn(s, node.id)}`}
                sc={sc}
                node={node}
                s={s}
                mode={mode}
                lastPatient={lastPatient?.text}
                order={order[node.id]}
                draft={drafts[node.id] ?? ''}
                setDraft={(v) => setDrafts((d) => ({ ...d, [node.id]: v }))}
                revealed={!guided || !!revealed[`${node.id}-${picksIn(s, node.id)}`]}
                reveal={() => setRevealed((r) => ({ ...r, [`${node.id}-${picksIn(s, node.id)}`]: true }))}
                onPick={(id) => engine.dispatch({ type: 'pick', optionId: id, t: t() })}
                onLeave={() => engine.dispatch({ type: 'leave', t: t() })}
              />
            ) : (
              <p className="rounded-3xl bg-white/90 p-5 text-center text-sm text-slate-500">正在整理回顧……</p>
            )}

            {closeReachable && !s.pending && (
              <button type="button" onClick={() => engine.dispatch({ type: 'jumpClose', t: t() })} className="w-full rounded-2xl bg-white/80 py-2 text-[12px] font-bold text-slate-500 ring-1 ring-slate-200 hover:bg-white">
                時間不夠了？直接進入摘要與收尾 →
              </button>
            )}
          </section>

          {/* 左下：摘要素材 */}
          {s.path === 'stable' && (
            <section className="lg:col-start-1 lg:row-start-2">
              <SummaryBoard sc={sc} s={s} guided={guided} />
            </section>
          )}
        </div>
      </div>

      {paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/80 backdrop-blur">
          <div className="text-center">
            <p className="text-2xl font-black text-slate-800">已暫停</p>
            <button type="button" onClick={() => engine.setPaused(false)} className="mt-4 rounded-xl bg-teal-600 px-6 py-2.5 text-sm font-bold text-white">
              ▶ 繼續問診
            </button>
          </div>
        </div>
      )}
      {confirm === 'exit' && <ConfirmDialog title="離開診間？" message="這次問診尚未結束，離開後不會保留紀錄。" confirmLabel="離開" danger onConfirm={onExit} onCancel={() => setConfirm(null)} />}
      {confirm === 'finish' && (
        <ConfirmDialog
          title="結束這次問診？"
          message="結束後會依你的選擇、提問順序與時間產生回顧。"
          confirmLabel="結束並查看回顧"
          onConfirm={() => {
            setConfirm(null);
            engine.finish();
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

function findOption(sc: ClinicScenario, id: string): ScenarioOption | null {
  for (const n of sc.nodes) {
    const o = n.options.find((x) => x.id === id);
    if (o) return o;
  }
  return null;
}

/** 建議配速：目前階段與時間範圍 */
function PacingBar({ stage, mode, elapsed }: { stage: string; mode: ScenarioModeId; elapsed: number }) {
  if (stage === 'safety') {
    return (
      <div className="rounded-3xl bg-rose-600 px-4 py-3 text-white shadow-sm">
        <p className="text-[11px] font-black tracking-widest text-rose-100">危險徵象</p>
        <p className="text-[14px] font-bold">安全優先：暫停例行問診，先求助與啟動評估。</p>
      </div>
    );
  }
  const cur = PACING.find((p) => p.id === stage);
  return (
    <div className="rounded-3xl bg-white/90 p-3 shadow-sm ring-1 ring-slate-100">
      <div className="flex gap-1">
        {PACING.map((p) => {
          const active = p.id === stage;
          const done = PACING.findIndex((x) => x.id === stage) > PACING.indexOf(p);
          return (
            <div key={p.id} className="flex-1" style={{ flexGrow: p.to - p.from }}>
              <div className={`h-2 rounded-full ${active ? 'bg-teal-600' : done ? 'bg-teal-300' : 'bg-slate-200'}`} />
              <p className={`mt-1 hidden truncate text-[10px] font-bold sm:block ${active ? 'text-teal-700' : 'text-slate-400'}`}>{p.label}</p>
            </div>
          );
        })}
      </div>
      {cur && (
        <div className="mt-2">
          <p className="text-[13px] font-black text-slate-800">
            {cur.label}
            {mode !== 'independent' && (
              <span className="ml-2 font-mono text-[12px] font-bold text-slate-400">
                建議 {clock(cur.from)}–{clock(cur.to)}
              </span>
            )}
          </p>
          {mode === 'guided' && <p className="text-[12px] leading-relaxed text-slate-600">階段目標：{cur.goal}</p>}
          {mode !== 'independent' && <p className="mt-0.5 text-[10px] text-slate-400">{PACING_NOTE}</p>}
          {mode === 'guided' && elapsed > cur.to + 60 && <p className="mt-1 text-[11px] text-amber-700">引導練習不限時；正式考站中，這個階段已超過建議時間。</p>}
        </div>
      )}
    </div>
  );
}

/** 決策卡：病人回答 → 學員選擇 */
function DecisionCard({
  node,
  s,
  mode,
  lastPatient,
  order,
  draft,
  setDraft,
  revealed,
  reveal,
  onPick,
  onLeave,
}: {
  sc: ClinicScenario;
  node: DecisionNode;
  s: FlowState;
  mode: ScenarioModeId;
  lastPatient?: string;
  order: string[];
  draft: string;
  setDraft: (v: string) => void;
  revealed: boolean;
  reveal: () => void;
  onPick: (id: string) => void;
  onLeave: () => void;
}) {
  const guided = mode === 'guided';
  const opts = visibleOptions(node, s).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const asked = picksIn(s, node.id);
  const canLeave = node.kind === 'pool' && asked >= (node.minPicks ?? 0);
  const urgent = node.kind === 'urgent';
  return (
    <div className={`rounded-3xl bg-white/95 p-4 shadow-sm ring-1 md:p-5 ${urgent ? 'ring-2 ring-rose-300' : 'ring-slate-100'}`}>
      {lastPatient && (
        <div className="rounded-2xl bg-orange-50 px-3 py-2 ring-1 ring-orange-100">
          <p className="text-[10px] font-black tracking-widest text-orange-600">病人回答</p>
          <p className="text-[14px] leading-relaxed text-slate-800">{lastPatient.startsWith('（') ? lastPatient : `「${lastPatient}」`}</p>
        </div>
      )}
      <p className="mt-3 text-[11px] font-black tracking-widest text-teal-700">你的選擇｜{STAGE_LABEL[node.stage]}</p>
      <p className="mt-0.5 text-[15px] font-bold leading-relaxed text-slate-800">{node.prompt}</p>
      {node.kind === 'pool' && (
        <p className="mt-1 text-[12px] text-slate-500">
          已追問 {asked} 題{node.minPicks && asked < node.minPicks ? `，至少再問 ${node.minPicks - asked} 題才能進入下一階段` : ''}。順序沒有唯一答案，重點是先問會改變判斷的。
        </p>
      )}

      {guided && !revealed ? (
        <div className="mt-3 rounded-2xl bg-teal-50 p-3 ring-1 ring-teal-100">
          <label className="text-[12px] font-bold text-teal-900" htmlFor={`draft-${node.id}`}>
            先想一句你會怎麼說（可以打下來，也可以只在心裡想）
          </label>
          <textarea
            id={`draft-${node.id}`}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            className="mt-1.5 w-full resize-none rounded-xl border border-teal-200 bg-white px-3 py-2 text-[14px] text-slate-800 outline-none focus:ring-2 focus:ring-teal-300"
            placeholder="例如：「……」"
          />
          <button type="button" onClick={reveal} className="mt-2 w-full rounded-xl bg-teal-600 py-2 text-sm font-bold text-white shadow hover:bg-teal-700">
            我想好了，看選項
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          {opts.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => onPick(o.id)}
              className={`w-full rounded-2xl px-3 py-2.5 text-left text-[14px] leading-relaxed shadow-sm ring-1 transition active:scale-[0.99] ${urgent ? 'bg-white ring-rose-200 hover:bg-rose-50' : 'bg-white ring-slate-200 hover:bg-teal-50 hover:ring-teal-300'}`}
            >
              {o.text.replace('{summary}', '（摘要）')}
            </button>
          ))}
        </div>
      )}
      {canLeave && (
        <button type="button" onClick={onLeave} className="mt-2 w-full rounded-2xl bg-slate-800 py-2.5 text-sm font-bold text-white hover:bg-slate-700">
          問夠了，進入下一階段 →
        </button>
      )}

      {mode !== 'challenge' && (
        <details className="mt-3 rounded-2xl bg-slate-50 px-3 py-2 text-[13px] text-slate-700">
          <summary className="cursor-pointer select-none font-bold text-slate-500">卡住了？展開提示</summary>
          <p className="mt-1 leading-relaxed">{node.hint}</p>
          {guided && (
            <p className="mt-1.5 leading-relaxed">
              <StyleTag style={node.modelLine.style} /> 可以這樣說：{node.modelLine.text}
            </p>
          )}
        </details>
      )}
    </div>
  );
}

/** 選擇後：為什麼此刻值得問 → 答案不同會怎麼調整（引導練習） */
function FeedbackCard({
  option,
  text,
  reply,
  after,
  draft,
  pending,
  isUrgentDelay,
  endOutcome,
  onContinue,
}: {
  option: ScenarioOption;
  text: string;
  reply: string[];
  after: string[];
  guided: boolean;
  draft?: string;
  pending: string;
  isUrgentDelay: boolean;
  endOutcome: Outcome | null;
  onContinue: () => void;
}) {
  const label = pending === 'end' ? (endOutcome === 'safety-stop' ? '進入安全回顧 →' : '查看回顧 →') : isUrgentDelay ? '重新決定 →' : pending === 'stay' ? '繼續追問 →' : '繼續 →';
  return (
    <div className="rounded-3xl bg-white/95 p-4 shadow-sm ring-1 ring-slate-100 md:p-5">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="text-[11px] font-black tracking-widest text-teal-700">你的選擇</p>
        <QualityTag q={option.quality} />
        <StyleTag style={option.style} />
      </div>
      <p className="mt-1 rounded-2xl bg-teal-600 px-3 py-2 text-[14px] leading-relaxed text-white">{text}</p>
      {draft?.trim() && (
        <p className="mt-2 rounded-2xl bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
          你先想的問法：「{draft.trim().replace(/^「|」$/g, '')}」
        </p>
      )}
      {[...reply, ...after].map((r, i) => (
        <div key={i} className="mt-2 rounded-2xl bg-orange-50 px-3 py-2 ring-1 ring-orange-100">
          <p className="text-[10px] font-black tracking-widest text-orange-600">{i < reply.length ? '病人回答' : '病人接著說'}</p>
          <p className="text-[14px] leading-relaxed text-slate-800">{r.startsWith('（') ? r : `「${r}」`}</p>
        </div>
      ))}
      <div className="mt-3 rounded-2xl bg-emerald-50 px-3 py-2 ring-1 ring-emerald-100">
        <p className="text-[11px] font-black tracking-widest text-emerald-700">{option.quality === 'best' ? '為什麼此刻值得問' : '為什麼此刻不是最好的選擇'}</p>
        <p className="text-[14px] leading-relaxed text-slate-800">{option.why}</p>
      </div>
      {option.ifDifferent && (
        <div className="mt-2 rounded-2xl bg-sky-50 px-3 py-2 ring-1 ring-sky-100">
          <p className="text-[11px] font-black tracking-widest text-sky-700">答案不同會怎麼調整</p>
          <p className="text-[14px] leading-relaxed text-slate-800">{option.ifDifferent}</p>
        </div>
      )}
      <button type="button" onClick={onContinue} className="mt-3 w-full rounded-2xl bg-teal-600 py-2.5 text-sm font-bold text-white shadow hover:bg-teal-700">
        {label}
      </button>
    </div>
  );
}

/** 摘要板：病人說出的資訊可直接用於摘要，未取得者標示「尚未確認」 */
function SummaryBoard({ sc, s, guided }: { sc: ClinicScenario; s: FlowState; guided: boolean }) {
  const { usable, unconfirmed } = buildSummary(sc, s);
  return (
    <div className="rounded-3xl bg-white/90 p-3 shadow-sm ring-1 ring-slate-100 md:p-4">
      <p className="text-[12px] font-black text-slate-700">📋 摘要素材</p>
      {usable.length === 0 ? (
        <p className="mt-1 text-[12px] text-slate-400">還沒有取得資訊。</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {usable.map((f) => (
            <li key={f.id} className="text-[12px] leading-snug text-slate-700">
              <span className={`mr-1 inline-block rounded px-1 text-[10px] font-black ${f.kind === 'negative' ? 'bg-sky-100 text-sky-800' : f.kind === 'concern' ? 'bg-orange-100 text-orange-800' : f.kind === 'context' ? 'bg-slate-100 text-slate-600' : 'bg-rose-100 text-rose-800'}`}>
                {f.kind === 'negative' ? '陰性' : f.kind === 'concern' ? '擔心' : f.kind === 'context' ? '背景' : '陽性'}
              </span>
              {f.label}
              {s.known[f.id] === 'patient' && <span className="ml-1 text-[10px] text-slate-400">（病人主動說）</span>}
            </li>
          ))}
        </ul>
      )}
      {guided && unconfirmed.length > 0 && (
        <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
          尚未確認：{unconfirmed.length} 項關鍵資訊。摘要時，尚未確認的內容不能說成已知。
        </p>
      )}
    </div>
  );
}
