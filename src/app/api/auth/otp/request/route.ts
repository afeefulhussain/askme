import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Email OTP login is currently disabled. Sign in with your registered email or username and password.",
    },
    { status: 403 }
  );
}
