"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export default function PhotoSurprise({ photos }: { photos: string[] }) {
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!selectedPhoto || !dialogRef.current) return;
    const dialog = dialogRef.current;
    dialog.showModal();
    closeButtonRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, [selectedPhoto]);

  function showSurprise() {
    if (!photos.length) return;
    const choices = photos.filter((photo) => photo !== selectedPhoto);
    setSelectedPhoto(choices[Math.floor(Math.random() * choices.length)] ?? photos[0]);
  }

  return (
    <>
      <button className="photo-surprise-trigger" type="button" onClick={showSurprise}>
        ✦ Une surprise
      </button>
      {selectedPhoto && (
        <dialog
          ref={dialogRef}
          className="photo-surprise-backdrop"
          aria-label="Photo surprise"
          onCancel={(event) => {
            event.preventDefault();
            setSelectedPhoto(null);
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelectedPhoto(null);
          }}
        >
          <section className="photo-surprise-dialog">
            <button
              ref={closeButtonRef}
              className="photo-surprise-close"
              type="button"
              aria-label="Fermer la surprise"
              onClick={() => setSelectedPhoto(null)}
            >
              ×
            </button>
            <Image
              className="photo-surprise-image"
              src={selectedPhoto}
              alt="Une photo surprise de Benjamin"
              width={640}
              height={640}
              unoptimized
            />
            <button className="photo-surprise-next" type="button" onClick={showSurprise}>
              Une autre ?
            </button>
          </section>
        </dialog>
      )}
    </>
  );
}
