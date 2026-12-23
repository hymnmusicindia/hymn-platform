import { NextResponse } from "next/server";
import { requireUser } from "@/lib/access";
import { deleteDraftReleaseForUser } from "@/lib/distribution-db";
import { recordId } from "@/lib/record-id";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;
  const id = recordId((await params).id);
  if (!id) return NextResponse.json({ error: "Release not found." }, { status: 404 });
  try {
    const result = await deleteDraftReleaseForUser(auth.user.id, id);
    if (result === "not_found") return NextResponse.json({ error: "Release not found." }, { status: 404 });
    if (result === "blocked") return NextResponse.json({ error: "Only drafts, rejected releases and releases awaiting changes can be removed. Refresh the page to check the latest release status." }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Release library removal failed", { releaseId: id, userId: auth.user.id, error });
    return NextResponse.json({ error: "Could not remove this release. Please try again." }, { status: 500 });
  }
}
// vercel trigger 7
