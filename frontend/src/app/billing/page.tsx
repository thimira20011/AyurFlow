import type { Metadata } from "next";
import { BillingWorkspace } from "@/features/billing/billing-workspace";
import HeritageShell from "@/features/clinical/heritage-shell";
import styles from "@/components/staff-surfaces.module.css";

export const metadata: Metadata = {
  title: "Billing",
  description: "Prepare treatment invoices, record deposits and review payment history.",
};

export default function BillingPage() {
  return <HeritageShell section="Billing"><section className={styles.page}>
    <BillingWorkspace />
  </section></HeritageShell>;
}
