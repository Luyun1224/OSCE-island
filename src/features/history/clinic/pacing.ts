import type { StageId } from './scenarioTypes';

/**
 * 純病史詢問站的建議配速（教學範例，依考站指示與病人狀況調整）
 */
export interface PacingStage {
  id: Exclude<StageId, 'safety'>;
  from: number;
  to: number;
  label: string;
  goal: string;
}

export const PACING_NOTE = '教學範例，依考站指示與病人狀況調整';

export const PACING: PacingStage[] = [
  { id: 'opening', from: 0, to: 30, label: '開場', goal: '自我介紹、確認身分、說明目的並取得同意。' },
  { id: 'cc', from: 30, to: 90, label: '聽主訴', goal: '用開放式問題讓病人說，再確認最困擾的症狀與發作時間。' },
  { id: 'focus', from: 90, to: 270, label: '聚焦追問', goal: '根據病人的回答釐清症狀型態、時間軸、誘因與伴隨症狀，及早篩檢與主訴相關的危險徵象。' },
  { id: 'background', from: 270, to: 360, label: '補相關病史', goal: '依線索選問過去病史、用藥、過敏、家族史或生活背景。' },
  { id: 'concern', from: 360, to: 420, label: '確認病人最在意的事', goal: '病人若更早主動表達擔憂，就在當下回應。' },
  { id: 'close', from: 420, to: 480, label: '摘要與收尾', goal: '整理主訴、時間軸和已確認的關鍵陽性與陰性資訊，請病人核對及補充，依考站任務交代下一步。' },
];

/** 時間不足時的取捨 */
export const TIME_TRADEOFFS = [
  '剩兩分鐘時，優先補會影響安全或下一步判斷的缺口，延後低相關的背景問題。',
  '最後一分鐘練習收束及摘要。',
  '若考站另要求病情說明，提早收束病史詢問，留出說明時間。',
  '任何時點發現急性危險徵象，都應優先求助與啟動評估。',
];

export const stageOf = (id: StageId) => PACING.find((p) => p.id === id) ?? null;

/** 依經過秒數，建議此刻所在的階段 */
export const suggestedStage = (elapsed: number) => PACING.find((p) => elapsed < p.to) ?? PACING[PACING.length - 1];

export const STAGE_LABEL: Record<StageId, string> = {
  opening: '開場',
  cc: '聽主訴',
  focus: '聚焦追問',
  background: '補相關病史',
  concern: '確認病人最在意的事',
  close: '摘要與收尾',
  safety: '危險徵象：安全優先',
};

export const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
