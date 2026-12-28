import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { allowAttempt, emailSchema, digest } from "@/lib/auth-security";
const dummyHash = bcrypt.hashSync("invalid-local-placeholder", 12);

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials.password) return null;
        const parsed = emailSchema.safeParse(credentials.email);
        if (!parsed.success || Buffer.byteLength(credentials.password) > 72)
          return null;
        const email = parsed.data;
        if (
          !(await allowAttempt("login-global", "all", 100, 60)) ||
          !(await allowAttempt("login", email, 5, 900))
        )
          throw new Error("RATE_LIMITED");
        const user = await prisma.user.findUnique({ where: { email } });
        const valid = await bcrypt.compare(
          credentials.password,
          user?.password || dummyHash,
        );
        if (!user?.isActive || !valid) return null;
        await prisma.authThrottle.deleteMany({
          where: { key: "login:" + digest(email) },
        });
        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          authVersion: user.authVersion,
        };
      },
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.authVersion = user.authVersion ?? 0;
      }
      if (token.sub) {
        let current;
        try {
          current = await prisma.user.findUnique({
            where: { id: token.sub },
            select: {
              isActive: true,
              role: true,
              authVersion: true,
              name: true,
              email: true,
            },
          });
        } catch (error) {
          // The account could not be checked, which says nothing about whether it is still good.
          // Throwing here would make next-auth delete the cookie and sign the person out. Keeping
          // the token lets nobody in: getAppSession checks the account again before any data is
          // returned, and fails while the database is away.
          console.error("Account could not be checked; keeping the sign-in", error);
          return token;
        }
        if (
          !current?.isActive ||
          current.authVersion !== (token.authVersion ?? 0)
        ) {
          token.sub = "";
          token.role = undefined;
        } else {
          token.role = current.role;
          token.name = current.name;
          token.email = current.email;
        }
      }
      return token;
    },
    async session({ session, token }) {
      session.user.id = token.sub ?? "";
      session.user.role = token.role;
      session.user.authVersion = token.authVersion ?? 0;
      return session;
    },
  },
  pages: { signIn: "/auth/signin" },
};
