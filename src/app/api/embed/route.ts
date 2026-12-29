import { eq } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { payLinks } from "@/lib/db/schema";
import { rateLimited } from "@/lib/server/rateLimit";
import { ensurePayLinkTables } from "@/lib/server/payLinks";

/**
 * Embed metadata for a Get Paid Link (V1.1). Public and read
 * only: it returns the embed snippet for a link that exists,
 * and nothing about the owner beyond what the public pay page
 * already shows. Unknown slugs answer 404, never a guess.
 */
export async function GET(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited("embed:" + ip, 120, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 });
  }
  const slug = req.nextUrl.searchParams.get("slug") ?? "";
  if (!/^[a-z0-9_-]{6,40}$/i.test(slug)) {
    return NextResponse.json({ error: "Pass a valid pay link slug." }, { status: 400 });
  }
  await ensurePayLinkTables();
  const [link] = await db.select({ slug: payLinks.slug, title: payLinks.title })
    .from(payLinks).where(eq(payLinks.slug, slug)).limit(1);
  if (!link) return NextResponse.json({ error: "Pay link not found." }, { status: 404 });
  const origin = req.nextUrl.origin;
  const url = origin + "/pay/" + link.slug;
  return NextResponse.json({
    type: "link", version: "1.0", provider_name: "VibeFlow",
    title: link.title, url,
    html: '<iframe src="' + url + '?embed=1" width="100%" height="720" style="border:0;border-radius:16px" loading="lazy" title="Pay with VibeFlow"></iframe>',
  });
}
