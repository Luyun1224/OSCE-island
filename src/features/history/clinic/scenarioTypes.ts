import type { Mood, OptionQuality, PatientLook, ReviewMeta } from '../types';

/**
 * 8 分鐘問診引導：情境資料型別
 * 以「決策點」串起問診：病人回答 → 學員選擇 → 為什麼此刻值得問 → 答案不同會怎麼調整。
 * 新增情境只需新增一份 ClinicScenario，不需要改流程引擎。
 */

/** stable：症狀已緩解；urgent：症狀仍在且出現危險徵象 */
export type PathId = 'stable' | 'urgent';

/** 問診階段（safety 為危險徵象分支，不在建議配速內） */
export type StageId = 'opening' | 'cc' | 'focus' | 'background' | 'concern' | 'close' | 'safety';

/** open：開放式；focused：依線索聚焦；closed：封閉式確認；action：行動 */
export type QuestionStyle = 'open' | 'focused' | 'closed' | 'action';

/** 摘要可使用的資訊 */
export interface ScenarioFact {
  id: string;
  /** 摘要用的短句 */
  label: string;
  /** 摘要中的關鍵陽性／陰性資訊（未取得時標示「尚未確認」） */
  key?: boolean;
  /** 未取得時在摘要顯示的說法（「尚未確認」的項目） */
  pendingLabel?: string;
  kind: 'positive' | 'negative' | 'context' | 'concern';
}

export interface PathVariant {
  reply: string;
  mood?: Mood;
  reveals?: string[];
  /** 這個回答出現急性危險徵象 */
  urgent?: boolean;
}

export interface ScenarioOption {
  id: string;
  /** 可以直接說出口的一句話 */
  text: string;
  style: QuestionStyle;
  quality: OptionQuality;
  /** 1：安全／高優先；2：釐清型態與相關病史；3：可延後 */
  priority?: 1 | 2 | 3;
  reply: string;
  mood?: Mood;
  reveals?: string[];
  /** 不同路徑的病人回答 */
  byPath?: Partial<Record<PathId, PathVariant>>;
  /** 若某項資訊尚未取得，病人改用這個回答（例如請病人核對時主動補充） */
  altReply?: { ifMissing: string; reply: string; reveals: string[] };
  /** 為什麼此刻值得問（或為什麼不是現在） */
  why: string;
  /** 病人的答案不同時，下一步怎麼調整 */
  ifDifferent?: string;
  /** 適當的安全中止行動：選擇後進入安全回顧 */
  safety?: boolean;
  /** 已取得這些資訊就不再顯示（避免重複問） */
  hideIfKnown?: string[];
  /** 需先取得這些資訊才顯示 */
  showIfKnown?: string[];
}

export interface DecisionNode {
  id: string;
  stage: StageId;
  /** single：選一次即往下；pool：可依序追問多題；urgent：做出安全行動前不會往下 */
  kind: 'single' | 'pool' | 'urgent';
  /** 決策任務 */
  prompt: string;
  /** 卡住時可展開的提示 */
  hint: string;
  /** 示範一句可以直接說出口的問法 */
  modelLine: { style: QuestionStyle; text: string };
  options: ScenarioOption[];
  /** pool：至少問幾題才能進入下一階段 */
  minPicks?: number;
  /** pool：問滿幾題自動進入下一階段 */
  maxPicks?: number;
  /** 插入式節點：病人主動說的話 */
  patientLine?: string;
  patientMood?: Mood;
  patientReveals?: string[];
}

/** 形成性回饋的關鍵判斷 */
export interface KeyJudgment {
  id: string;
  label: string;
  paths: PathId[];
  /** 選過任一選項即達成 */
  anyOf: string[];
  /** 選過任一選項視為部分達成 */
  partialOf?: string[];
  /** 選過任一選項即未達成（例如過早安撫） */
  noneOf?: string[];
  /** 安全相關：未做到時優先提醒 */
  safety?: boolean;
  /** 應排在這些低相關問題之前 */
  before?: string[];
  /** 要在同一決策點第一次就做到才算完全達成 */
  firstTryIn?: string;
  good: string;
  missing: string;
  /** 下次可以怎麼問 */
  sayIt: string;
}

export interface ScenarioPath {
  id: PathId;
  label: string;
  short: string;
  description: string;
  nodes: string[];
}

export interface ClinicScenario {
  id: string;
  title: string;
  complaint: string;
  version: string;
  /** 情境來源聲明 */
  sourceNote: string;
  review: ReviewMeta;
  patient: PatientLook & { fullName: string; occupation: string; setting: string; baselineMood: Mood };
  station: { minutes: number; background: string; tasks: string[]; notes: string[] };
  openingLine: string;
  facts: ScenarioFact[];
  nodes: DecisionNode[];
  /** 插入式節點：病人主動表達擔憂（focus 階段問滿 cueAfter 題或離開 focus 時出現） */
  cue?: { nodeId: string; afterPicks: number; skipIfKnown: string[] };
  paths: ScenarioPath[];
  judgments: KeyJudgment[];
  pending: string[];
}
