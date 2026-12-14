"use client";

import { QRCodeSVG } from "qrcode.react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { ROLES } from "@shared/roles";
import type { Locale } from "@shared/types";
import type { ClientState, PlayerView } from "@shared/views";
import { BetResults } from "@/components/Betting";
import { RolesGrid, Timeline, WinnerBanner } from "@/components/GameOver";
import { useJoinUrl } from "@/components/host/HostLobby";
import { SceneArt } from "@/components/art/Woodcut";
import { CardBack, RevealCard, RoleArt } from "@/components/art/Tarot";
import { VoteBreakdown, nominationOutcomeLine } from "@/components/VoteBreakdown";
import { Avatar, LangSwitch, PhaseIn, Spinner, StyledName, TimerDisplay, phaseKeyOf } from "@/components/ui";
import { translatorFor, useLocale, useT, type T } from "@/lib/i18n";
import { emitAck, storage, watchPasswordKey } from "@/lib/socket";
import { getAuth, loadLocalProfile, saveLocalProfile } from "@/lib/account";
import { SocialPanel } from "@/components/SocialPanel";
import { useRoomState } from "@/lib/useRoom";
import { SfxToggle } from "@/components/Sfx";
import { ProphecyEnd, ProphecyPanel, prophecyPending } from "@/components/Prophecy";

/** Renders a message in the screen language, plus the other language when bilingual. */
function Bi({
  k,
  params,
  className = "",
  sub = "text-[0.55em] font-normal text-white/50",
  as: Tag = "div",
}: {
  k: string;
  params?: Record<string, string | number>;
  className?: string;
  sub?: string;
  as?: "div" | "h1" | "h2" | "p";
}) {
  const { locale } = useLocale();
  const bilingual = useBilingual();
  const other: Locale = locale === "vi" ? "en" : "vi";
  const tr = (l: Locale) => {
    const tt = translatorFor(l);
    const p = { ...params };
    // Role ids passed as `role` get translated per language.
    if (typeof p.role === "string" && p.role in ROLES) p.role = tt(`roles.${p.role}.name`);
    return tt(k, p);
  };
  return (
    <Tag className={className}>
      {tr(locale)}
      {bilingual && <span className={`block ${sub}`}>{tr(other)}</span>}
    </Tag>
  );
}

const BilingualCtx = createContext(false);
const useBilingual = () => useContext(BilingualCtx);
/** True on the watch page: one person on their own device, not a room's shared screen. */
const SpectatorCtx = createContext(false);
const useSpectator = () => useContext(SpectatorCtx);

/**
 * The shared screen of a room. `spectate`: someone watching a running game
 * from their own device; same picture, plus the chat box (they talk in the
 * dead players' chat).
 */
export default function ScreenApp({ code, spectate = false }: { code: string; spectate?: boolean }) {
  const t = useT();
  const { suggestLocale } = useLocale();
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const watch = useCallback(async () => {
    if (!spectate) {
      const res = await emitAck<{ locale: Locale }>("screen:watch", { code });
      if (!res.ok && res.error === "err.roomNotFound") setNotFound(true);
      return;
    }
    const profile = loadLocalProfile();
    const res = await emitAck("spectator:watch", {
      code,
      name: profile?.name,
      avatar: profile?.avatar,
      password: storage.get<string>(watchPasswordKey(code)) ?? "",
      authToken: getAuth()?.token,
    });
    if (res.ok) setError(null);
    else if (res.error === "err.roomNotFound") setNotFound(true);
    else setError(res.error ?? "err.server");
  }, [code, spectate]);
  const { state, offset } = useRoomState(watch);
  const roomLocale = state?.roomLocale;
  useEffect(() => {
    if (roomLocale) suggestLocale(roomLocale);
  }, [roomLocale, suggestLocale]);

  // A guest nobody has asked for a name yet: ask here, then go straight to the game.
  if (spectate && !notFound && error === "err.nameRequired") return <WatchName code={code} onNamed={watch} />;

  if (spectate && (error || notFound))
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="text-5xl">👁️</div>
        <p className="text-lg">{notFound ? t("screen.notFound") : t(error!)}</p>
        <a className="btn-gold" href="/lobby">
          {t("watch.back")}
        </a>
      </main>
    );

  const screen = (
    <SpectatorCtx.Provider value={spectate}>
    <BilingualCtx.Provider value={!spectate && !!state?.settings.bilingualScreen}>
    <div className="flex min-h-dvh flex-col">
      {(!state || state.phase.kind === "lobby") && <LangSwitch />}
      {!spectate && (
        <div className="fixed top-3 right-3 z-40">
          <SfxToggle className="btn-ghost btn-sm bg-night-900/80 px-2" />
        </div>
      )}
      <div className={`fixed top-3 z-40 font-display text-lg font-black text-moon/70 ${!state || state.phase.kind === "lobby" ? "left-28" : "left-4"}`}>
        <span className={spectate ? "max-sm:hidden" : ""}>{t("app.name")} · </span>
        <span className="font-mono text-gold">{code}</span>
      </div>
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-20 text-center sm:px-6">
        {notFound ? (
          <p className="text-3xl">{t("screen.notFound")}</p>
        ) : !state ? (
          <Spinner />
        ) : (
          <PhaseIn phaseKey={phaseKeyOf(state.phase)} className="flex w-full flex-1 flex-col items-center justify-center">
            <ScreenBody state={state} offset={offset} t={t} />
          </PhaseIn>
        )}
      </main>
    </div>
    </BilingualCtx.Provider>
    </SpectatorCtx.Provider>
  );
  if (!spectate) return screen;
  return <Spectating state={state} code={code} screen={screen} />;
}

