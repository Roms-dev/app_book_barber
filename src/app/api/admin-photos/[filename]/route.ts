import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase";

const allowedPhotos = new Set(["ben-1.jpg", "ben-2.jpg", "ben-3.jpg", "ben-4.jpg", "ben-5.jpg"]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ filename: string }> },
) {
  const { filename } = await params;
  if (!allowedPhotos.has(filename)) {
    return new Response("Not found", { status: 404 });
  }

  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!accessToken) {
    return new Response("Unauthorized", { status: 401 });
  }

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser(accessToken);
  if (userError || !userData.user) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { data: isOwner, error: ownerError } = await supabase.rpc("is_owner");
  if (ownerError) {
    console.error("Admin photo authorization failed:", ownerError.message);
    return new Response("Service unavailable", { status: 503 });
  }
  if (!isOwner) {
    return new Response("Forbidden", { status: 403 });
  }

  try {
    const image = await readFile(join(process.cwd(), "src", "server", "admin-photos", filename));
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Admin photo could not be read:", error);
    return new Response("Photo unavailable", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
