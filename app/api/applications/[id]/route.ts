import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { screenTenant } from "@/lib/screenTenant";
import { isAuthenticated } from "@/lib/adminAuth";

// Give the function more time on Vercel Pro/Teams (hobby stays at 10s)
export const maxDuration = 60;


const EDITABLE_FIELDS = [
  "applicantName",
  "phone",
  "email",

  "presentAddress",
  "townStateZip",
  "birthDate",
  "employer",
  "employerAddress",
  "employerTownStateZip",
  "employerPhone",
  "employmentDuration",
  "monthlyWages",
  "previousEmployer",
  "spouseName",
  "spouseBirthDate",
  "spouseEmployer",
  "spouseEmployerAddress",
  "spouseEmployerTownStateZip",
  "spouseEmployerPhone",
  "spouseEmploymentDuration",
  "spouseMonthlyWages",
  "spousePreviousEmployer",
  "occupantCount",
  "adultsResiding",
  "currentLandlord",
  "currentLandlordPhone",
  "currentTenancyDuration",
  "currentRentAmount",
  "previousLandlord",
  "previousLandlordPhone",
  "previousAddressRented",
  "previousRentAmount",
  "electronicSignature",
  "signatureDate",
] as const;

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updateData: Record<string, any> = {};

  if (body.status !== undefined) updateData.status = body.status;
  if (body.archived !== undefined) updateData.archived = body.archived;

  for (const field of EDITABLE_FIELDS) {
    if (field in body) {
      updateData[field] = body[field] || null;
    }
  }

  const application = await prisma.application.update({
    where: { id },
    data: updateData,
  });

  // Re-run AI screening whenever content fields are edited — unless the
  // applicant asked for a human-only review. Honouring that preference on
  // submission but silently re-screening on the next admin edit would break the
  // promise made on the form and in the privacy policy.
  const hasContentChanges = EDITABLE_FIELDS.some((f) => f in body);
  if (hasContentChanges && !application.manualReviewRequested && application.rentPrice) {
    const result = await screenTenant(application, application.rentPrice);

    // Only write the new score if the AI call actually succeeded (score > 0).
    // score == 0 means the API returned an error — preserve the existing score
    // so the admin doesn't see their real score disappear.
    if (result.score > 0) {
      const rescreened = await prisma.application.update({
        where: { id, listingId: application.listingId, rentPrice: application.rentPrice },
        data: { aiScore: result.score, aiSummary: result.summary },
      });
      return NextResponse.json(rescreened);
    }

    // Screening failed — return the saved field changes but keep old score
    // intact. Log the id only: the summary carries the applicant's income.
    console.error("Re-screening returned an error score after admin edit:", id);
  }

  return NextResponse.json(application);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  await prisma.application.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
