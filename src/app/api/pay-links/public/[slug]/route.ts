import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { payLinks } from "@/lib/db/schema";
import { ensurePayLinkTables, serialize } from "@/lib/server/payLinks";

/** Public pay page data. No sign-in: a link that does not open
 * for the client is not a link product. Only safe fields leave. */
export async function GET(
  _req: NextRequest,
  { params }: { params: { slug: string } },
) {
  try {
    if (!/^[a-z0-9_-]{6,40}$/i.test(params.slug)) {
      return NextResponse.json({ error: "Link not found" }, { status: 404 });
    }
    await ensurePayLinkTables();
    const [row] = await db.select().from(payLinks)
      .where(eq(payLinks.slug, params.slug)).limit(1);
    if (!row) return NextResponse.json({ error: "Link not found" }, { status: 404 });
    return NextResponse.json({ link: await serialize(row, false) });
  } catch {
    return NextResponse.json({ error: "Link unavailable right now" }, { status: 502 });
  }
}
