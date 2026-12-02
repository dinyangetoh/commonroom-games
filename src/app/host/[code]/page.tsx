import { redirect } from "next/navigation";

/** The host console lives on the host's phone at /play/[code]. */
export default async function HostConsoleRedirect({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  redirect(`/play/${code.toUpperCase()}`);
}
