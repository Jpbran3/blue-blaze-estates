import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { screenTenant } from "@/lib/screenTenant";
import { isAuthenticated } from "@/lib/adminAuth";

export const maxDuration = 60;

/**
 * Admin-only: run AI screening for an application whose score is still
 * pending (the automatic run at submission failed or was skipped).
 *
 * Refuses when:
 *   - the applicant asked for a human-only review — the form and the privacy
 *     policy promise their application is never sent to the screening tool;
 *   - the application already has a score — this is a retry for missing
 *     scores, not a way to re-roll an existing one.
 */
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const application = await prisma.application.findUnique({ where: { id } });
  if (!application) {
    return NextResponse.json({ error: "Application not found." }, { status: 404 });
  }

  if (application.manualReviewRequested) {
    return NextResponse.json(
      { error: "This applicant asked for a human-only review, so AI scoring is off for this application." },
      { status: 409 }
    );
  }

  if (application.aiScore != null && application.aiScore > 0) {
    return NextResponse.json(
      { error: "This application already has an AI score." },
      { status: 409 }
    );
  }

  if (!application.rentPrice) return NextResponse.json({ error: "Assign a unit first." }, { status: 409 });
  const result = await screenTenant(application, application.rentPrice);
  if (result.score <= 0) {
    // result.summary is a fixed error string (never applicant data), e.g.
    // "Screening skipped — daily limit reached; please review manually."
    console.error("Manual screening run failed for application:", id);
    return NextResponse.json({ error: result.summary }, { status: 502 });
  }

  const updated = await prisma.application.update({
    where: { id, aiScore: application.aiScore, listingId: application.listingId, rentPrice: application.rentPrice },
    data: { aiScore: result.score, aiSummary: result.summary },
  });
  return NextResponse.json(updated);
}
