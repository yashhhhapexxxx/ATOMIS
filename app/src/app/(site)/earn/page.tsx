import ClientOnly from "@/components/ClientOnly";
import EarnPage from "./EarnPage";

export default function Page() {
  return (
    <ClientOnly fallback={<p className="text-muted">Loading…</p>}>
      <EarnPage />
    </ClientOnly>
  );
}
