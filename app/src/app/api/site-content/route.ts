import { getSiteContent, writeSiteContent } from "@/lib/site-content";

export async function GET() {
  const content = await getSiteContent();
  return Response.json(content, {
    headers: { "cache-control": "no-store" },
  });
}

/**
 * Update homepage copy from the backend.
 *
 *   curl -X PUT http://localhost:3000/api/site-content \
 *     -H 'content-type: application/json' \
 *     -H "authorization: Bearer $CONTENT_ADMIN_TOKEN" \
 *     -d '{ "hero": { "headline": "..." } }'
 *
 * When CONTENT_ADMIN_TOKEN is unset, writes are allowed in development and
 * refused in production. The page is revalidated by the `site-content` tag.
 */
export async function PUT(request: Request) {
  // P7: Vercel's filesystem is read-only and not persistent. Edit content/site.json and commit instead.
  if (process.env.VERCEL) {
    return Response.json({ error: "content edits are commits on Vercel: change content/site.json and push" }, { status: 405 });
  }
  const token = process.env.CONTENT_ADMIN_TOKEN;
  if (token) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${token}`) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return Response.json(
      { error: "content editing disabled: set CONTENT_ADMIN_TOKEN" },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid JSON body" }, { status: 400 });
  }

  try {
    const content = await writeSiteContent(body);
    return Response.json({ ok: true, content });
  } catch (error) {
    return Response.json(
      { error: String((error as Error).message ?? error).slice(0, 240) },
      { status: 500 },
    );
  }
}
