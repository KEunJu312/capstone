import "./globals.css";
import "./design-system.css";
import { connection } from "next/server";
import Navbar from "./components/Navbar";
import { ToastProvider } from './components/ToastContext'; 
import { DragonProvider } from "./components/DragonProvider";
import FloatingDragon from "./components/FloatingDragon";
import DesignProvider from "./components/DesignProvider";
import SiteFooter from "./components/SiteFooter";
import ServiceHelp from "./components/ServiceHelp";
import localFont from "next/font/local";

const brandFont = localFont({ src: "./fonts/PretendardVariable.woff2", variable: "--font-moyeoyong", display: "swap", preload: false, weight: "100 900" });

export const metadata = {
  title: '모여용',
  description: '캡스톤 디자인 프로젝트',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection(); // Per-request CSP nonce must never be baked into static HTML.
  return (
    <html lang="ko" data-theme="light" data-astryx-theme="neutral" className={brandFont.variable}>
      <body>
        <DesignProvider>
        <ToastProvider>
        <DragonProvider>
          <Navbar /> 
          <main>
            {children}
          </main>
          <SiteFooter />
          <FloatingDragon />
          <ServiceHelp />
        </DragonProvider>
        </ToastProvider>
        </DesignProvider>
      </body>
    </html>
  );
}
