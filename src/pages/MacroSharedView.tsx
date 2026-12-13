import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/layout/Skeleton";
import { ErrorState } from "@/components/layout/ErrorState";
import { useToast } from "@/components/ui/toast";
import { getCommunityMacro, type CommunityMacro } from "@/services/communityMacros";
import { openScenarioStore } from "@/features/macro/store";
import { sanitizeScenario } from "@/features/macro/scenarioJson";
import { copyName } from "@/features/community/format";
import { t } from "@/i18n";

const uid = () => crypto.randomUUID().replace(/-/g, "");

export function MacroSharedView() {
  const { shareId = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [item, setItem] = useState<CommunityMacro | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getCommunityMacro(shareId).then((value) => { if (active) setItem(value); }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : t("โหลด Scenario ไม่สำเร็จ"));
    });
    return () => { active = false; };
  }, [shareId]);

  async function importCopy() {
    if (!item || busy) return;
    setBusy(true);
    try {
      const scenario = sanitizeScenario(item.scenario, uid, Date.now(), false);
      if (!scenario) throw new Error(t("ข้อมูล Scenario ไม่ถูกต้อง"));
      const copy = { ...scenario, name: copyName(item.title, 60) };
      const { store } = await openScenarioStore();
      await store.put(copy);
      toast.success(t("นำเข้าเป็นสำเนาแล้ว"));
      navigate("/macro", { replace: true });
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : t("นำเข้า Scenario ไม่สำเร็จ"));
    } finally {
      setBusy(false);
    }
  }

  if (!item && !error) return <div className="mx-auto w-full max-w-3xl space-y-3"><Skeleton className="h-28" /><Skeleton className="h-40" /></div>;
  if (error) return <div className="mx-auto w-full max-w-3xl"><ErrorState message={error} onRetry={() => { setError(""); setItem(null); void getCommunityMacro(shareId).then(setItem).catch((e) => setError(e.message)); }} /></div>;
  if (!item) return null;

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 pb-4">
      <Button variant="ghost" size="sm" onClick={() => navigate("/macro")} className="min-h-11 gap-2"><ArrowLeft size={16} />{t("กลับไป Macro Planner")}</Button>
      <section className="rounded-card border border-border bg-bg-surface p-4 sm:p-5">
        <p className="text-xs text-text-faint">{t("Community Macro Planner")} · v{item.version}</p>
        <h1 className="mt-1 font-display text-xl font-semibold sm:text-2xl">{item.title}</h1>
        {item.description && <p className="mt-2 text-sm leading-relaxed text-text-muted">{item.description}</p>}
        <p className="mt-3 text-xs text-text-faint">{t("{count} Steps", { count: item.stepCount })}</p>
        <div className="mt-4 space-y-2">
          {item.scenario.steps.map((step, index) => (
            <div key={step.id} className="rounded-lg border border-border bg-bg p-3">
              <p className="text-sm font-medium">{index + 1}. {step.name}</p>
              <p className="mt-1 text-xs text-text-muted">{t("{heroes} ฮีโร่ · {paths} เส้นทาง · {marks} หมุด/โซน", { heroes: step.heroes.length, paths: step.paths.length, marks: step.marks.length })}</p>
            </div>
          ))}
        </div>
        <Button onClick={() => void importCopy()} disabled={busy} className="mt-4 min-h-11 w-full gap-2">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}{t("นำเข้าเป็นสำเนาเพื่อแก้ไข")}
        </Button>
      </section>
    </main>
  );
}
