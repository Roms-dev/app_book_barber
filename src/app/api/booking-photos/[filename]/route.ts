import { readFile } from "node:fs/promises";
import { join } from "node:path";

const allowedPhotos = new Set(["ben-1.jpg", "ben-2.jpg", "ben-3.jpg", "ben-4.jpg", "ben-5.jpg"]);

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  if (!allowedPhotos.has(filename)) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const image = await readFile(join(process.cwd(), "src", "server", "admin-photos", filename));
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Booking page photo could not be read:", error);
    return new Response("Photo unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
