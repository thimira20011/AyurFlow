import type { Metadata } from "next";
import HeritageShell from "@/features/clinical/heritage-shell";
import InventoryWorkspace from "@/features/inventory/inventory-workspace";

export const metadata: Metadata = {
  title: "Inventory",
  description: "Botanical items, stock batches, flat recipes, preparations and traceability.",
};

export default function Page() {
  return (
    <HeritageShell section="Inventory">
      <InventoryWorkspace />
    </HeritageShell>
  );
}
