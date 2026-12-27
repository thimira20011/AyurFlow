import Link from "next/link";
import styles from "@/features/administration/heritage.module.css";

export default function NotFound() {
  return (
    <main id="main" data-skip-target tabIndex={-1} className={`${styles.theme} ${styles.stateShell}`}>
      <section className={styles.stateCard} aria-labelledby="not-found-title">
        <p className={styles.eyebrow}>AYURFLOW</p>
        <h1 id="not-found-title">This page is not available.</h1>
        <p>Check the link or return to your staff workspace.</p>
        <Link className={styles.primary} href="/workspace">Return to workspace</Link>
      </section>
    </main>
  );
}
