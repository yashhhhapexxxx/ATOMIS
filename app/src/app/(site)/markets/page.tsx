import ClientOnly from "@/components/ClientOnly";
import MarketsRouter from "./MarketsRouter";

export default function MarketsPage() {
  return (
    <ClientOnly fallback={<p className="text-muted">Loading markets…</p>}>
      <MarketsRouter />
    </ClientOnly>
  );
}
