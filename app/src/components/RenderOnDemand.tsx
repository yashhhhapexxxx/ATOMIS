// Marks a route as rendered on demand (not prerendered): its client components read the wall clock.
import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";

async function Gate({ children }: { children: ReactNode }) {
  await connection();
  return <>{children}</>;
}

export default function RenderOnDemand({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}
