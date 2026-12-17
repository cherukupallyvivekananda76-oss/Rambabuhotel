import { NextResponse } from "next/server";

export async function POST() { return NextResponse.json({ error: "Stamp cards are retired. Use the points rewards card." }, { status: 410 }); }
