import { auth, isOwnerSession } from "@/auth";
import { getEntries } from "@/lib/churning";
import { entriesToXlsx } from "@/lib/churning-xlsx";
import { todayInZone } from "@/lib/goal-progress";

export const dynamic = "force-dynamic";

/**
 * Excel export of every churning entry plus a per-account summary.
 *
 * A route handler sits outside the layout that gates the rest of /churning,
 * so it repeats the owner check itself. Non-owners get a 404 rather than a
 * 401, so the endpoint gives away no more than the pages do.
 */
export async function GET() {
  const session = await auth();
  if (!isOwnerSession(session)) {
    return new Response("Not found", { status: 404 });
  }

  const body = await entriesToXlsx(await getEntries());
  return new Response(body as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="churning-${todayInZone()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
