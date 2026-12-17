import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";

const retired = () => NextResponse.json({ error: "QR stamp tokens are retired. Use the points rewards counter." }, { status: 410 });
export async function GET() { return retired(); }
export async function POST() { return retired(); }
