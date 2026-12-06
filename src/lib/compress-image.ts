// A phone camera photo is 3–8 MB; a receipt stays readable at a fraction of that. Shrinking it
// on the device keeps uploads workable on slow or metered mobile data. Anything that cannot be
// decoded here (PDFs, Word files, HEIC on some browsers) is sent unchanged.
const MAX_EDGE = 1600
const QUALITY = 0.8
const SMALL_ENOUGH = 400 * 1024

export async function compressImage(file: File): Promise<File> {
  if (!/^image\/(jpeg|png)$/.test(file.type) || file.size <= SMALL_ENOUGH) return file
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext("2d")
    if (!context) return file
    // JPEG has no transparency; paint white so a transparent PNG does not turn black.
    context.fillStyle = "#fff"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", QUALITY),
    )
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", {
      type: "image/jpeg",
      lastModified: file.lastModified,
    })
  } catch {
    return file
  }
}
