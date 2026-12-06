import fs from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { resolvePublicUploadPaths } from "@/lib/storage";
import { missingImageResponseHeaders, missingImageSvg } from "@/lib/media-placeholder";
import { requestedArtworkWidth } from "@/lib/artwork-preview";
import { artworkThumbnail } from "@/lib/artwork-thumbnail";
import { audioFileResponse } from "@/lib/audio-file-response";

export const runtime = "nodejs";

const imageTypes: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp"
};

const mediaTypes: Record<string, string> = {
  ...imageTypes,
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".flac": "audio/flac"
};

export async function GET(_request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try {
    const { path: segments } = await context.params;
    const relativePath = segments.map(decodeURIComponent).join("/");
    const mimeType = mediaTypes[path.extname(relativePath).toLowerCase()];
    if (!mimeType) return NextResponse.json({ error: "Unsupported public media type." }, { status: 415 });

    if (mimeType.startsWith("audio/")) {
      for (const candidate of resolvePublicUploadPaths(relativePath)) {
        const file = await fs.open(candidate, "r").catch((error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return null;
          throw error;
        });
        if (file) return await audioFileResponse(_request, file, { mimeType, cacheControl: "public, max-age=31536000, immutable", maxRangeBytes: 1024 * 1024 });
      }
      throw Object.assign(new Error("Public media not found."), { code: "ENOENT" });
    }

    let bytes: Buffer | null = null;
    for (const candidate of resolvePublicUploadPaths(relativePath)) {
      bytes = await fs.readFile(candidate).catch((error) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      });
      if (bytes) break;
    }
    if (!bytes) throw Object.assign(new Error("Public media not found."), { code: "ENOENT" });
    const width = imageTypes[path.extname(relativePath).toLowerCase()] ? requestedArtworkWidth(_request) : null;
    const originalBytes = bytes;
    if (width) bytes = await artworkThumbnail(bytes, width).catch(() => originalBytes);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": bytes === originalBytes ? mimeType : "image/webp",
        "Content-Length": String(bytes.length),
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      const requestedPath = (await context.params).path.join("/");
      if (imageTypes[path.extname(requestedPath).toLowerCase()]) {
        return new NextResponse(missingImageSvg(), { status: 200, headers: missingImageResponseHeaders("public, max-age=300") });
      }
      return NextResponse.json({ error: "Public media not found." }, { status: 404 });
    }
    return NextResponse.json({ error: "Invalid public media path." }, { status: 400 });
  }
}

export async function HEAD(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return GET(request, context);
}
