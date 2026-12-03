import { useCallback, useState } from 'react';
import { navigate } from '../../../router';
import { HQShell } from '../components/Shell';
import { PatientAvatar } from '../components/PatientAvatar';
import { recordRun } from '../progress';
import { DemoBadge } from './DemoBadge';
import { evaluateFlow, reviewSentences } from './flow';
import { PACING, PACING_NOTE, TIME_TRADEOFFS, clock } from './pacing';
import { ScenarioReview } from './ScenarioReview';
import { MODE_TITLE, ScenarioSession, type ScenarioModeId, type ScenarioResult } from './ScenarioSession';
import { recordId } from './scenarios';
import type { ClinicScenario, PathId } from './scenarioTypes';

const MODES: { id: ScenarioModeId; desc: string; tags: string[]; color: string }[] = [
  { id: 'guided', desc: '顯示階段目標與建議配速。先想一句問法再選擇，選擇後看理由；卡住時可自行展開提示。', tags: ['階段目標', '先想再選', '看理由', '不限時'], color: '#0d9488' },
  { id: 'independent', desc: '不顯示理由與階段目標，自己決定追問順序。不限時，結束後回顧。', tags: ['不限時', '結束後回顧'], color: '#2563eb' },
  { id: 'challenge', desc: '按下開始後 8 分鐘倒數，作答期間顯示剩餘時間。完成或時間到後產生一次回顧。', tags: ['8 分鐘倒數', '無即時理由', '結束後回顧'], color: '#ea580c' },
];

type PathChoice = PathId | 'random';
type Screen = { name: 'intro' } | { name: 'session'; mode: ScenarioModeId; path: PathId; key: number } | { name: 'review'; result: ScenarioResult };

