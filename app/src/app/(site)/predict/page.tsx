import ClientOnly from "@/components/ClientOnly";
import PredictPage from "./PredictPage";

export default function Page() {
  return (
    <ClientOnly fallback={<p className="text-muted">Loading…</p>}>
      <PredictPage />
    </ClientOnly>
  );
}
