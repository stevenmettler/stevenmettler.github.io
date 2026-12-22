import { auth, isOwnerSession } from "@/auth";
import { todayInZone } from "@/lib/goal-progress";
import { getAllAccountData } from "@/lib/points/queries";
import { accountsToXlsx } from "@/lib/points/xlsx";

export const dynamic = "force-dynamic";

/**
 * Excel export of every account: a summary, every transaction and every rate.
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

  const body = await accountsToXlsx(await getAllAccountData());
  return new Response(body as BodyInit, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="points-${todayInZone()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
