// src/app/api/applications/route.ts
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma, Status } from "@prisma/client";
import { z } from "zod";

const STALE_DAYS = 14;

const createSchema = z.object({
  title: z.string().min(2),
  company: z.object({ name: z.string().min(1) }),
  location: z.string().optional(),
  jdUrl: z.string().url().optional(),
  source: z.string().optional(),
  notes: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const url = new URL(req.url);

    const statusParam = url.searchParams.get("status");
    const status = statusParam ? (statusParam as Status) : undefined;

    const search = url.searchParams.get("search") ?? undefined;

    const staleParam = url.searchParams.get("stale");
    const stale =
      staleParam === "true" ? true : staleParam === "false" ? false : undefined;

    const now = new Date();
    const cutoff = new Date(
      now.getTime() - STALE_DAYS * 24 * 60 * 60 * 1000
    );

    const where: Prisma.ApplicationWhereInput = {
      ...(status ? { status } : {}),
      ...(search
        ? {
            title: {
              contains: search,
            },
          }
        : {}),
    };

    if (stale === true) {
      // only stale (older than cutoff)
      where.updatedAt = { lt: cutoff };
    } else if (stale === false) {
      // only “fresh” (updated recently)
      where.updatedAt = { gte: cutoff };
    }

    const apps = await prisma.application.findMany({
      where,
      include: { company: true },
      orderBy: { updatedAt: "desc" },
    });

    // add computed flag for the frontend
    const appsWithStale = apps.map((a) => ({
      ...a,
      isStale: a.updatedAt < cutoff,
    }));

    return NextResponse.json(appsWithStale);
  } catch (e) {
    console.error("GET /api/applications failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.format() }, { status: 400 });
    }
    const { title, company, location, jdUrl, source, notes } = parsed.data;

    // Find existing company by name
    let co = await prisma.company.findFirst({
      where: { name: company.name },
    });

    if (!co) {
      co = await prisma.company.create({
        data: { name: company.name },
      });
    }

    // dedupe application: same company + title + location
    const existingApp = await prisma.application.findFirst({
      where: { companyId: co.id, title, location },
    });

    if (existingApp) {
      return NextResponse.json(
        { error: "Duplicate application", id: existingApp.id },
        { status: 409 }
      );
    }

    const app = await prisma.application.create({
      data: {
        title,
        companyId: co.id,
        location,
        jdUrl,
        source,
        notes: notes && notes.trim() ? notes.trim() : undefined,
        status: "APPLIED",
      },
    });

    return NextResponse.json(app, { status: 201 });
  } catch (e) {
    console.error("POST /api/applications failed:", e);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
