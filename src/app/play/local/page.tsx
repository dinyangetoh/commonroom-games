import { redirect } from "next/navigation";

/** Old WordShift pass-and-play: now a one-device game night. */
export default function LegacyLocalPlay() {
  redirect("/host?setup=local&game=wordshift");
}
