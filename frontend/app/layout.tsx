import "./globals.css";
import { connection } from "next/server";
import Navbar from "./components/Navbar";
import { ToastProvider } from './components/ToastContext'; 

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
          <Navbar /> 
          <main>
            {children}
          </main>
        </ToastProvider>
      </body>
    </html>
  );
}
