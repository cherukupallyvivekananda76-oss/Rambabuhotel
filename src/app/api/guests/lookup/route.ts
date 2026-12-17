import { NextResponse } from "next/server";

export async function GET() { return NextResponse.json({ error: "Stamp-card lookup is retired. Use the points rewards card." }, { status: 410 }); }
