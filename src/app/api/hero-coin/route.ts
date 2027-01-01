import { HERO_COIN_BASE64 } from "@/assets/heroCoin";

// Asal glass coin ke webp bytes serve hote hain (Haroon, 2027-01-01).
// Binary public file connector se text ban gayi thi, is liye ye rasta hai:
// production par ye URL kholo to asal image/webp milti hai, text nahi.
export function GET() {
  const bytes = Buffer.from(HERO_COIN_BASE64, "base64");
  return new Response(bytes, {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
