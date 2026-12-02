/** 新情境的審閱狀態標示 */
export function DemoBadge({ dark }: { dark?: boolean }) {
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${dark ? 'bg-amber-300/90 text-amber-950' : 'bg-amber-100 text-amber-800'}`} title="內容尚待臨床教師審閱">
      📝 教學示範，待臨床教師審閱
    </span>
  );
}
