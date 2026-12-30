"use client";
import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import { PhotoField } from "./PhotoField";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

// The driver's face over their initials, which show until the photo arrives (or if there is none).
export function DriverAvatar({ name, photoUrl, small = false }: { name: string; photoUrl?: string | null; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photoUrl]);
  return (
    <span className={small ? "avatar" : "driver-avatar"} aria-hidden="true">
      {name ? initials(name) : <UserRound size={20} />}
      {photoUrl && !broken && (
        // A private, already small picture: the image optimizer cannot fetch it.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" onError={() => setBroken(true)} />
      )}
    </span>
  );
}

export function DriverPhotoField({ value, name, disabled, onChange }: {
  value: string | null;
  name: string;
  disabled?: boolean;
  onChange: (photo: string | null) => void;
}) {
  return (
    <PhotoField
      title="Driver photo"
      hint="A clear picture of the face. Only managers and this driver can see it."
      preview={<DriverAvatar name={name} photoUrl={value} />}
      hasPhoto={!!value}
      size={[480, 480]}
      disabled={disabled}
      onChange={onChange}
    />
  );
}
