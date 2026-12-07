import React, { useEffect } from "react";
import { createPortal } from "react-dom";

type SxConfirmDialogProps = {
  message: string;
  onExecute: () => void;
  onCancel: () => void;
};

export default function SxConfirmDialog({
  message,
  onExecute,
  onCancel,
}: SxConfirmDialogProps): React.ReactNode {
  useEffect(() => {
    const audio = new Audio("/pinpon.mp3");
    void audio.play().catch(() => {
      // 音声が再生できない環境でも確認画面はそのまま使える。
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel]);

  return createPortal(
    <div
      className="x-dialog-overlay"
      onClick={onCancel}
      role="presentation"
    >
      <div
        className="x-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-label={message}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="x-dialog-main">
          <span className="x-dialog-icon">
            <img src="/images/car_flag_icon.png" alt="" width={110} height={54} />
          </span>
          <p>{message}</p>
        </div>
        <div className="x-dialog-buttons">
          <button type="button" className="x-dialog-default" onClick={onExecute} autoFocus>実行</button>
          <button type="button" onClick={onCancel}>取消</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
