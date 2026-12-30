import React, { useEffect, useState } from "react";
import Header, { X68000Mark } from "~/components/header";
import AboutSection from "~/components/about_section";
import ProfileSection from "~/components/profile_section";
import CareerSection from "~/components/career_section";
import TechStackSection from "~/components/tech_stack_section";
import BlogSection from "~/components/blog_section";
import WeblogSection from "~/components/weblog_section";
import Footer from "~/components/footer";
import ScrollToTop from "~/components/scroll_to_top";
import SpeakSection from "~/components/speak_section";
import CommandView from "~/components/command_view";
import SxConfirmDialog from "~/components/sx_confirm_dialog";
import BootScreen from "~/components/boot_screen";
import PowerOnScreen from "~/components/power_on_screen";
import ShutdownScreen from "~/components/shutdown_screen";
import { playMorningMusic } from "~/lib/morning_music_player";
import { pickBonusTrack, playBonusTrack } from "~/lib/fanfare";
import { playShutdownSound } from "~/lib/shutdown_sound";

export default function Index(): React.ReactNode {
  const [mode, setMode] = useState<"command" | "gui">("command");
  const [confirmingShutdown, setConfirmingShutdown] = useState(false);
  const [confirmingWeblog, setConfirmingWeblog] = useState(false);
  const [startupPhase, setStartupPhase] = useState<"power" | "system" | "command" | "ready">("power");
  const [systemExitAction, setSystemExitAction] = useState<"shutdown" | "reboot" | null>(null);
  const leavingForShutdown = React.useRef(false);
  const shutdownAudioRef = React.useRef<AudioContext | null>(null);
  const shutdownSoundFinishedRef = React.useRef<Promise<void> | null>(null);
  const isPoweringOnRef = React.useRef(false);
  const bootAudioContextRef = React.useRef<AudioContext | null>(null);
  const stopBootMusicRef = React.useRef<(() => void) | null>(null);
  const guiAudioContextRef = React.useRef<AudioContext | null>(null);
  const stopGuiFanfareRef = React.useRef<(() => void) | null>(null);

  const stopBootAudio = React.useCallback(() => {
    stopBootMusicRef.current?.();
    stopBootMusicRef.current = null;
    const context = bootAudioContextRef.current;
    bootAudioContextRef.current = null;
    if (context && context.state !== "closed") {
      void context.close();
    }
  }, []);

  const [bonusTitle, setBonusTitle] = useState<string | null>(null);
  const stopCommandMusicRef = React.useRef<(() => void) | null>(null);

  const stopGuiAudio = React.useCallback(() => {
    const context = guiAudioContextRef.current;
    guiAudioContextRef.current = null;
    stopGuiFanfareRef.current?.();
    stopGuiFanfareRef.current = null;
    setBonusTitle(null);
    if (context && context.state !== "closed") {
      window.setTimeout(() => void context.close(), 50);
    }
  }, []);

  useEffect(() => {
    if (mode !== "gui") stopGuiAudio();
  }, [mode, stopGuiAudio]);

  const toggleBonus = React.useCallback(async () => {
    if (guiAudioContextRef.current) {
      stopGuiAudio();
      return;
    }
    try {
      const context = new AudioContext({ latencyHint: "interactive" });
      guiAudioContextRef.current = context;
      const track = pickBonusTrack();
      setBonusTitle(track.title);
      if (context.state === "suspended") await context.resume();
      if (guiAudioContextRef.current !== context) return;
      stopBootAudio();
      stopCommandMusicRef.current?.();
      stopCommandMusicRef.current = null;
      stopGuiFanfareRef.current = playBonusTrack(context, track, () => {
        if (guiAudioContextRef.current !== context) return;
        stopGuiFanfareRef.current = null;
        stopGuiAudio();
      });
    } catch {
      stopGuiAudio();
    }
  }, [stopBootAudio, stopGuiAudio]);

  const powerOn = React.useCallback((withSound: boolean) => {
    if (isPoweringOnRef.current) return;
    isPoweringOnRef.current = true;

    const showSplash = () => setStartupPhase("system");
    if (!withSound) {
      showSplash();
      return;
    }

    try {
      const context = new AudioContext({ latencyHint: "playback" });
      bootAudioContextRef.current = context;

      const startBootMusic = () => {
        if (bootAudioContextRef.current !== context || context.state === "closed") return;
        stopBootMusicRef.current = playMorningMusic(context, () => {
          if (bootAudioContextRef.current !== context) return;
          stopBootMusicRef.current = null;
          stopBootAudio();
        });
      };

      if (context.state === "suspended") {
        // Mobile browsers only unlock Web Audio from a completed user gesture.
        // Resume inside the tap/click handler, then schedule the track once active.
        void context.resume().then(startBootMusic).catch(stopBootAudio);
      } else {
        startBootMusic();
      }
      showSplash();
    } catch {
      showSplash();
    }
  }, [stopBootAudio]);

  const beginCommandStartup = React.useCallback(() => {
    setStartupPhase("command");
  }, []);

  const completeStartup = React.useCallback(() => {
    setStartupPhase("ready");
  }, []);

  const stopShutdownAudio = React.useCallback(() => {
    const context = shutdownAudioRef.current;
    shutdownAudioRef.current = null;
    shutdownSoundFinishedRef.current = null;
    if (context && context.state !== "closed") {
      void context.close();
    }
  }, []);

  const beginSystemExit = React.useCallback((action: "shutdown" | "reboot") => {
    stopBootAudio();
    if (action === "shutdown") {
      try {
        const context = new AudioContext({ latencyHint: "interactive" });
        shutdownAudioRef.current = context;
        const playSound = async () => {
          if (context.state === "suspended") await context.resume();
          if (shutdownAudioRef.current === context) await playShutdownSound(context);
        };
        shutdownSoundFinishedRef.current = playSound().catch(() => {
          if (shutdownAudioRef.current === context) stopShutdownAudio();
        });
      } catch {
        stopShutdownAudio();
      }
    }
    setSystemExitAction(action);
  }, [stopBootAudio, stopShutdownAudio]);

  const completeSystemExit = React.useCallback(() => {
    stopShutdownAudio();
    if (systemExitAction === "reboot") {
      isPoweringOnRef.current = false;
      setMode("command");
      setStartupPhase("power");
      setSystemExitAction(null);
      return;
    }

    leavingForShutdown.current = true;
    const isMobileDevice = window.matchMedia("(pointer: coarse)").matches
      || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobileDevice) {
      window.location.replace("https://www.google.com/");
      return;
    }
    window.location.assign("https://www.google.com/");
  }, [stopShutdownAudio, systemExitAction]);

  const executeGuiShutdown = React.useCallback(() => {
    setConfirmingShutdown(false);
    leavingForShutdown.current = true;
    const isMobileDevice = window.matchMedia("(pointer: coarse)").matches
      || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobileDevice) {
      window.location.replace("https://www.google.com/");
      return;
    }
    window.location.assign("https://www.google.com/");
  }, []);

  const handleGuiShortcut = React.useCallback((
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string,
  ) => {
    event.preventDefault();
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  useEffect(() => {
    const resetShutdownAfterHistoryRestore = () => {
      if (!leavingForShutdown.current) return;
      leavingForShutdown.current = false;
      stopBootAudio();
      stopShutdownAudio();
      isPoweringOnRef.current = false;
      setMode("command");
      setStartupPhase("power");
      setSystemExitAction(null);
    };

    window.addEventListener("pageshow", resetShutdownAfterHistoryRestore);
    return () => window.removeEventListener("pageshow", resetShutdownAfterHistoryRestore);
  }, [stopBootAudio, stopShutdownAudio]);

  useEffect(() => () => {
    stopBootAudio();
    stopGuiAudio();
    stopShutdownAudio();
  }, [stopBootAudio, stopGuiAudio, stopShutdownAudio]);

  useEffect(() => {
    if (mode === "gui") {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [mode]);

  useEffect(() => {
    if (startupPhase !== "ready" || systemExitAction !== null) return;

    const handleFunctionKey = (event: KeyboardEvent) => {
      if (event.key === "F1") {
        event.preventDefault();
        setMode("command");
      }
      if (event.key === "F2") {
        event.preventDefault();
        setMode("gui");
      }
    };

    window.addEventListener("keydown", handleFunctionKey);
    return () => window.removeEventListener("keydown", handleFunctionKey);
  }, [startupPhase, systemExitAction]);

  if (startupPhase === "power") {
    return <PowerOnScreen onPowerOn={powerOn} />;
  }

  if (startupPhase === "system") {
    return <BootScreen onComplete={beginCommandStartup} />;
  }

  if (systemExitAction !== null) {
    return (
      <ShutdownScreen
        command={systemExitAction === "reboot" ? "REBOOT" : "SHUTDOWN"}
        onComplete={completeSystemExit}
        soundFinished={shutdownSoundFinishedRef.current}
      />
    );
  }

  return (
    <div className="site-shell" data-mode={mode}>
      <Header mode={mode} onModeChange={setMode} disabled={startupPhase !== "ready"} />
      <CommandView
        onModeChange={setMode}
        isInitializing={startupPhase === "command"}
        onInitializationComplete={completeStartup}
        isActive={mode === "command"}
        stopMusicRef={stopCommandMusicRef}
        onMusicPlaybackStart={stopBootAudio}
        onSystemExit={beginSystemExit}
      />
      {mode === "gui" && (
        <div className="sx-workspace">
          <aside className="sx-icon-rail" aria-label="SX-WINDOW デスクトップ">
            <button
              type="button"
              className="sx-rail-logo"
              onClick={toggleBonus}
              aria-pressed={bonusTitle !== null}
              aria-label={bonusTitle ? `XPOWER ${bonusTitle} を停止` : "XPOWER ボーナス曲を再生"}
              title={bonusTitle ?? "ボーナス曲を再生"}
            >
              <X68000Mark />
              <span>XPOWER</span>
            </button>
            <a href="#profile" onClick={(event) => handleGuiShortcut(event, "profile")}><span className="sx-drive-icon"><small>2HD</small>A:</span><span>PROFILE</span></a>
            <a href="#career" onClick={(event) => handleGuiShortcut(event, "career")}><span className="sx-file-icon" aria-hidden="true">C</span><span>CAREER</span></a>
            <a href="#tech" onClick={(event) => handleGuiShortcut(event, "tech")}><span className="sx-drive-icon sx-drive-b"><small>2HD</small>B:</span><span>TECH</span></a>
            <a href="#articles" onClick={(event) => handleGuiShortcut(event, "articles")}><span className="sx-file-icon" aria-hidden="true">T</span><span>ARTICLES</span></a>
            <a href="#blog" onClick={(event) => handleGuiShortcut(event, "blog")}><span className="sx-file-icon" aria-hidden="true">B</span><span>BLOG</span></a>
            <a href="#speak" onClick={(event) => handleGuiShortcut(event, "speak")}><span className="sx-file-icon" aria-hidden="true">S</span><span>SPEAK</span></a>
            <button type="button" onClick={() => setMode("command")}>
              <span className="sx-terminal-icon" aria-hidden="true">A&gt;</span><span>COMMAND.X</span>
            </button>
            <button type="button" onClick={() => setConfirmingWeblog(true)}>
              <span className="sx-flag-icon" aria-hidden="true"><img src="/images/weblog_icon.png" alt="" /></span><span>WEBLOG</span>
            </button>
            <button type="button" onClick={() => setConfirmingShutdown(true)}>
              <span className="sx-flag-icon" aria-hidden="true"><img src="/images/car_flag_icon.png" alt="" /></span><span>SHUTDOWN</span>
            </button>
          </aside>
          <main className="desktop-grid" id="top">
            <AboutSection />
            <ProfileSection />
            <CareerSection />
            <TechStackSection />
            <BlogSection />
            <WeblogSection />
            <SpeakSection />
          </main>
        </div>
      )}
      {mode === "gui" && (
        <>
          <Footer />
          <ScrollToTop />
        </>
      )}
      {mode === "gui" && confirmingWeblog && (
        <SxConfirmDialog
          message="個人ブログを新しいタブで表示します。"
          onExecute={() => {
            setConfirmingWeblog(false);
            window.open("https://blog.wind111.dev", "_blank", "noopener,noreferrer");
          }}
          onCancel={() => setConfirmingWeblog(false)}
        />
      )}
      {mode === "gui" && confirmingShutdown && (
        <SxConfirmDialog
          message="終了します。"
          onExecute={executeGuiShutdown}
          onCancel={() => setConfirmingShutdown(false)}
        />
      )}
    </div>
  );
}