/** 情境：閱讀本站任務 → 選擇模式與路徑 → 問診 → 回顧 → 重練 */
export function ScenarioApp({ sc }: { sc: ClinicScenario }) {
  const [screen, setScreen] = useState<Screen>({ name: 'intro' });
  const [mode, setMode] = useState<ScenarioModeId>('guided');
  const [pathChoice, setPathChoice] = useState<PathChoice>('stable');
  const back = () => navigate('/history/clinic');

  const start = (m: ScenarioModeId, p: PathChoice) => {
    const path: PathId = p === 'random' ? (Math.random() < 0.5 ? 'stable' : 'urgent') : p;
    setScreen({ name: 'session', mode: m, path, key: Date.now() });
    window.scrollTo(0, 0);
  };

  const onFinish = useCallback(
    (r: ScenarioResult) => {
      const ev = evaluateFlow(sc, r.state);
      const rv = reviewSentences(sc, r.state, r.outcome, r.endReason, r.mode);
      const p = sc.paths.find((x) => x.id === r.path)!;
      recordRun('case', recordId(sc.id, r.path), [{ activityId: recordId(sc.id, r.path), score: ev.score, max: ev.max, notes: [...rv.earlier.slice(0, 2), ...rv.nextTime.slice(0, 1)] }], {
        title: `${sc.title}｜${p.short}`,
        mode: r.mode,
        durationSec: r.durationSec,
        result: r.endReason === 'timeout' ? 'timeout' : (r.outcome ?? 'finished'),
        detail: r.state.picks.map((x) => `${clock(x.t)} ${x.optionId}`).join(' '),
      });
      setScreen({ name: 'review', result: r });
    },
    [sc],
  );

  if (screen.name === 'session') {
    return <ScenarioSession key={screen.key} sc={sc} path={screen.path} mode={screen.mode} onFinish={onFinish} onExit={() => setScreen({ name: 'intro' })} />;
  }
  if (screen.name === 'review') {
    const r = screen.result;
    return (
      <ScenarioReview
        sc={sc}
        result={r}
        onRetry={() => start(r.mode, r.path)}
        onSwitchPath={() => start(r.mode, r.path === 'stable' ? 'urgent' : 'stable')}
        onBack={back}
      />
    );
  }

  return (
    <HQShell crumbs={[{ label: 'HISTORY QUEST', to: '/history' }, { label: '03 虛擬病人診間', to: '/history/clinic' }, { label: '8 分鐘問診引導' }]}>
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <section className="rounded-[2rem] bg-white/90 p-5 shadow-sm ring-1 ring-blue-100 md:p-7">
          <p className="text-[12px] font-black tracking-[0.25em] text-blue-600">步驟 1｜先閱讀本站任務</p>
          <h1 className="mt-1 text-3xl font-black text-slate-800">{sc.title}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[12px] font-bold">
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-800">{sc.patient.setting}</span>
            <span className="rounded-full bg-blue-50 px-2.5 py-1 text-blue-800">{sc.station.minutes} 分鐘・純病史詢問</span>
            <DemoBadge />
          </div>
          <h2 className="mt-5 text-[12px] font-black tracking-widest text-slate-400">背景</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-slate-700">{sc.station.background}</p>
          <h2 className="mt-4 text-[12px] font-black tracking-widest text-slate-400">本站任務</h2>
          <ul className="mt-1 space-y-1.5">
            {sc.station.tasks.map((t) => (
              <li key={t} className="flex gap-2 text-[15px] leading-relaxed text-slate-700">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                {t}
              </li>
            ))}
          </ul>
          <p className="mt-4 rounded-2xl bg-slate-50 p-3 text-[12px] leading-relaxed text-slate-500">
            {sc.station.notes.join(' ')} {sc.sourceNote}
          </p>
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-4 rounded-[2rem] bg-white/90 p-5 shadow-sm ring-1 ring-orange-100">
            <PatientAvatar look={sc.patient} mood={sc.patient.baselineMood} size={104} />
            <div>
              <p className="text-lg font-black text-slate-800">
                {sc.patient.name}・{sc.patient.age} 歲
              </p>
              <p className="text-[13px] text-slate-500">{sc.patient.occupation}</p>
              <p className="mt-1 text-[12px] text-slate-500">虛構人物，僅供教學示範。</p>
            </div>
          </div>
          <PacingTable />
        </section>
      </div>

      <section className="mt-5 rounded-[2rem] bg-white/90 p-5 shadow-sm ring-1 ring-slate-100 md:p-6">
        <p className="text-[12px] font-black tracking-[0.25em] text-blue-600">步驟 2｜選擇練習模式</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`flex flex-col rounded-3xl p-4 text-left ring-2 transition ${mode === m.id ? 'bg-white shadow-md' : 'bg-slate-50 ring-transparent hover:bg-white'}`}
              style={mode === m.id ? { ['--tw-ring-color' as string]: m.color } : undefined}
            >
              <span className="text-lg font-black" style={{ color: m.color }}>
                {mode === m.id ? '● ' : '○ '}
                {MODE_TITLE[m.id]}
              </span>
              <span className="mt-1 flex-1 text-[13px] leading-relaxed text-slate-600">{m.desc}</span>
              <span className="mt-2 flex flex-wrap gap-1">
                {m.tags.map((t) => (
                  <span key={t} className="rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-slate-600 ring-1 ring-slate-200">
                    {t}
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>

        <p className="mt-6 text-[12px] font-black tracking-[0.25em] text-blue-600">步驟 3｜選擇練習路徑</p>
        <p className="mt-1 text-[13px] text-slate-500">同一位病人、同一個主訴、一致的病史，只差在看診當下的狀況。</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {[...sc.paths.map((p) => ({ id: p.id as PathChoice, label: p.label, desc: p.description })), { id: 'random' as PathChoice, label: '隨機（不先告知）', desc: '開始後才知道是哪一條路徑，比較接近真實考站。' }].map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={pathChoice === p.id}
              onClick={() => setPathChoice(p.id)}
              className={`rounded-3xl p-4 text-left ring-2 transition ${pathChoice === p.id ? 'bg-white shadow-md ring-blue-500' : 'bg-slate-50 ring-transparent hover:bg-white'}`}
            >
              <span className="block text-[15px] font-black text-slate-800">
                {pathChoice === p.id ? '● ' : '○ '}
                {p.label}
              </span>
              <span className="mt-1 block text-[13px] leading-relaxed text-slate-600">{p.desc}</span>
            </button>
          ))}
        </div>

        <button type="button" onClick={() => start(mode, pathChoice)} className="mt-6 w-full rounded-2xl bg-blue-600 py-3.5 text-base font-black text-white shadow-lg hover:bg-blue-700">
          {mode === 'challenge' ? '開始問診（8 分鐘倒數開始）' : `開始${MODE_TITLE[mode]}`}
        </button>
      </section>
    </HQShell>
  );
}

/** 8 分鐘建議配速與時間不足時的取捨 */
export function PacingTable() {
  return (
    <div className="rounded-[2rem] bg-white/90 p-5 shadow-sm ring-1 ring-slate-100">
      <p className="text-[14px] font-black text-slate-800">8 分鐘怎麼分配</p>
      <p className="text-[11px] font-bold text-amber-700">{PACING_NOTE}</p>
      <ol className="mt-2 space-y-1.5">
        {PACING.map((p) => (
          <li key={p.id} className="grid grid-cols-[5.5rem_1fr] gap-2 text-[13px] leading-snug">
            <span className="font-mono font-bold text-teal-700">
              {clock(p.from)}–{clock(p.to)}
            </span>
            <span className="text-slate-700">
              <b>{p.label}</b>｜{p.goal}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[13px] font-black text-slate-800">時間不足時的取捨</p>
      <ul className="mt-1 space-y-1">
        {TIME_TRADEOFFS.map((t) => (
          <li key={t} className="text-[12px] leading-relaxed text-slate-600">
            • {t}
          </li>
        ))}
      </ul>
    </div>
  );
}
