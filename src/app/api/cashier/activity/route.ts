import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ error: "QR stamp activity is retired." }, { status: 410 });
}
