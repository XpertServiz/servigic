import { NextResponse } from "next/server";
import { getProApk } from "@/lib/proApk";

// servigic.com/download/pro: a short, permanent link to the newest Servigic Pro APK (for the QR code and WhatsApp).
export async function GET() {
  const { url } = await getProApk();
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "public, max-age=300" } });
}
