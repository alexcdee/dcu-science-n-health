import PostgresAdapter from "@auth/pg-adapter";
import NextAuth from "next-auth";
import Resend from "next-auth/providers/resend";
import { BASE_PATH } from "@/lib/config";
import { getPool } from "@/lib/db";
import { sendEmail } from "@/lib/email";

declare module "next-auth" {
  interface Session {
    user: { id: string; email: string; name?: string | null };
  }
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => ({
  adapter: PostgresAdapter(getPool()),
  basePath: `${BASE_PATH}/api/auth`,
  trustHost: true,
  session: { strategy: "database", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: `${BASE_PATH}/signin`, verifyRequest: `${BASE_PATH}/signin?sent=1`, error: `${BASE_PATH}/signin` },
  providers: [
    Resend({
      // Auth.js only needs an "email" provider; our own sender (Gmail) keeps the link out of the logs and the email plain text.
      async sendVerificationRequest({ identifier, url }) {
        await sendEmail({
          to: [identifier],
          subject: "Your sign-in link for the ticket board",
          text: `Use this link to sign in. It works once and expires soon.\n\n${url}\n\nIf you did not ask for it, ignore this email.`,
        });
      },
    }),
  ],
  callbacks: {
    session: ({ session, user }) => ({ ...session, user: { ...session.user, id: user.id } }),
  },
}));
