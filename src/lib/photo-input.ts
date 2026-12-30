import { NextResponse } from 'next/server'
import { z } from 'zod'

// A small JPEG the browser has already cropped, sent with its form. Left out: unchanged; null: removed.
export const photoInput = z
  .string()
  .max(600_000, 'Choose a smaller photo.')
  .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/, 'Choose a JPG or PNG photo.')
  .transform((v) => new Uint8Array(Buffer.from(v.slice(v.indexOf(',') + 1), 'base64')))
  .nullable()
  .optional()

export const photoResponse = (data: Uint8Array) =>
  new NextResponse(new Uint8Array(data), {
    headers: {
      'Content-Type': 'image/jpeg',
      'X-Content-Type-Options': 'nosniff',
      // The address changes with each new photo, so this browser may keep it for a day.
      'Cache-Control': 'private, max-age=86400',
    },
  })
