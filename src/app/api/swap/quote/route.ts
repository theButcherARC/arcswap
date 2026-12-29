import { NextRequest, NextResponse } from "next/server";
import { requireAppSession, unauthorized } from "@/lib/server/appSession";
import { rateLimited } from "@/lib/server/rateLimit";
import { validUsdcAmount } from "@/lib/server/v11";

/**
 * Swap quote gate (V1.1). The route through Circle App Kit needs
 * a server API key and a verified Arc route before any number
 * can be shown. Until both exist in production, this returns the
 * honest gate state and never an invented quote or rate.
 */
export async function POST(req: NextRequest) {
  const session = await requireAppSession(req);
  if (!session?.appUserId) return unauthorized();
  if (rateLimited("swap:" + session.appUserId, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many quote checks this hour. Try again later." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const pair = body?.pair === "EURC-USDC" ? "EURC-USDC" : body?.pair === "USDC-EURC" ? "USDC-EURC" : null;
  if (!pair || !validUsdcAmount(body?.amount, 100000)) {
    return NextResponse.json({ error: "Pick USDC to EURC or EURC to USDC, amount above 0 and up to 100,000." }, { status: 400 });
  }
  const configured = Boolean(process.env.CIRCLE_API_KEY);
  return NextResponse.json({
    pair, amount: body.amount,
    quoteLive: false,
    configured,
    quote: null,
    message: configured
      ? "Swap is not switched on yet. The App Kit route still needs its Arc verification pass before quotes open. No rate is shown until it is real."
      : "Swap is not switched on yet. It needs the Circle App Kit key in production and a verified Arc route. No rate is shown until it is real.",
  });
}
