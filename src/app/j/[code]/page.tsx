import { redirect } from "next/navigation";

/** Invite links and QR codes land here. */
export default async function JoinLink({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect(`/play/${code.toUpperCase()}`);
}
