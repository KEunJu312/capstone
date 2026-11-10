import "./globals.css";
import { connection } from "next/server";
import Navbar from "./components/Navbar";
import { ToastProvider } from './components/ToastContext'; 
import { DragonProvider } from "./components/DragonProvider";
import FloatingDragon from "./components/FloatingDragon";

export const metadata = {
  title: '모여용',
  description: '캡스톤 디자인 프로젝트',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  await connection(); // Per-request CSP nonce must never be baked into static HTML.
  return (
    <html lang="ko">
      <body>
        <ToastProvider>
        <DragonProvider>
          <Navbar /> 
          <main>
            {children}
          </main>
          <FloatingDragon />
        </DragonProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
