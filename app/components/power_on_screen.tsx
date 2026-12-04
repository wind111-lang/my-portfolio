import React, { useCallback, useEffect, useRef } from "react";

type PowerOnScreenProps = {
  onPowerOn: (withSound: boolean) => void;
};

export default function PowerOnScreen({ onPowerOn }: PowerOnScreenProps): React.ReactNode {
  const activatedRef = useRef(false);
  const activate = useCallback((withSound: boolean) => {
    if (activatedRef.current) return;
    activatedRef.current = true;
    onPowerOn(withSound);
  }, [onPowerOn]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.scrollTo({ top: 0, left: 0 });

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <main
      className="x68k-power-on-screen"
      aria-label="X68000 PORTFOLIO 電源待機中"
    >
      <div className="x68k-power-options">
        <button type="button" className="x68k-power-switch" onClick={() => activate(true)}>
          <span aria-hidden="true" />
          <strong>POWER ON</strong>
          <small>音ありで起動</small>
        </button>
        <button type="button" className="x68k-power-switch" onClick={() => activate(false)}>
          <span aria-hidden="true" />
          <strong>SILENT BOOT</strong>
          <small>音なしで起動</small>
        </button>
      </div>
    </main>
  );
}
