import { NextRequest, NextResponse } from "next/server";
import { prisma, } from "@/lib/prisma";
import { z } from "zod";
import { Prisma, Status } from "@prisma/client";

const patchSchema = z.object({
  status: z.nativeEnum(Status).optional(),
  notes: z
    .string()
    .max(2000, "Notes must be at most 2000 characters")
    .optional(),
});

const STALE_DAYS = 14;

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = patchSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400 }
      );
    }

    // Use Prisma's typed update input
    const dataToUpdate: Prisma.ApplicationUpdateInput = {};

    if (parsed.data.status) {
      // parsed.data.status is already of type Status (Prisma enum)
      dataToUpdate.status = { set: parsed.data.status };
    }

    if (parsed.data.notes !== undefined) {
      dataToUpdate.notes = parsed.data.notes;
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return NextResponse.json(
        { error: "No fields to update" },
        { status: 400 }
      );
    }

    const updated = await prisma.application.update({
      where: { id },
      data: dataToUpdate,
      include: { company: true },
    });

    const cutoff = new Date(
      Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000
    );
    const isStale = updated.updatedAt < cutoff;

    return NextResponse.json({ ...updated, isStale });
  } catch (e) {
    console.error("PATCH /api/applications/[id] failed:", e);
    return NextResponse.json(
      { error: "Failed to update application" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;

    await prisma.application.delete({
      where: { id },
    });

    // 204 = No Content
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    console.error("DELETE /api/applications/[id] failed:", e);
    return NextResponse.json(
      { error: "Failed to delete application" },
      { status: 500 }
    );
  }
}
