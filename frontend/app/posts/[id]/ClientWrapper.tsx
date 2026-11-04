"use client";

import dynamic from "next/dynamic";

// 👇 핵심: dynamic 뒤에 <{ params: { id: string } }> 를 붙여서 타입스크립트를 안심시킵니다.
const ClientPage = dynamic<{ params: { id: string } }>(
  () => import("./ClientPage"), 
  { ssr: false }
);

export default function ClientWrapper({ params }: { params: { id: string } }) {
  return <ClientPage params={params} />;
}