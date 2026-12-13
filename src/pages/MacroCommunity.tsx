import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { EmptyState } from "@/components/layout/EmptyState";
import { Button } from "@/components/ui/button";
import { listCommunityMacros, type CommunityMacroSummary } from "@/services/communityMacros";
import { uuidToShortId } from "@/features/share/shareId";
import { useDebounced } from "@/features/community/useDebounced";
import { t } from "@/i18n";

const PAGE_SIZE=12;
export function MacroCommunity({ embedded = false }: { embedded?: boolean }){
 const [query,setQuery]=useState(""); const q=useDebounced(query,300);
 const [items,setItems]=useState<CommunityMacroSummary[]>([]); const [offset,setOffset]=useState(0);
 const [hasMore,setHasMore]=useState(false); const [loading,setLoading]=useState(true);
 const [moreLoading,setMoreLoading]=useState(false); const [error,setError]=useState("");
 useEffect(()=>{let active=true;setLoading(true);setError("");setOffset(0);void listCommunityMacros({q,offset:0,limit:PAGE_SIZE}).then(rows=>{if(!active)return;setItems(rows);setHasMore(rows.length===PAGE_SIZE);}).catch(e=>{if(active)setError(e instanceof Error?e.message:t("โหลด Community Macro ไม่สำเร็จ"));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[q]);
 async function loadMore(){if(moreLoading||!hasMore)return;setMoreLoading(true);try{const next=offset+PAGE_SIZE;const rows=await listCommunityMacros({q,offset:next,limit:PAGE_SIZE});setItems(current=>[...current,...rows]);setOffset(next);setHasMore(rows.length===PAGE_SIZE);}catch(e){setError(e instanceof Error?e.message:t("โหลด Community Macro ไม่สำเร็จ"));}finally{setMoreLoading(false);}}
 return <main className="mx-auto w-full max-w-5xl space-y-4 pb-4">
  {!embedded&&<div className="space-y-1"><h1 className="font-display text-xl font-semibold sm:text-2xl">{t("Community Macro Planner")}</h1><p className="text-sm text-text-muted">{t("เปิดดูแผนจากผู้เล่นคนอื่น แล้วนำเข้าเป็นสำเนาเพื่อแก้ไขต่อ")}</p></div>}
  <SearchField value={query} onChange={setQuery} placeholder={t("ค้นหา Scenario")} ariaLabel={t("ค้นหา Scenario")} />
  {loading&&<div className="space-y-2">{[0,1,2].map(i=><Skeleton key={i} className="h-24"/>)}</div>}
  {!loading&&error&&<ErrorState message={error} onRetry={()=>{setQuery(value=>value+" ");}} />}
  {!loading&&!error&&items.length===0&&<EmptyState title={t("ยังไม่มี Scenario ใน Community")} description={t("ลองค้นหาด้วยชื่ออื่น หรือเผยแพร่แผนของคุณ")} />}
  {!loading&&items.length>0&&<div className="space-y-2">{items.map(item=><article key={item.id} className="rounded-card border border-border bg-bg-surface p-3">
   <div className="flex items-start justify-between gap-2"><div className="min-w-0"><h2 className="truncate text-sm font-medium">{item.title}</h2><p className="mt-1 text-xs text-text-faint">{t("{count} Steps",{count:item.stepCount})} · v{item.version}</p>{item.description&&<p className="mt-2 line-clamp-2 text-xs text-text-muted">{item.description}</p>}</div><Link to={`/macro/${uuidToShortId(item.id)}`} className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-border px-3 text-sm text-text hover:bg-bg-raised">{t("เปิดดู")}</Link></div>
  </article>)}</div>}
  {!loading&&hasMore&&<Button variant="outline" className="min-h-11 w-full" disabled={moreLoading} onClick={()=>void loadMore()}>{moreLoading?t("กำลังโหลด…"):t("โหลด Scenario เพิ่ม")}</Button>}
  {!embedded&&<Link to="/macro" className="inline-flex min-h-11 items-center text-sm text-text-muted hover:text-text">← {t("กลับไป Macro Planner")}</Link>}
 </main>;
}
