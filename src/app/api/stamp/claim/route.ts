import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ error: "QR stamp claims are retired. Use your points rewards card." }, { status: 410 });
}
