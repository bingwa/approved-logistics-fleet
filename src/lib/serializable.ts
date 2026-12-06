import { Prisma } from '@prisma/client'

// PostgreSQL may abort one of two concurrent serializable transactions even when they touch
// different vehicles. Retrying keeps the guarantee and removes the false conflict; a real
// conflict (same vehicle, same mileage) is still detected inside the transaction itself.
export async function withSerializableRetry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034'
      if (!retryable || attempt >= attempts) throw error
      await new Promise((resolve) => setTimeout(resolve, 15 * attempt + Math.random() * 25))
    }
  }
}
