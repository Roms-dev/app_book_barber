"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { getSupabaseClient } from "@/lib/supabase";

const photoPaths = [
  "/api/admin-photos/ben-1.jpg",
  "/api/admin-photos/ben-2.jpg",
  "/api/admin-photos/ben-3.jpg",
  "/api/admin-photos/ben-4.jpg",
  "/api/admin-photos/ben-5.jpg",
];

export default function AdminPhotoStrip() {
  const [photos, setPhotos] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let disposed = false;
    let objectUrls: string[] = [];

    async function loadPhotos() {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setFailed(true);
        return;
      }

      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) {
        setFailed(true);
        return;
      }

      try {
        const responses = await Promise.all(
          photoPaths.map((path) =>
            fetch(path, { headers: { Authorization: `Bearer ${session.access_token}` } }),
          ),
        );
        if (responses.some((response) => !response.ok)) {
          throw new Error("Photos indisponibles.");
        }

        const blobs = await Promise.all(responses.map((response) => response.blob()));
        if (disposed) return;
        objectUrls = blobs.map((blob) => URL.createObjectURL(blob));
        setPhotos(objectUrls);
      } catch {
        if (!disposed) setFailed(true);
      }
    }

    void loadPhotos();
    return () => {
      disposed = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  if (failed) {
    return <p className="admin-photos-error" role="status">Photos indisponibles.</p>;
  }

  return (
    <div className="admin-photo-strip" role="group" aria-label="Photos personnelles">
      {photos.length
        ? photos.map((src) => (
            <div className="admin-photo-thumbnail" key={src}>
              <Image
                src={src}
                alt=""
                fill
                unoptimized
                sizes="(max-width: 760px) 20vw, 170px"
              />
            </div>
          ))
        : <span className="admin-photos-loading">Chargement des photos…</span>}
    </div>
  );
}
