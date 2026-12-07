import React, { useEffect, useState } from "react";

type BootScreenProps = {
  onComplete: () => void;
};

const SPLASH_DURATION_MS = 5000;
const SPLASH_SCROLL_GRACE_MS = 3000;
const BLACKOUT_DURATION_MS = 2000;

export default function BootScreen({ onComplete }: BootScreenProps): React.ReactNode {
  const [stage, setStage] = useState<"splash" | "blackout">("splash");
  const screenRef = React.useRef<HTMLElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.scrollTo({ top: 0, left: 0 });

    const screen = screenRef.current;
    screen?.focus({ preventScroll: true });

    const earliestBlackout = performance.now() + SPLASH_DURATION_MS;
    let blackoutTimer: number | undefined;
    const beginBlackout = () => {
      screen?.removeEventListener("scroll", extendSplash);
      setStage("blackout");
      blackoutTimer = window.setTimeout(onComplete, BLACKOUT_DURATION_MS);
    };
    let splashTimer = window.setTimeout(beginBlackout, SPLASH_DURATION_MS);

    function extendSplash() {
      window.clearTimeout(splashTimer);
      splashTimer = window.setTimeout(
        beginBlackout,
        Math.max(earliestBlackout - performance.now(), SPLASH_SCROLL_GRACE_MS),
      );
    }

    screen?.addEventListener("scroll", extendSplash, { passive: true });

    return () => {
      window.clearTimeout(splashTimer);
      window.clearTimeout(blackoutTimer);
      screen?.removeEventListener("scroll", extendSplash);
      document.body.style.overflow = previousOverflow;
    };
  }, [onComplete]);

  return (
    <main ref={screenRef} className="x68k-boot-screen" tabIndex={-1} aria-label="システム起動中" aria-busy="true">
      {stage === "splash" ? (
        <section className="x68k-custom-splash" aria-live="polite">
          <div className="x68k-splash-card">
            <div className="x68k-paw-mark" aria-hidden="true">
              <span className="toe toe-1" />
              <span className="toe toe-2" />
              <span className="toe toe-3" />
              <span className="toe toe-4" />
              <span className="pad" />
            </div>
            <div className="x68k-splash-copy">
              <div className="x68k-splash-brand">
                <span>ＰＥＲＳＯＮＡＬ ＷＯＲＫＳＴＡＴＩＯＮ</span>
                <span className="x68k-splash-logo">
                  <span className="x68k-splash-logo-crop">
                    <img
                      src={`${import.meta.env.BASE_URL}images/x68000-logo.jpg`}
                      alt="SHARP X68000"
                      width={285}
                      height={100}
                    />
                  </span>
                  <small>ＰＯＲＴＦＯＬＩＯ</small>
                  <span className="x68k-splash-clock">－ ＨＩＧＨ ＣＬＯＣＫ －</span>
                </span>
              </div>
              <dl className="x68k-splash-specs">
                <div><dt>ＨＯＳＴＮＡＭＥ：</dt><dd>ＰＯＲＴＦＯＬＩＯ</dd></div>
                <div><dt>ＯＷＮＥＲ：</dt><dd>ＳＨＯＴＡ ＴＳＵＴＳＵＩ</dd></div>
                <div><dt>ＯＳ：</dt><dd>Ｈｕｍａｎ６８ｋ Ｖｅｒｓｉｏｎ ３．０２</dd></div>
              </dl>
              <p className="x68k-splash-motto">ＰＯＷＥＲ ＴＯ ＭＡＫＥ ＹＯＵＲ ＤＲＥＡＭ ＣＯＭＥ ＴＲＵＥ．</p>
              <p className="x68k-splash-secret">ＦＯＲＥＶＥＲ Ｘ６８０００ <span className="x68k-splash-secret-sub">（ＦＯＲＥＶＥＲＸ６８Ｋ） ！</span></p>
              <p className="x68k-splash-wait">ＰＬＥＡＳＥ ＷＡＩＴ．．．</p>
            </div>
          </div>
        </section>
      ) : (
        <section className="x68k-boot-blackout" aria-label="画面暗転中" />
      )}
    </main>
  );
}
