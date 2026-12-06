import type { FileHandle } from "node:fs/promises";
import { audioRange } from "@/lib/audio-range";

/** Takes ownership of the handle. Only the requested bytes enter a bounded stream. */
export async function audioFileResponse(request: Request, file: FileHandle, options: {
  mimeType: string; cacheControl: string; etag?: string; maxRangeBytes?: number;
}) {
  let transferred = false;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 1) throw new Error("Audio file is unavailable.");
    const etag = options.etag || `W/"${stat.size.toString(16)}-${Math.trunc(stat.mtimeMs).toString(16)}"`;
    const headers = new Headers({
      "Content-Type": options.mimeType, "Accept-Ranges": "bytes",
      "Cache-Control": `${options.cacheControl}, no-transform`, ETag: etag,
      "Last-Modified": stat.mtime.toUTCString(), "X-Content-Type-Options": "nosniff",
      "X-Accel-Buffering": "no"
    });
    const matches = request.headers.get("if-none-match")?.split(",").some(value => value.trim().replace(/^W\//, "") === etag.replace(/^W\//, "") || value.trim() === "*");
    if (matches) return new Response(null, { status: 304, headers });
    const ifRange = request.headers.get("if-range");
    const rangeHeader = !ifRange || (ifRange === etag && !etag.startsWith("W/")) || ifRange === stat.mtime.toUTCString()
      ? request.headers.get("range") : null;
    const range = rangeHeader ? audioRange(rangeHeader.trim(), stat.size) : undefined;
    if (range === null) {
      headers.set("Content-Range", `bytes */${stat.size}`);
      return new Response(null, { status: 416, headers });
    }
    const start = range?.start ?? 0;
    // A proxy may buffer a response even when the origin streams it. Bound media
    // ranges so bytes=0- never makes playback wait for an entire large master.
    const end = range && options.maxRangeBytes
      ? Math.min(range.end, start + Math.max(1, options.maxRangeBytes) - 1)
      : range?.end ?? stat.size - 1;
    headers.set("Content-Length", String(end - start + 1));
    if (range) headers.set("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    const status = range ? 206 : 200;
    if (request.method === "HEAD") return new Response(null, { status, headers });
    let closed = false, position = start;
    let closing: Promise<void> | undefined;
    let controller: ReadableStreamDefaultController<Uint8Array>;
    const closeFile = () => closing ??= file.close();
    const dispose = () => { closed = true; request.signal.removeEventListener('abort', abort); };
    const abort = () => {
      if (closed) return;
      dispose(); controller.error(request.signal.reason ?? new DOMException('Audio request aborted', 'AbortError'));
      void closeFile().catch(() => undefined);
    };
    // Read directly into a Web stream. Node's Readable.toWeb adapter can enqueue
    // into an already-closed controller when a browser cancels during a read.
    const body = new ReadableStream<Uint8Array>({
      start(value) {
        controller = value;
        request.signal.addEventListener('abort', abort, { once: true });
        if (request.signal.aborted) abort();
      },
      async pull(value) {
        if (closed) return;
        try {
          const bytes = new Uint8Array(Math.min(64 * 1024, end - position + 1));
          const { bytesRead } = await file.read(bytes, 0, bytes.length, position);
          if (closed) return;
          if (!bytesRead) throw new Error('Audio source ended before its recorded size.');
          position += bytesRead;
          value.enqueue(bytes.subarray(0, bytesRead));
          if (position > end) { dispose(); value.close(); await closeFile(); }
        } catch (error) {
          if (!closed) { dispose(); value.error(error); }
          await closeFile().catch(() => undefined);
        }
      },
      async cancel() { dispose(); await closeFile(); }
    }, { highWaterMark: 64 * 1024, size: chunk => chunk.byteLength });
    transferred = true;
    return new Response(body as ReadableStream<Uint8Array>, { status, headers });
  } finally {
    if (!transferred) await file.close();
  }
}