/** Asks a guest for the name the dead players' chat shows, and keeps it for next time. */
function WatchName({ code, onNamed }: { code: string; onNamed: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-20">
      <LangSwitch />
      <form
        className="card flex w-full max-w-sm flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || busy) return;
          setBusy(true);
          saveLocalProfile({ ...loadLocalProfile(), name: name.trim() });
          await onNamed();
          setBusy(false);
        }}
      >
        <h1 className="text-center font-display text-xl font-black text-moon">
          👁️ {t("watch.nameTitle")} <span className="font-mono text-gold">{code}</span>
        </h1>
        <div>
          <label className="ui-label" htmlFor="watch-name">
            {t("player.yourName")}
          </label>
          <input
            id="watch-name"
            className="ui-input"
            value={name}
            maxLength={24}
            autoComplete="nickname"
            enterKeyHint="go"
            autoFocus
            placeholder={t("player.namePlaceholder")}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="mt-2 text-sm text-white/60">{t("watch.nameHint")}</p>
        </div>
        <button className="btn-gold w-full" disabled={!name.trim() || busy}>
          {t("watch.nameGo")}
        </button>
        <a className="btn-ghost w-full" href="/lobby">
          {t("watch.back")}
        </a>
      </form>
    </main>
  );
}

/** The watch page: the screen, a bar saying you are watching, and the chat box. */
function Spectating({ state, code, screen }: { state: ClientState | null; code: string; screen: React.ReactNode }) {
  const t = useT();
  const [chatOpen, setChatOpen] = useState(false);
  const [prophecyOpen, setProphecyOpen] = useState(false);
  const canBet = !!state?.prophecy?.canBet;
  return (
    <div className="lg:flex lg:h-dvh">
      <div className="relative min-w-0 lg:flex-1 lg:overflow-y-auto">
        <div className="fixed top-2 right-[calc(0.75rem+var(--sar))] z-40 flex items-center gap-2 sm:top-3 lg:absolute">
          <span className="chip max-sm:hidden bg-night-900/80 text-sky-200">👁️ {t("watch.badge")}</span>
          <SfxToggle className="btn-ghost btn-sm bg-night-900/80 px-2" />
          <a className="btn-ghost btn-sm bg-night-900/80" href="/lobby">
            {t("watch.leave")}
          </a>
        </div>
        {screen}
      </div>
      {state && (
        <>
          <aside className="hidden h-dvh w-[400px] shrink-0 border-l border-gold/20 p-2 lg:flex">
            <SocialPanel state={state} viewer="spectator" className="min-h-0 flex-1" />
          </aside>
          <button
            type="button"
            className="btn-gold fixed right-[calc(1rem+var(--sar))] bottom-[calc(1rem+var(--sab))] z-40 rounded-full px-4 py-3 shadow-xl lg:hidden"
            onClick={() => setChatOpen(true)}
          >
            💬 {t("watch.chat")}
          </button>
          {canBet && (
            <button
              type="button"
              className="btn fixed bottom-[calc(1rem+var(--sab))] left-[calc(1rem+var(--sal))] z-40 rounded-full bg-violet-500 px-4 py-3 font-bold text-white shadow-xl hover:bg-violet-400"
              onClick={() => setProphecyOpen(true)}
            >
              🔮 {t("prophecy.button")}
              {prophecyPending(state) && <span className="absolute -top-1 -right-1 h-3 w-3 animate-pulse rounded-full bg-gold ring-2 ring-night-950" />}
            </button>
          )}
          {prophecyOpen && canBet && (
            <div className="fixed inset-0 z-50 flex justify-center bg-night-950 p-2 pb-[calc(0.5rem+var(--sab))]">
              <div className="flex w-full max-w-lg flex-col gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="min-w-0 flex-1 truncate font-display text-lg font-black text-moon">🔮 {t("prophecy.title")}</h2>
                  <button className="btn-ghost btn-sm" onClick={() => setProphecyOpen(false)} aria-label={t("common.close")}>
                    ✕
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <ProphecyPanel state={state} />
                </div>
              </div>
            </div>
          )}
          {chatOpen && (
            <div className="fixed inset-0 z-50 flex flex-col gap-2 bg-night-950 p-2 pb-[calc(0.5rem+var(--sab))] lg:hidden">
              <div className="flex items-center gap-2">
                <h2 className="min-w-0 flex-1 truncate font-display text-lg font-black text-moon">
                  👁️ {t("watch.badge")} · <span className="font-mono text-gold">{code}</span>
                </h2>
                <button className="btn-ghost btn-sm" onClick={() => setChatOpen(false)} aria-label={t("common.close")}>
                  ✕
                </button>
              </div>
              <SocialPanel state={state} viewer="spectator" className="min-h-0 flex-1" />
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PlayerBubble({ p, size = "lg" }: { p: PlayerView; size?: "lg" | "xl" }) {
  return (
    <div className="rise flex w-28 flex-col items-center gap-1">
      <Avatar p={p} size={size} />
      <span className={`line-clamp-2 text-lg leading-tight font-semibold ${p.alive ? "" : "text-white/40"}`}><StyledName p={p} /></span>
    </div>
  );
}

function Progress({ state }: { state: ClientState }) {
  const v = state.vote;
  if (!v) return null;
  return (
    <div className="w-full max-w-2xl">
      <Bi k="screen.votesIn" params={{ voted: v.voted, eligible: v.eligible }} className="mb-3 text-4xl font-bold" />
      <div className="h-4 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-gold transition-[width] duration-500" style={{ width: `${v.eligible ? (v.voted / v.eligible) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

function ScreenBody({ state, offset, t }: { state: ClientState; offset: number; t: T }) {
  const players = new Map(state.players.map((p) => [p.id, p]));
  const k = state.phase.kind;
  const spectator = useSpectator();
  // The shared screen is read from across the room; a spectator holds their own device.
  const title = spectator
    ? "font-display text-4xl font-black text-moon md:text-6xl"
    : "font-display text-4xl font-black text-moon sm:text-6xl md:text-7xl";
  const bigTimer = spectator ? "text-7xl leading-none md:text-9xl" : "text-8xl leading-none sm:text-[10rem]";

  switch (k) {
    case "lobby":
      return spectator ? <WatchLobby state={state} /> : <LobbyScreen state={state} />;
    case "roleReveal":
      return (
        <div className="flex flex-col items-center gap-8">
          <CardBack className="h-64 w-auto" />
          <Bi k={spectator ? "watch.lookAtRole" : "screen.lookAtRole"} className={title} />
        </div>
      );
    case "night": {
      const role = state.night.stepRole;
      return (
        <div className="flex flex-col items-center gap-8">
          <SceneArt scene="night" className="w-full max-w-2xl" />
          <Bi k="phase.night" params={{ n: state.phase.night }} className={title} />
          {role ? (
            <Bi k="screen.awake" params={{ role }} className="text-4xl text-white/80" />
          ) : (
            <Bi k="screen.everyoneSleeps" className="text-4xl text-white/80" />
          )}
          {role && <RoleArt role={role} className="h-48 w-auto" />}
        </div>
      );
    }
    case "dawn":
      return (
        <div className="flex flex-col items-center gap-8">
          <SceneArt scene="dawn" className="w-full max-w-xl" />
          <Bi k="phase.dawn" params={{ n: state.phase.day }} className={title} />
          {state.lastDeaths.length ? (
            <>
              <Bi k="player.diedLastNight" className="text-3xl text-white/70" />
              <div className="flex flex-wrap justify-center gap-6">
                {state.lastDeaths
                  .map((d) => players.get(d.playerId))
                  .map(
                    (p, i) =>
                      p && (
                        <div key={p.id} className="flex flex-col items-center gap-3">
                          <PlayerBubble p={p} size="xl" />
                          <RevealCard role={p.roleId} delay={0.4 + i * 0.25} className="h-40" />
                        </div>
                      ),
                  )}
              </div>
            </>
          ) : (
            <Bi k="player.peacefulNight" className="text-4xl text-emerald-300" />
          )}
        </div>
      );
    case "hunter": {
      const hunter = state.hunterId ? players.get(state.hunterId) : null;
      const shot = state.hunterShot ? players.get(state.hunterShot) : null;
      return (
        <div className="flex flex-col items-center gap-8">
          <SceneArt scene="hunter" className="w-full max-w-md" />
          {hunter && <Bi k="script.hunter" params={{ name: hunter.name }} className="max-w-4xl text-4xl font-bold" />}
          {state.hunterShot === null ? (
            <Bi k="player.hunterWaiting" className="text-3xl text-white/60 flicker" />
          ) : shot ? (
            <>
              <PlayerBubble p={shot} size="xl" />
              <Bi k="script.hunterShot" params={{ name: shot.name }} className="text-3xl text-blood-light" />
            </>
          ) : (
            <Bi k="script.hunterMissed" className="text-3xl" />
          )}
        </div>
      );
    }
    case "discussion":
      return (
        <div className="flex w-full max-w-3xl flex-col items-center gap-8">
          <Bi k="phase.discussion" className={title} />
          <TimerDisplay timer={state.timer} offset={offset} className={bigTimer} />
          <AliveRow state={state} />
        </div>
      );
    case "nominate":
      return (
        <div className="flex w-full flex-col items-center gap-10">
          <Bi
            k={
              state.vote?.candidates
                ? spectator ? "watch.revoteTitle" : "player.revoteTitle"
                : spectator ? "watch.nominateTitle" : "player.nominateTitle"
            }
            className={title}
          />
          <Progress state={state} />
          <Bi k="screen.waitingVotes" className="text-2xl text-white/50" />
        </div>
      );
    case "nominateResult": {
      const outcome = nominationOutcomeLine(state);
      return (
        <div className="flex w-full flex-col items-center gap-8">
          <Bi k="phase.nominateResult" className={title} />
          {outcome && <Bi k={outcome.k} params={outcome.params} className="max-w-5xl text-3xl font-bold text-gold" />}
          <VoteBreakdown state={state} t={t} size="lg" />
        </div>
      );
    }
    case "defense":
      return (
        <div className="flex w-full max-w-5xl flex-col items-center gap-8">
          <Bi k="phase.defense" className={title} />
          <NominationBars state={state} players={players} />
          <TimerDisplay timer={state.timer} offset={offset} className="text-7xl sm:text-8xl" />
        </div>
      );
    case "verdict": {
      const p = state.vote?.nomineeId ? players.get(state.vote.nomineeId) : null;
      return (
        <div className="flex w-full flex-col items-center gap-8">
          {p && <PlayerBubble p={p} size="xl" />}
          {p && <Bi k="player.verdictTitle" params={{ name: p.name }} className={title} />}
          {spectator ? (
            <Bi k="watch.verdictVoting" className="text-2xl text-white/70" />
          ) : (
            <div className="flex gap-6 text-3xl font-black">
              <span className="rounded-lg bg-blood px-6 py-3">🪢 {t("player.execute")}</span>
              <span className="rounded-lg bg-emerald-500 px-6 py-3 text-night-950">🕊️ {t("player.spare")}</span>
            </div>
          )}
          <Progress state={state} />
        </div>
      );
    }
    case "verdictResult": {
      const r = state.verdicts[state.verdicts.length - 1];
      if (!r) return null;
      const p = players.get(r.nomineeId);
      return (
        <div className="flex w-full max-w-4xl flex-col items-center gap-6">
          <div className="flex items-center gap-6">
            <SceneArt scene={r.executed ? "execute" : "spare"} className="w-72" />
            {p && <PlayerBubble p={p} size="xl" />}
            {p?.roleId && (r.executed || r.idiotRevealed) && <RevealCard role={p.roleId} delay={0.4} className="h-48" />}
          </div>
          <Bi
            k={r.idiotRevealed ? "player.idiotRevealed" : r.executed ? "screen.executed" : "screen.spared"}
            className={`font-display text-5xl font-black sm:text-7xl ${r.idiotRevealed ? "text-teal-300" : r.executed ? "text-blood-light" : "text-emerald-300"}`}
          />
          {r.idiotRevealed && <Bi k="player.idiotRevealedDesc" params={{ name: p?.name ?? "?" }} className="text-3xl text-teal-200" />}
          <div className="flex gap-10 text-4xl font-black sm:text-5xl">
            <span className="text-blood-light">🪢 {r.execute}</span>
            <span className="text-emerald-300">🕊️ {r.spare}</span>
          </div>
          <VoteBreakdown state={state} t={t} size="lg" />
          {r.deaths
            .filter((d) => d.playerId !== r.nomineeId)
            .map((d) => (
              <p key={d.playerId} className="text-3xl text-pink-300">
                💔 {players.get(d.playerId)?.name}
              </p>
            ))}
        </div>
      );
    }
    case "gameOver":
      return (
        <div className="grid w-full max-w-7xl gap-10 text-left lg:grid-cols-[1.4fr_1fr]">
          <div className="flex flex-col gap-8">
            <WinnerBanner state={state} t={t} big />
            <ProphecyEnd state={state} big />
            <RolesGrid state={state} />
            <BetResults state={state} />
          </div>
          {state.log && (
            <div className="card max-h-[70dvh] overflow-y-auto">
              <h3 className="mb-3 text-2xl font-bold">{t("screen.timeline")}</h3>
              <Timeline log={state.log} t={t} />
            </div>
          )}
        </div>
      );
  }
}

/** A spectator once the game is over and the room waits for the next one: no QR code, a way in instead. */
function WatchLobby({ state }: { state: ClientState }) {
  const t = useT();
  return (
    <div className="flex w-full max-w-3xl flex-col items-center gap-6">
      <Bi k="watch.waitingNext" className="font-display text-4xl font-black text-moon md:text-5xl" />
      <div className="flex flex-wrap justify-center gap-4">
        {state.players.map((p) => (
          <PlayerBubble key={p.id} p={p} />
        ))}
      </div>
      <a className="btn-gold" href="/lobby">
        {t("watch.joinNext")}
      </a>
    </div>
  );
}

function LobbyScreen({ state }: { state: ClientState }) {
  const { url } = useJoinUrl(state.code);
  return (
    <div className="grid w-full max-w-6xl grid-cols-1 items-center gap-12 lg:grid-cols-2">
      <div className="flex flex-col items-center gap-6">
        <div className="rounded-xl bg-white p-6">
          {url && <QRCodeSVG value={url} size={340} level="M" marginSize={0} className="h-auto w-[min(340px,64vw)]" />}
        </div>
        <div className="pl-[0.2em] font-mono text-5xl font-black tracking-[0.2em] sm:text-8xl text-gold">{state.code}</div>
        <div className="text-xl text-white/60">
          <Bi k="screen.joinAt" as="p" sub="inline text-white/40" /> <span className="font-mono break-all text-white max-sm:text-base">{url}</span>
        </div>
      </div>
      <div className="flex flex-col items-center gap-6">
        <Bi
          k={state.players.length ? "player.inLobby" : "screen.waitingPlayers"}
          params={{ count: state.players.length }}
          className="font-display text-3xl font-black text-moon sm:text-5xl"
        />
        <div className="flex flex-wrap justify-center gap-4">
          {state.players.map((p) => (
            <PlayerBubble key={p.id} p={p} />
          ))}
        </div>
      </div>
    </div>
  );
}

function AliveRow({ state }: { state: ClientState }) {
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {state.players.map((p) => (
        <div key={p.id} className="flex w-20 flex-col items-center gap-1">
          <Avatar p={p} size="md" />
          <span className={`w-full truncate text-center text-sm ${p.alive ? "" : "text-white/30 line-through"}`}><StyledName p={p} /></span>
        </div>
      ))}
    </div>
  );
}

function NominationBars({ state, players }: { state: ClientState; players: Map<string, PlayerView> }) {
  const nom = state.nomination;
  if (!nom) return null;
  const entries = Object.entries(nom.counts).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, c]) => c));
  return (
    <div className="flex w-full flex-col gap-2">
      {entries.map(([id, c]) => {
        const p = players.get(id);
        const up = state.nominees.includes(id);
        return (
          <div key={id} className="flex items-center gap-4">
            <span className={`w-48 truncate text-right text-2xl font-semibold ${up ? "text-gold" : "text-white/60"}`}>
              {p && <StyledName p={p} />}
            </span>
            <div className="h-8 flex-1 overflow-hidden rounded-lg bg-white/5">
              <div className={`h-full ${up ? "bg-gold" : "bg-white/20"}`} style={{ width: `${(c / max) * 100}%` }} />
            </div>
            <span className="w-10 text-2xl font-bold">{c}</span>
          </div>
        );
      })}
    </div>
  );
}


