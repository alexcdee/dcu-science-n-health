import type { Metadata } from "next";
import { Archivo_Black, Inter } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import logo from "@/assets/logo.webp";
import { signOut } from "@/auth";
import { BASE_PATH, INSTAGRAM_URL, REPORT_EMAIL, REPORT_ISSUE_URL } from "@/lib/config";
import { currentUser } from "@/lib/session";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", variable: "--font-archivo" });

export const metadata: Metadata = {
  title: "Ticket board · DCU Science & Health Society",
  description: "Resell a ticket safely, with a private chat and committee checks.",
  icons: { icon: `${BASE_PATH}/favicon.webp` },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const user = await currentUser().catch(() => null);
  return (
    <html lang="en" className={`${inter.variable} ${archivo.variable}`}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <header className="border-b border-navy/10 bg-white">
          <div className="container-page flex flex-wrap items-center justify-between gap-3 py-3">
            <Link href="/" className="inline-flex items-center gap-3 font-extrabold text-navy">
              <Image src={logo} alt="" width={40} height={40} className="rounded-full" />
              <span>Ticket board</span>
            </Link>
            <nav className="flex flex-wrap items-center gap-4 text-sm font-semibold">
              <Link href="/sell">Sell a ticket</Link>
              {user && <Link href="/my">My tickets</Link>}
              {user?.committee && <Link href="/committee">Committee</Link>}
              {user ? (
                <form
                  action={async () => {
                    "use server";
                    await signOut({ redirectTo: BASE_PATH });
                  }}
                >
                  <button type="submit" className="underline">
                    Sign out
                  </button>
                </form>
              ) : (
                <Link href="/signin">Sign in</Link>
              )}
            </nav>
          </div>
        </header>

        <main className="container-page flex-1 py-8 sm:py-12">{children}</main>

        <footer className="bg-navy py-6 text-sm text-white">
          <div className="container-page relative flex flex-wrap justify-between gap-3">
            <span>DCU Science &amp; Health Society</span>
            <span className="flex flex-wrap gap-5">
              <Link href="/privacy" className="text-white">
                Privacy
              </Link>
              <details>
                <summary className="cursor-pointer">Report an issue</summary>
                <ul className="absolute bottom-full right-4 mb-2 w-max rounded-lg bg-white p-3 text-navy shadow-lg">
                  <li>
                    <a href={REPORT_ISSUE_URL} target="_blank" rel="noreferrer" className="block py-1">
                      Instagram DM
                    </a>
                  </li>
                  <li>
                    <a href={`mailto:${REPORT_EMAIL}?subject=Ticket%20board%20issue`} className="block py-1">
                      Email {REPORT_EMAIL}
                    </a>
                  </li>
                </ul>
              </details>
              <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" className="text-white">
                Instagram
              </a>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
