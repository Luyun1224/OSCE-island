/**
 * HISTORY QUEST 型別
 * 教材（SOP 單元）與互動練習（activities）；虛擬病人診間的情境型別見 clinic/scenarioTypes.ts。
 */

/* ------------------------------------------------------------------ */
/* 審核                                                                  */
/* ------------------------------------------------------------------ */

export type ReviewStatus = 'draft' | 'reviewed';

export interface ReviewMeta {
  status: ReviewStatus;
  reviewer?: string;
  reviewedAt?: string;
  note?: string;
}

/* ------------------------------------------------------------------ */
/* 虛擬病人外觀                                                           */
/* ------------------------------------------------------------------ */

export type Mood = 'neutral' | 'calm' | 'anxious' | 'worried' | 'confused' | 'upset' | 'relieved' | 'pained' | 'dizzy' | 'sad' | 'angry';

export interface PatientLook {
  name: string;
  age: number;
  sex: 'F' | 'M';
  hair: 'short' | 'long' | 'bun' | 'bald';
  hairColor: string;
  shirt: string;
  glasses?: boolean;
}

/* ------------------------------------------------------------------ */
/* 互動練習                                                               */
/* ------------------------------------------------------------------ */

/** best：適當；ok：可行但可再加強；poor：不適當 */
export type OptionQuality = 'best' | 'ok' | 'poor';

export interface ChoiceOption {
  id: string;
  text: string;
  quality: OptionQuality;
  feedback: string;
  /** 病人（SP）對此說法的回應 */
  reply?: string;
  replyMood?: Mood;
}

export interface ChoiceStep {
  id: string;
  /** 情境或任務說明 */
  prompt: string;
  /** 病人此刻說的話（可省略） */
  patientLine?: string;
  mood?: Mood;
  options: ChoiceOption[];
  /** 完成此步驟後顯示的觀念重點 */
  takeaway?: string;
}

export interface ChoiceActivity {
  kind: 'choice';
  id: string;
  title: string;
  intro: string;
  patient?: PatientLook;
  steps: ChoiceStep[];
}

export interface SortBin {
  id: string;
  label: string;
  hint?: string;
  color: string;
}

export interface SortCard {
  id: string;
  text: string;
  bin: string;
  explain: string;
}

export interface SortActivity {
  kind: 'sort';
  id: string;
  title: string;
  intro: string;
  bins: SortBin[];
  cards: SortCard[];
  /** 每回合抽題數（未設定則全部） */
  drawCount?: number;
}

export interface MultiPickOption {
  id: string;
  text: string;
  priority: 'high' | 'medium' | 'low';
  explain: string;
}

export interface MultiPickActivity {
  kind: 'multipick';
  id: string;
  title: string;
  intro: string;
  scenario: string;
  pick: number;
  options: MultiPickOption[];
  takeaway: string;
}

/** 彈性排序：rank 為可接受的階段範圍，A 排在 B 前面且 A.min > B.max 才算順序問題 */
export interface SequenceCard {
  id: string;
  text: string;
  rank: [number, number];
  note: string;
}

export interface SequenceActivity {
  kind: 'sequence';
  id: string;
  title: string;
  intro: string;
  cards: SequenceCard[];
  phases: string[];
  takeaway: string;
}

export interface ClueQuestion {
  id: string;
  text: string;
  answer: string;
  /** 取得的線索面向；leading / stacked / low-yield 不產生線索 */
  dimension?: string;
  clue?: string;
  flag?: 'leading' | 'stacked' | 'low-yield';
  explain: string;
}

export interface ClueActivity {
  kind: 'clue';
  id: string;
  title: string;
  intro: string;
  patient: PatientLook;
  complaint: string;
  budget: number;
  dimensions: { id: string; label: string; short: string }[];
  questions: ClueQuestion[];
  synthesis: string;
}

export interface SummaryFact {
  id: string;
  text: string;
  type: 'positive' | 'negative' | 'concern' | 'irrelevant' | 'incorrect';
  key: boolean;
  explain: string;
}

export interface SummaryActivity {
  kind: 'summary';
  id: string;
  title: string;
  intro: string;
  context: string;
  facts: SummaryFact[];
  closing: ChoiceStep;
}

export type Activity = ChoiceActivity | SortActivity | MultiPickActivity | SequenceActivity | ClueActivity | SummaryActivity;

export interface ActivityResult {
  activityId: string;
  score: number;
  max: number;
  /** 回饋重點（供報告與分析中心使用） */
  notes: string[];
}

/* ------------------------------------------------------------------ */
/* SOP 單元與遊戲                                                        */
/* ------------------------------------------------------------------ */

export interface Lesson {
  title: string;
  body: string;
  bullets?: string[];
  good?: string;
  bad?: string;
}

export interface SopUnit {
  id: string;
  order: number;
  title: string;
  englishTitle: string;
  icon: string;
  frameworks: string[];
  summary: string;
  lessons: Lesson[];
  takeaways: string[];
  activities: Activity[];
  review: ReviewMeta;
}

export interface LabGame {
  id: string;
  letter: string;
  title: string;
  englishTitle: string;
  icon: string;
  summary: string;
  /** 對應的 SOP 單元（建議重練） */
  relatedUnits: string[];
  activity: Activity;
  review: ReviewMeta;
}
