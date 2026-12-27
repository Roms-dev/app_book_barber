import Image from "next/image";

const photos = [
  "/admin-photos/ben-1.jpg",
  "/admin-photos/ben-2.jpg",
  "/admin-photos/ben-3.jpg",
  "/admin-photos/ben-4.jpg",
  "/admin-photos/ben-5.jpg",
];

export default function AdminPhotoStrip() {
  return (
    <div className="admin-photo-strip" role="group" aria-label="Photos personnelles">
      {photos.map((src, index) => (
        <div className="admin-photo-thumbnail" key={src}>
          <Image
            src={src}
            alt=""
            fill
            sizes="(max-width: 760px) 20vw, 170px"
            priority={index === 0}
          />
        </div>
      ))}
    </div>
  );
}
