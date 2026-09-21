import ClientWrapper from "./ClientWrapper";

export function generateStaticParams() {
  return [{ id: '1' }]; 
}

export default async function Page({ params }: any) {
  const resolvedParams = await params;
  return <ClientWrapper params={resolvedParams} />;
}