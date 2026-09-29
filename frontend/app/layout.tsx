import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Navbar from "./components/Navbar";
import { ToastProvider } from './components/ToastContext'; 

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: '모여용',
  description: '캡스톤 디자인 프로젝트',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <ToastProvider>
          <Navbar /> 
          <main className="pt-16">
            {children}
          </main>
        </ToastProvider>
      </body>
    </html>
  );
}