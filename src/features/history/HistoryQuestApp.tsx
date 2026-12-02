import { useEffect } from 'react';
import { logVisit } from '../../lib/practiceLog';
import { matchPath } from '../../router';
import { getGame } from './data/labGames';
import { getUnit } from './data/sopUnits';
import { AcademyPage } from './pages/AcademyPage';
import { ClinicPage } from './pages/ClinicPage';
import { HubPage } from './pages/HubPage';
import { GamePage, LabPage } from './pages/LabPages';
import { ReviewPage } from './pages/ReviewPage';
import { UnitPage } from './pages/UnitPage';
import { ScenarioApp } from './clinic/ScenarioApp';
import { getScenario } from './clinic/scenarios';

/** HISTORY QUEST 子路由（整個病史詢問島為獨立 lazy chunk） */
const PAGES: Record<string, string> = {
  '/history': 'HISTORY QUEST 總覽',
  '/history/academy': '01 問診 SOP 學院',
  '/history/lab': '02 問診技巧訓練場',
  '/history/clinic': '03 虛擬病人診間',
  '/history/review': '04 問診能力分析中心',
};

const LEGACY_REDIRECT = '/history/clinic?from=legacy';

/** 瀏覽紀錄：建築與單元／遊戲／情境頁面 */
function visitOf(full: string): [string, string] | null {
  const path = full.split('?')[0];
  if (PAGES[path]) return [path.slice(1).replace(/\//g, ':'), PAGES[path]];
  const unit = matchPath('/history/academy/:unitId', path);
  if (unit) return [`unit:${unit.unitId}`, `SOP 單元：${getUnit(unit.unitId)?.title ?? unit.unitId}`];
  const game = matchPath('/history/lab/:gameId', path);
  if (game) return [`game:${game.gameId}`, `訓練場遊戲：${getGame(game.gameId)?.title ?? game.gameId}`];
  const cs = matchPath('/history/clinic/:caseId', path);
  const sc = cs && getScenario(cs.caseId);
  if (sc) return [`case:${sc.id}`, `虛擬病人診間：8 分鐘問診引導・${sc.title}`];
  return null;
}

/** 已下架或不存在的案例網址：導回診間首頁（取代歷史紀錄，避免「上一頁」又回到舊網址） */
function LegacyRedirect() {
  useEffect(() => {
    window.location.replace(`#${LEGACY_REDIRECT}`);
  }, []);
  return null;
}

export default function HistoryQuestApp({ path }: { path: string }) {
  useEffect(() => {
    const v = visitOf(path);
    if (v) logVisit('history-taking', v[0], v[1]);
  }, [path]);

  const unit = matchPath('/history/academy/:unitId', path);
  if (unit) return <UnitPage key={unit.unitId} unitId={unit.unitId} />;
  if (matchPath('/history/academy', path)) return <AcademyPage />;
  const game = matchPath('/history/lab/:gameId', path);
  if (game) return <GamePage key={game.gameId} gameId={game.gameId} />;
  if (matchPath('/history/lab', path)) return <LabPage />;
  const cs = matchPath('/history/clinic/:caseId', path);
  if (cs) {
    const sc = getScenario(cs.caseId);
    return sc ? <ScenarioApp key={sc.id} sc={sc} /> : <LegacyRedirect />;
  }
  if (matchPath('/history/clinic', path)) return <ClinicPage fromLegacy={path.includes('from=legacy')} />;
  if (matchPath('/history/review', path)) return <ReviewPage />;
  return <HubPage />;
}
