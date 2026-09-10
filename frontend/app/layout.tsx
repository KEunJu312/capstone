import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Navbar from "./components/Navbar";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "우리동네 ON",
  description: "지역 주민들을 위한 커뮤니티 및 봉사활동 플랫폼",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ko">
      <body className={inter.className}>
        <Navbar />
        <div className="min-h-screen bg-gray-50 pb-12">
          {children}
        </div>
      </body>
    </html>
  );
}