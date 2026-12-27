import Image from "next/image";

export const bookingPhotos = [
  "/api/booking-photos/ben-1.jpg",
  "/api/booking-photos/ben-2.jpg",
  "/api/booking-photos/ben-3.jpg",
  "/api/booking-photos/ben-4.jpg",
  "/api/booking-photos/ben-5.jpg",
];

export default function BookingPhotoSidebar({ side }: { side: "left" | "right" }) {
  const sidePhotos = side === "left" ? bookingPhotos.slice(0, 2) : bookingPhotos.slice(2);

  return (
    <>
      <aside className="booking-photo-sidebar" aria-hidden="true">
        {sidePhotos.map((src) => (
          <div className="booking-photo-thumbnail" key={src}>
            <Image src={src} alt="" fill unoptimized sizes="150px" />
          </div>
        ))}
      </aside>
    </>
  );
}
