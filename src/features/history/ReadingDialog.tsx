import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

import styles from "./ReadingDialog.module.css";

type Props = {
  title: string;
  description: string;
  busy?: boolean;
  failed?: boolean;
  children: ReactNode;
  onCancel: () => void;
};

export function ReadingDialog({ title, description, busy, failed, onCancel, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    if (failed) ref.current?.querySelector<HTMLElement>("[data-retry]")?.focus();
  }, [failed]);

  return (
    <dialog
      aria-labelledby="reading-dialog-title"
      aria-describedby="reading-dialog-description"
      className={styles.dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      ref={ref}
    >
      <h2 id="reading-dialog-title">{title}</h2>
      <p id="reading-dialog-description">{description}</p>
      {busy && <p role="status">Đang xóa…</p>}
      {failed && <p role="alert">Chưa xóa được. Dữ liệu vẫn còn.</p>}
      <div className={styles.actions}>{children}</div>
    </dialog>
  );
}
