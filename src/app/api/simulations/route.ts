import { NextResponse } from "next/server";
import { runScenarioMatrix } from "@/features/simulations/services/scenario-matrix-engine";
import { scenarioMatrixRequestSchema } from "@/features/simulations/schemas/scenario-matrix.schema";
import { createClient } from "@/services/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const json = await request.json();
  const parsed = scenarioMatrixRequestSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid simulation scenario request",
        issues: parsed.error.flatten(),
      },
      { status: 422 }
    );
  }

  const matrix = runScenarioMatrix({
    baseProfile: parsed.data.baseProfile,
    options: parsed.data.options,
  });

  return NextResponse.json({
    data: matrix,
  });
}
