"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import PhotoSurprise from "@/components/PhotoSurprise";
import { getSupabaseClient } from "@/lib/supabase";

const photoPaths = [
  "/api/admin-photos/ben-1.jpg",
  "/api/admin-photos/ben-2.jpg",
  "/api/admin-photos/ben-3.jpg",
  "/api/admin-photos/ben-4.jpg",
  "/api/admin-photos/ben-5.jpg",
];

export default function AdminPhotoStrip({ children }: { children: ReactNode }) {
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

  return (
    <div className="admin-photo-frame">
      <aside className="admin-photo-sidebar" aria-hidden="true">
        {photos.slice(0, 2).map((src) => (
          <div className="admin-photo-thumbnail" key={src}>
            <Image src={src} alt="" fill unoptimized sizes="150px" />
          </div>
        ))}
      </aside>
      <div className="admin-photo-content">
        {photos.length > 0 && <PhotoSurprise photos={photos} />}
        {children}
        {failed && <p className="admin-photos-error" role="status">Photos indisponibles.</p>}
      </div>
      <aside className="admin-photo-sidebar" aria-hidden="true">
        {photos.slice(2).map((src) => (
          <div className="admin-photo-thumbnail" key={src}>
            <Image src={src} alt="" fill unoptimized sizes="150px" />
          </div>
        ))}
      </aside>
    </div>
  );
}
