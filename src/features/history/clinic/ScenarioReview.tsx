import { FormativeNote, HQShell, PrimaryButton, QualityTag } from '../components/Shell';
import { buildSummary, evaluateFlow, getNode, reviewSentences } from './flow';
import { PACING, PACING_NOTE, STAGE_LABEL, clock } from './pacing';
import { MODE_TITLE, StyleTag, type ScenarioResult } from './ScenarioSession';
import type { ClinicScenario } from './scenarioTypes';
import { DemoBadge } from './DemoBadge';

const OUTCOME_TEXT = {
  completed: '完成問診',
  'safety-stop': '安全中止：成功完成危險徵象分支',
  escalated: '由他人啟動求助',
} as const;

/** 回顧：依實際選擇、提問順序與時間產生形成性回饋 */
export function ScenarioReview({ sc, result, onRetry, onSwitchPath, onBack }: { sc: ClinicScenario; result: ScenarioResult; onRetry: () => void; onSwitchPath: () => void; onBack: () => void }) {
  const { state: s, mode, durationSec, endReason, outcome, drafts } = result;
  const path = sc.paths.find((p) => p.id === result.path)!;
  const other = sc.paths.find((p) => p.id !== result.path)!;
  const ev = evaluateFlow(sc, s);
  const rv = reviewSentences(sc, s, outcome, endReason, mode);
  const summary = buildSummary(sc, s);
  const safeStop = outcome === 'safety-stop';
  const status = endReason === 'timeout' ? '時間到' : outcome ? OUTCOME_TEXT[outcome] : '提前結束';

  return (
    <HQShell crumbs={[{ label: 'HISTORY QUEST', to: '/history' }, { label: '03 虛擬病人診間', to: '/history/clinic' }, { label: '回顧' }]}>
      <header className={`rounded-[2rem] p-6 text-white shadow-glass md:p-8 ${safeStop ? 'bg-gradient-to-br from-rose-700 to-orange-500' : 'bg-gradient-to-br from-[#0f3b3a] to-[#0e7490]'}`}>
        <p className="text-[12px] font-black tracking-[0.25em] text-white/70">{safeStop ? '安全回顧' : '問診回顧'}・形成性回饋</p>
        <h1 className="mt-1 text-2xl font-black md:text-3xl">
          {sc.title}｜{path.short}
        </h1>
        <p className="mt-1 text-[13px] text-white/80">
          {MODE_TITLE[mode]}・用時 {clock(durationSec)}・{status}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <DemoBadge dark />
          <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-bold">
            關鍵判斷 {ev.results.filter((r) => r.score === 2).length}／{ev.results.length} 項做到
          </span>
        </div>
      </header>

      <section className="mt-5 grid gap-4 md:grid-cols-3">
        <ReviewCard tone="emerald" title="你哪個判斷做得好？" items={rv.good} />
        <ReviewCard tone="amber" title={safeStop ? '哪個線索應優先處理？' : '哪個線索值得更早追問或應優先處理？'} items={rv.earlier} />
        <ReviewCard tone="sky" title="下次可以怎麼問？" items={rv.nextTime} />
      </section>

      {s.path === 'stable' && (
        <section className="mt-4 rounded-3xl bg-white/90 p-5 shadow-sm ring-1 ring-slate-100">
          <h2 className="text-lg font-black text-slate-800">摘要素材</h2>
          <p className="text-[12px] text-slate-500">病人主動說出的資訊可以直接放進摘要；沒有問到的關鍵資訊標示「尚未確認」。</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <ul className="space-y-1">
              {summary.usable.map((f) => (
                <li key={f.id} className="text-[13px] text-slate-700">
                  ✓ {f.label}
                  {s.known[f.id] === 'patient' && <span className="ml-1 text-[11px] text-slate-400">（病人主動說）</span>}
                  {s.known[f.id] === 'z_full' && <span className="ml-1 text-[11px] text-amber-700">（核對摘要時病人補充）</span>}
                </li>
              ))}
            </ul>
            <ul className="space-y-1">
              {summary.unconfirmed.map((f) => (
                <li key={f.id} className="text-[13px] text-slate-500">
                  <span className="mr-1 rounded bg-slate-100 px-1.5 text-[11px] font-black text-slate-500">尚未確認</span>
                  {f.pendingLabel ?? f.label}
                </li>
              ))}
              {summary.unconfirmed.length === 0 && <li className="text-[13px] text-emerald-700">關鍵資訊都已確認。</li>}
            </ul>
          </div>
        </section>
      )}

      <section className="mt-4 rounded-3xl bg-white/90 p-5 shadow-sm ring-1 ring-slate-100">
        <h2 className="text-lg font-black text-slate-800">提問順序與時間</h2>
        <p className="text-[12px] text-slate-500">允許多種合理的追問順序；重點是會影響安全的線索有沒有及早確認。</p>
        <ol className="mt-3 space-y-2">
          {s.picks.map((p, i) => {
            const node = getNode(sc, p.nodeId);
            const o = node.options.find((x) => x.id === p.optionId)!;
            return (
              <li key={i} className="rounded-2xl bg-slate-50 p-3">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="font-mono font-bold text-slate-400">{clock(p.t)}</span>
                  <span className="font-bold text-slate-500">{STAGE_LABEL[p.stage]}</span>
                  <QualityTag q={o.quality} />
                  <StyleTag style={o.style} />
                </div>
                <p className="mt-1 text-[14px] leading-relaxed text-slate-800">{o.text.replace('{summary}', '（摘要）')}</p>
                {drafts[p.nodeId] && i === s.picks.findIndex((x) => x.nodeId === p.nodeId) && <p className="mt-1 text-[12px] text-slate-500">你先想的問法：「{drafts[p.nodeId].trim()}」</p>}
                <p className="mt-1 text-[12px] leading-relaxed text-slate-600">💡 {o.why}</p>
              </li>
            );
          })}
        </ol>
        {s.path === 'stable' && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[22rem] text-[13px]">
              <thead>
                <tr className="text-left text-[11px] text-slate-400">
                  <th className="py-1 font-medium">階段</th>
                  <th className="font-medium">建議開始</th>
                  <th className="font-medium">你的開始時間</th>
                </tr>
              </thead>
              <tbody>
                {PACING.map((p) => {
                  const at = s.stageAt[p.id];
                  const late = mode === 'challenge' && at !== undefined && at > p.to;
                  return (
                    <tr key={p.id} className="border-t border-slate-100">
                      <td className="py-1.5 font-bold text-slate-700">{p.label}</td>
                      <td className="font-mono text-slate-500">{clock(p.from)}</td>
                      <td className={`font-mono ${late ? 'font-bold text-amber-700' : 'text-slate-700'}`}>{at === undefined ? '未進入' : clock(at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-1 text-[11px] text-slate-400">
              建議配速為{PACING_NOTE}。{mode !== 'challenge' && '引導練習與自主問診不限時，時間僅供參考。'}
            </p>
          </div>
        )}
      </section>

      <section className="mt-4 rounded-3xl bg-white/90 p-5 shadow-sm ring-1 ring-slate-100">
        <h2 className="text-lg font-black text-slate-800">關鍵判斷</h2>
        <ul className="mt-2 grid gap-2 md:grid-cols-2">
          {ev.results.map((r) => (
            <li key={r.j.id} className="flex items-start gap-2 text-[13px] text-slate-700">
              <span className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${r.score === 2 ? 'bg-emerald-100 text-emerald-800' : r.score === 1 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'}`}>
                {r.score === 2 ? '做到' : r.score === 1 ? (r.lateAfter ? '可更早' : '部分') : '未做到'}
              </span>
              {r.j.label}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-5 flex flex-wrap gap-2">
        <PrimaryButton onClick={onRetry}>↻ 重練這條路徑</PrimaryButton>
        <PrimaryButton tone="orange" onClick={onSwitchPath}>
          換{other.label.split('：')[0]}：{other.short} →
        </PrimaryButton>
        <PrimaryButton tone="ghost" onClick={onBack}>
          回到診間
        </PrimaryButton>
      </div>
      <div className="mt-3 space-y-1">
        <FormativeNote />
        <p className="text-[11px] text-slate-400">{sc.sourceNote}</p>
      </div>
    </HQShell>
  );
}

function ReviewCard({ tone, title, items }: { tone: 'emerald' | 'amber' | 'sky'; title: string; items: string[] }) {
  const cls = { emerald: 'bg-emerald-50 ring-emerald-200 text-emerald-900', amber: 'bg-amber-50 ring-amber-200 text-amber-900', sky: 'bg-sky-50 ring-sky-200 text-sky-900' }[tone];
  return (
    <div className={`rounded-3xl p-5 ring-1 ${cls}`}>
      <h2 className="text-[15px] font-black">{title}</h2>
      <ul className="mt-2 space-y-2">
        {items.map((t, i) => (
          <li key={i} className="text-[14px] leading-relaxed text-slate-800">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
