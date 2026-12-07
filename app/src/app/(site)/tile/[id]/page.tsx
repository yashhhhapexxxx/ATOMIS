import { redirect } from "next/navigation";
import RenderOnDemand from "@/components/RenderOnDemand";

// The old tile sheet now lives in the /markets terminal.
async function Go({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/markets?m=${encodeURIComponent(decodeURIComponent(id))}`);
  return null;
}

export default function TilePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <RenderOnDemand>
      <Go params={params} />
    </RenderOnDemand>
  );
}
