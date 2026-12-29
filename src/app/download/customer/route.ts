import { NextResponse } from "next/server";
import { getAppApk } from "@/lib/proApk";

// servigic.com/download/customer: a short, permanent link to the newest Servigic Customer APK (QR code, WhatsApp).
export async function GET() {
  const { url } = await getAppApk("customer");
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "public, max-age=300" } });
}
