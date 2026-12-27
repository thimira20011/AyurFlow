import type { Metadata } from "next";
import HeritageShell from "@/features/clinical/heritage-shell";
import SchedulingWorkspace from "@/features/scheduling/scheduling-workspace";

export const metadata: Metadata = {
  title: "Scheduling",
  description: "Rooms, availability, session booking and therapy delivery.",
};

export default function Page() {
  return <HeritageShell section="Scheduling"><SchedulingWorkspace /></HeritageShell>;
}
