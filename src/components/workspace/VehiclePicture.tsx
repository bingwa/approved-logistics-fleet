"use client";
import { useEffect, useState } from "react";
import { VehicleArt } from "./VehicleArt";

// The vehicle's own photo, or the drawing of its type until there is one (or if it cannot load).
export function VehiclePicture({ type, photoUrl, size = "sm", label }: {
  type?: string | null;
  photoUrl?: string | null;
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photoUrl]);
  if (!photoUrl || broken) return <VehicleArt type={type} size={size} label={label} />;
  return (
    <span className="vehicle-art vehicle-photo" data-size={size}>
      {/* A private, already small picture: the image optimizer cannot fetch it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photoUrl} alt={label ?? ""} loading="lazy" onError={() => setBroken(true)} />
    </span>
  );
}
