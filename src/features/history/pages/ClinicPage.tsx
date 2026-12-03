import { navigate } from '../../../router';
import { HQShell, ScoreBar } from '../components/Shell';
import { PatientAvatar } from '../components/PatientAvatar';
import { DemoBadge } from '../clinic/DemoBadge';
import { PacingTable } from '../clinic/ScenarioApp';
import { MAIN_SCENARIO, recordId } from '../clinic/scenarios';
import { getBest, useProgress } from '../progress';

/** 03 虛擬病人診間：主要入口為「開始 8 分鐘問診引導」 */
export function ClinicPage({ fromLegacy }: { fromLegacy?: boolean }) {
  const { progress } = useProgress();
  const sc = MAIN_SCENARIO;
  const go = () => navigate(`/history/clinic/${sc.id}`);

  return (
    <HQShell crumbs={[{ label: 'HISTORY QUEST', to: '/history' }, { label: '03 虛擬病人診間' }]}>
      {fromLegacy && (
        <p role="status" className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-[13px] text-amber-900 ring-1 ring-amber-200">
          你開啟的是已下架的舊版診間練習，已為你導回診間首頁。過去的練習紀錄仍可在「04 問診能力分析中心」查看。
        </p>
      )}
      <header className="rounded-[2rem] bg-gradient-to-br from-blue-700 to-sky-500 p-6 text-white shadow-glass md:p-8">
        <p className="text-[12px] font-black tracking-[0.25em] text-sky-100">03｜VIRTUAL PATIENT CLINIC</p>
        <h1 className="mt-1 text-3xl font-black">虛擬病人診間</h1>
        <p className="mt-2 max-w-2xl text-[14px] leading-relaxed text-sky-50">
          在 8 分鐘內完成有重點的病史詢問。每一步練習三個判斷：現在該先問什麼、為什麼先問、病人的回答如何改變下一步。
        </p>
        <button type="button" onClick={go} className="mt-5 w-full rounded-2xl bg-white px-6 py-3.5 text-base font-black text-blue-700 shadow-lg hover:bg-sky-50 sm:w-auto">
          開始 8 分鐘問診引導 →
        </button>
      </header>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <article className="flex flex-col rounded-3xl bg-white/90 p-5 shadow-sm ring-1 ring-slate-100">
          <div className="flex items-start gap-3">
            <PatientAvatar look={sc.patient} mood={sc.patient.baselineMood} size={88} />
            <div className="min-w-0">
              <p className="text-[11px] font-black tracking-widest text-blue-600">示範情境</p>
              <h2 className="text-xl font-black text-slate-800">{sc.title}</h2>
              <p className="text-[13px] text-slate-500">
                {sc.patient.setting}・{sc.station.minutes} 分鐘・純病史詢問
              </p>
              <div className="mt-1">
                <DemoBadge />
              </div>
            </div>
          </div>
          <p className="mt-3 text-[14px] leading-relaxed text-slate-600">{sc.station.background}</p>
          <div className="mt-3 space-y-3">
            {sc.paths.map((p) => {
              const best = getBest('case', recordId(sc.id, p.id), progress);
              return (
                <div key={p.id} className="rounded-2xl bg-slate-50 p-3">
                  <p className="text-[14px] font-black text-slate-800">{p.label}</p>
                  <p className="text-[12px] leading-relaxed text-slate-600">{p.description}</p>
                  {best && (
                    <div className="mt-2">
                      <p className="mb-0.5 text-[11px] text-slate-400">最佳回顧：關鍵判斷（{best.attempts} 次練習）</p>
                      <ScoreBar score={best.score} max={best.max} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-[12px] text-slate-500">三種模式：引導練習、自主問診、8 分鐘挑戰。開始前會先請你閱讀本站任務。</p>
          <button type="button" onClick={go} className="mt-4 rounded-2xl bg-blue-600 py-2.5 text-sm font-bold text-white shadow hover:bg-blue-700">
            閱讀本站任務並開始 →
          </button>
        </article>
        <PacingTable />
      </div>

      <p className="mt-6 text-center text-[12px] text-slate-400">{sc.sourceNote}回顧為形成性回饋，用於自我學習，不等同正式 OSCE 考官評分。</p>
    </HQShell>
  );
}
