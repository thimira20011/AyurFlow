"use client";

import Link from "next/link";
import styles from "@/features/administration/heritage.module.css";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" data-skip-target tabIndex={-1} className={`${styles.theme} ${styles.stateShell}`}>
      <section role="alert" className={styles.stateCard} aria-labelledby="app-error-title">
        <p className={styles.eyebrow}>AYURFLOW</p>
        <h1 id="app-error-title">Something went wrong on this screen.</h1>
        <p>Your saved records remain unaffected. Reload this view or return to your workspace.</p>
        <div className={styles.dialogActions}>
          <button type="button" className={styles.primary} onClick={() => reset()}>Try again</button>
          <Link className={styles.secondary} href="/workspace">Return to workspace</Link>
        </div>
      </section>
    </main>
  );
}
