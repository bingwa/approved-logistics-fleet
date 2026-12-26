"use client";
import { useState } from "react";
import { Camera, ImageUp, Loader2 } from "lucide-react";
import { cropPhoto } from "@/lib/crop-photo";

// Take or choose one photo. The value is a small JPEG as text, ready to send with the form.
export function PhotoField({
  title,
  hint,
  preview,
  hasPhoto,
  size,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  preview: React.ReactNode;
  hasPhoto: boolean;
  size: [width: number, height: number];
  disabled?: boolean;
  onChange: (photo: string | null) => void;
}) {
  const [working, setWorking] = useState(false), [error, setError] = useState("");
  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setWorking(true);
    setError("");
    try {
      onChange(await cropPhoto(file, ...size));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }
  const off = disabled || working;
  return (
    <div className="photo-field" role="group" aria-label={title}>
      {preview}
      <div>
        <strong>{title}</strong>
        <div className="attachment-actions">
          <label className="secondary-action attachment-camera">
            <Camera size={15} aria-hidden="true" /> Take photo
            <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={off} onChange={(e) => pick(e.currentTarget)} />
          </label>
          <label className="secondary-action">
            {working ? <Loader2 size={15} className="spin" /> : <ImageUp size={15} aria-hidden="true" />}
            {hasPhoto ? "Change photo" : "Choose photo"}
            <input type="file" accept="image/*" className="sr-only" disabled={off} onChange={(e) => pick(e.currentTarget)} />
          </label>
          {hasPhoto && (
            <button type="button" className="text-action" disabled={off} onClick={() => onChange(null)}>
              Remove
            </button>
          )}
        </div>
        {error ? <small className="field-error" role="alert">{error}</small> : <small>{hint}</small>}
      </div>
    </div>
  );
}
