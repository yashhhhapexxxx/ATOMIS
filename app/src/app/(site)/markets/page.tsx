import { Suspense } from "react";
import MarketsRouter from "./MarketsRouter";

export default function MarketsPage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading markets…</p>}>
      <MarketsRouter />
    </Suspense>
  );
}
