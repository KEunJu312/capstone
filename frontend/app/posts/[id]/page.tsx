import ClientWrapper from "./ClientWrapper";

export function generateStaticParams() {
  return [{ id: '1' }]; 
}

// 👇 props를 통째로 쓰지 않고 params만 안전하게 꺼내서 넘깁니다.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const resolvedParams = await params;
  return <ClientWrapper params={resolvedParams} />;
}