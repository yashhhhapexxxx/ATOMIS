import ClientOnly from "@/components/ClientOnly";
import PortfolioPage from "./PortfolioPage";

export default function Page() {
  return (
    <ClientOnly fallback={<p className="text-muted">Loading…</p>}>
      <PortfolioPage />
    </ClientOnly>
  );
}
