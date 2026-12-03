import type { ClinicScenario, PathId } from '../scenarioTypes';
import { PALPITATIONS } from './palpitations';

/** 虛擬病人診間情境清單 */
export const SCENARIOS: ClinicScenario[] = [PALPITATIONS];
export const getScenario = (id: string) => SCENARIOS.find((s) => s.id === id) ?? null;

/** 主要入口：開始 8 分鐘問診引導 */
export const MAIN_SCENARIO = PALPITATIONS;

/** 學習紀錄代碼：每條路徑分開記錄 */
export const recordId = (scenarioId: string, path: PathId) => `${scenarioId}-${path}`;

/** 所有可記錄的情境路徑（供分析中心列出） */
export const SCENARIO_RECORDS = SCENARIOS.flatMap((s) =>
  s.paths.map((p) => ({ id: recordId(s.id, p.id), scenario: s, path: p, title: `${s.title}｜${p.short}` })),
);

/** 已下架的舊版案例：保留代碼只為了讀取既有紀錄，不含任何案例內容 */
export const LEGACY_LABEL = '舊版診間練習';
const LEGACY_IDS = ['case-001'];
export const isLegacyCase = (id: string) => LEGACY_IDS.includes(id);
export const LEGACY_RECORD_IDS = LEGACY_IDS;

/** 練習紀錄顯示名稱：新情境顯示情境名稱，其他（下架案例）一律顯示「舊版診間練習」 */
export function caseRecordTitle(id: string) {
  return SCENARIO_RECORDS.find((r) => r.id === id)?.title ?? LEGACY_LABEL;
}
