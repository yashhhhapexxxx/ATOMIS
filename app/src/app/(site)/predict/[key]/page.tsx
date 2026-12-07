import ClientOnly from "@/components/ClientOnly";
import RenderOnDemand from "@/components/RenderOnDemand";
import PmDetail from "./PmDetail";

// The market key is only known per request, so this route renders on demand, not at build time.
async function Detail({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return (
    <ClientOnly fallback={<p className="text-muted">Loading market…</p>}>
      <PmDetail marketKey={decodeURIComponent(key)} />
    </ClientOnly>
  );
}

export default function Page({ params }: { params: Promise<{ key: string }> }) {
  return (
    <RenderOnDemand>
      <Detail params={params} />
    </RenderOnDemand>
  );
}
