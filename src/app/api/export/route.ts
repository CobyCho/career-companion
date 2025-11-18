import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const STALE_DAYS = 14;

function escapeForCsv(value: string | null | undefined): string {
  const v = (value ?? "").toString();
  // escape double quotes and wrap everything in quotes
  const escaped = v.replace(/"/g, '""');
  return `"${escaped}"`;
}

export async function GET() {
  try {
    const now = new Date();
    const cutoff = new Date(
      now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000
    );

    const apps = await prisma.application.findMany({
      include: { company: true },
      orderBy: { createdAt: "asc" },
    });

    const header = [
      "Company",
      "Job Title",
      "Location",
      "Status",
      "Source",
      "Job URL",
      "Notes",
      "Created At",
      "Updated At",
      "Needs Follow-up",
    ];

    const rows = apps.map((a) => {
      const isStale = a.updatedAt < cutoff;

      return [
        a.company?.name ?? "",
        a.title ?? "",
        a.location ?? "",
        a.status ?? "",
        a.source ?? "",
        a.jdUrl ?? "",
        a.notes ?? "",
        a.createdAt.toISOString(),
        a.updatedAt.toISOString(),
        isStale ? "Yes" : "No",
      ];
    });

    const csvLines = [
      header.map(escapeForCsv).join(","),
      ...rows.map((row) => row.map(escapeForCsv).join(",")),
    ];

    const csv = csvLines.join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="career-companion-export.csv"',
      },
    });
  } catch (e) {
    console.error("GET /api/export failed:", e);
    return NextResponse.json(
      { error: "Failed to export CSV" },
      { status: 500 }
    );
  }
}
