import { prisma } from "@/lib/prisma";
import { isAuthenticated } from "@/lib/adminAuth";
import { readJsonObject } from "@/lib/requestBody";

type Context = { params: Promise<{ id: string }> };

async function ensureFeedbackTable() {
  await prisma.$executeRaw`CREATE TABLE IF NOT EXISTS AssessmentFeedback (
    id TEXT PRIMARY KEY, applicationId TEXT NOT NULL REFERENCES Application(id) ON DELETE CASCADE,
    score INTEGER, summary TEXT, reason TEXT NOT NULL, note TEXT NOT NULL,
    createdAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`;
}

export async function GET(_: Request, { params }: Context) {
  if (!(await isAuthenticated())) return new Response(null, { status: 401 });
  const { id } = await params;
  await ensureFeedbackTable();
  return Response.json(await prisma.$queryRaw`SELECT id, reason, note, score, summary, createdAt
    FROM AssessmentFeedback WHERE applicationId = ${id} ORDER BY createdAt DESC`);
}

export async function POST(request: Request, { params }: Context) {
  if (!(await isAuthenticated())) return new Response(null, { status: 401 });
  const { id } = await params;
  const body = await readJsonObject(request).catch(() => null);
  if (!body) return new Response(null, { status: 400 });
  const app = await prisma.application.findUnique({ where: { id } });
  if (!app) return new Response(null, { status: 404 });
  if (body.listingId !== undefined) {
    if (typeof body.listingId !== "string") return new Response(null, { status: 400 });
    const unit = await prisma.listing.findUnique({ where: { id: body.listingId } });
    if (!unit || unit.status !== "available" || unit.rentPrice <= 0 ||
        (app.listingId === unit.id && app.rentPrice === unit.rentPrice)) {
      return new Response(null, { status: 409 });
    }
    const result = await prisma.application.updateMany({
      where: { id, listingId: body.previousUnit === null ? null : String(body.previousUnit) },
      data: { listingId: unit.id, interest: unit.title, rentPrice: unit.rentPrice, aiScore: null, aiSummary: null }
    });
    return new Response(null, { status: result.count ? 204 : 409 });
  }
  const { reason, note } = body;
  if (typeof note !== "string" || !note.trim() || note.length > 500 ||
      typeof reason !== "string" || !["Missing information", "Incorrect fact", "Rule applied incorrectly", "Unclear explanation"].includes(reason)) {
    return new Response(null, { status: 400 });
  }
  if (!app.aiScore || app.aiScore !== body.score || app.aiSummary !== body.summary) {
    return new Response(null, { status: 409 });
  }
  await ensureFeedbackTable();
  await prisma.$executeRaw`INSERT INTO AssessmentFeedback (id, applicationId, score, summary, reason, note)
    VALUES (${crypto.randomUUID()}, ${id}, ${app.aiScore}, ${app.aiSummary}, ${reason}, ${note.trim()})`;
  return new Response(null, { status: 201 });
}
