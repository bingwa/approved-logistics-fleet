// Crops a chosen picture to one shape and shrinks it on the device, so a phone photo of several
// megabytes becomes tens of kilobytes before it is sent. Returns a JPEG as text.
export async function cropPhoto(file: File, width: number, height: number): Promise<string> {
  const unreadable = new Error('This picture could not be opened. Choose a JPG or PNG photo.')
  if (!file.type.startsWith('image/')) throw unreadable
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw unreadable
  }
  // The largest area of the right shape that fits inside the picture, never enlarged.
  const fit = Math.min(bitmap.width / width, bitmap.height / height)
  const cropWidth = width * fit, cropHeight = height * fit
  const scale = Math.min(1, 1 / fit)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(cropWidth * scale)
  canvas.height = Math.round(cropHeight * scale)
  const context = canvas.getContext('2d')
  if (!context) throw unreadable
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  // A square crop is a face, which sits in the upper half of a portrait shot; anything else is centred.
  const top = (bitmap.height - cropHeight) / (width === height ? 4 : 2)
  context.drawImage(bitmap, (bitmap.width - cropWidth) / 2, top, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.8)
}
