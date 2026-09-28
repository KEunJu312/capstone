import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Navbar from "./components/Navbar";
import { ToastProvider } from './components/ToastContext'; // 🌟 경로에 맞게 임포트

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: '우리동네 ON',
  description: '캡스톤 디자인 프로젝트',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>
        <ToastProvider>
          <Navbar /> {/* 🌟 화면 상단에 네비게이션 바 원상 복구! */}
          <main className="pt-16"> {/* Navbar가 고정(fixed)이라면 콘텐츠가 가려지지 않게 여백 추가 */}
            {children}
          </main>
        </ToastProvider>
      </body>
    </html>
  );
}