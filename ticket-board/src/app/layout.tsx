import type { Metadata } from "next";
import { Archivo_Black, Inter } from "next/font/google";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import logo from "@/assets/logo.webp";
import { BASE_PATH, INSTAGRAM_URL } from "@/lib/config";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const archivo = Archivo_Black({ subsets: ["latin"], weight: "400", variable: "--font-archivo" });

export const metadata: Metadata = {
  title: "Ticket board · DCU Science & Health Society",
  description: "Post that you are buying or selling a ticket.",
  icons: { icon: `${BASE_PATH}/favicon.webp` },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${archivo.variable}`}>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        <header className="border-b border-navy/10 bg-white">
          <div className="container-page py-3">
            <Link href="/" className="inline-flex items-center gap-3 font-extrabold text-navy">
              <Image src={logo} alt="" width={40} height={40} className="rounded-full" />
              <span>Ticket board</span>
            </Link>
          </div>
        </header>

        <main className="container-page flex-1 py-8 sm:py-12">{children}</main>

        <footer className="bg-navy py-6 text-sm text-white">
          <div className="container-page flex flex-wrap justify-between gap-3">
            <span>DCU Science &amp; Health Society</span>
            <span className="flex gap-5">
              <Link href="/privacy" className="text-white">
                Privacy
              </Link>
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
