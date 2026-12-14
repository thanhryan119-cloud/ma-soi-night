"use client";

// Machine-host rooms: the room owner sets the room up from their phone (players,
// bots, roles, rules, password) and starts the game; the machine deals the
// roles and narrates, so the owner never sees anyone's role.

import { MIN_PLAYERS } from "@shared/engine";
import { MACHINE_FORCED } from "@shared/multiplayer";
import { totalRoles } from "@shared/roles";
import type { OwnerAction, Settings } from "@shared/types";
import type { ClientState } from "@shared/views";
import { HostActionProvider } from "@/components/host/common";
import { AddBots } from "@/components/host/AddBots";
import { OwnerRoleSetup, RoleSummary } from "@/components/host/HostLobby";
import { RulesCard } from "@/components/host/RulesCard";
import { PasswordCard } from "@/components/PasswordField";
import { ShareRoom } from "@/components/ShareRoom";
import { ProfileLink } from "@/components/Profile";
import { useState } from "react";
import { Avatar, StyledName, toast, useErrorToast } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { emitAck } from "@/lib/socket";
import { useNow } from "@/lib/useRoom";

/** Switches the machine always keeps on, plus the projector-only one. */
const LOCKED: (keyof Settings)[] = [...(Object.keys(MACHINE_FORCED) as (keyof Settings)[]), "bilingualScreen"];
const sendOwner = (action: OwnerAction) => emitAck("owner:action", action);
/** The owner's lobby toolbar buttons: small, so the setup below keeps the room. */
const TOOL = "btn-sm gap-1.5 whitespace-nowrap";

function useOwnerAction() {
  const showError = useErrorToast();
  return async (action: OwnerAction) => showError(await sendOwner(action));
}

/** Who runs the room, and the owner's buttons (lobby: settings + start, game over: new game). */
export function OwnerBar({ state, onSettings, start = true }: { state: ClientState; onSettings: () => void; start?: boolean }) {
  const t = useT();
  const act = useOwnerAction();
  if (!state.machineHost) return null;
  const me = state.me?.id;
  const owner = state.players.find((p) => p.id === state.ownerId);
  const iOwn = !!me && me === state.ownerId;
  const kind = state.phase.kind;
  const n = state.players.length;
  const ready = n >= MIN_PLAYERS && totalRoles(state.settings.roleCounts) === n;

  // The owner setting up the lobby: one slim row of small buttons with the bots
  // on the right (share and settings sit in the header, see OwnerTools), so the roles get the room.
  // Phones leave the start buttons out (`start`): they sit at the bottom of the screen, see OwnerStart.
  if (iOwn && kind === "lobby") {
    const bots = state.players.filter((p) => p.isBot).length;
    return (
      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {start && (
          <>
            <button className={`btn-primary ${TOOL}`} disabled={!ready} onClick={() => act({ type: "start" })}>
              🌙 {t("host.start")}
            </button>
            <button className={`btn-gold ${TOOL}`} title={t("owner.playNowDesc")} onClick={() => act({ type: "playNow" })}>
              ▶ {t("owner.playNow")}
            </button>
          </>
        )}
        {start && !ready && (
          <span className="text-xs text-white/50">
            {n < MIN_PLAYERS
              ? t("err.notEnoughPlayers", { min: MIN_PLAYERS })
              : t("host.mismatch", { roles: totalRoles(state.settings.roleCounts), players: n })}
          </span>
        )}
        <span className={`flex shrink-0 items-center gap-1.5 ${start ? "ml-auto" : "w-full"}`}>
          <span className={`text-xs text-white/60 ${start ? "" : "min-w-0 flex-1 leading-tight"}`}>{t("lobbySetup.bots", { count: bots })}</span>
          <AddBots players={n} onAdd={(count) => act({ type: "addBots", count })} />
          <button className={`btn-ghost ${TOOL}`} disabled={!bots} onClick={() => act({ type: "removeBots" })}>
            {t("host.removeBots")}
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className="flex shrink-0 flex-col gap-2 rounded-xl border border-gold/30 bg-gold/5 p-2.5 text-sm">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate">
          🤖 {t("owner.machineHosts")}
          {owner && (
            <>
              {" · 👑 "}
              {iOwn ? <b>{t("owner.youOwn")}</b> : t("owner.ownerIs", { name: owner.name })}
            </>
          )}
        </span>
        {state.locked && <span title={t("lobby.locked")}>🔒</span>}
      </div>
      {iOwn && kind === "lobby" && (
        <div className="flex gap-2">
          <button className="btn-ghost btn-sm shrink-0 px-4" onClick={onSettings} title={t("owner.settings")}>
            ⚙️<span className="sr-only">{t("owner.settings")}</span>
          </button>
          <button className="btn-primary btn-sm flex-1" disabled={!ready} onClick={() => act({ type: "start" })}>
            🌙 {t("host.start")}
          </button>
        </div>
      )}
      {iOwn && kind === "lobby" && (
        <button className="btn-gold btn-sm" title={t("owner.playNowDesc")} onClick={() => act({ type: "playNow" })}>
          ▶ {t("owner.playNow")}
        </button>
      )}
      {iOwn && kind === "lobby" && !ready && (
        <p className="text-xs text-white/50">
          {n < MIN_PLAYERS
            ? t("err.notEnoughPlayers", { min: MIN_PLAYERS })
            : t("host.mismatch", { roles: totalRoles(state.settings.roleCounts), players: n })}
        </p>
      )}
      {iOwn && kind === "gameOver" && (
        <button className="btn-primary btn-sm" onClick={() => act({ type: "newGame" })}>
          🔁 {t("host.newGame")}
        </button>
      )}
    </div>
  );
}

/** Phones: the lobby owner's two ways to start, at the bottom of the screen, with what is still missing. */
export function OwnerStart({ state }: { state: ClientState }) {
  const t = useT();
  const act = useOwnerAction();
  if (!state.machineHost || !state.me || state.me.id !== state.ownerId || state.phase.kind !== "lobby") return null;
  const n = state.players.length;
  const roles = totalRoles(state.settings.roleCounts);
  const missing =
    n < MIN_PLAYERS ? t("err.notEnoughPlayers", { min: MIN_PLAYERS }) : roles !== n ? t("host.mismatch", { roles, players: n }) : null;
  return (
    <div className="flex shrink-0 flex-col gap-1.5">
      {missing && <p className="text-center text-xs leading-tight text-white/60">{missing}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-gold px-2 text-sm leading-tight" title={t("owner.playNowDesc")} onClick={() => act({ type: "playNow" })}>
          ▶ {t("owner.playNow")}
        </button>
        <button className="btn-primary px-2 text-sm leading-tight" disabled={!!missing} onClick={() => act({ type: "start" })}>
          🌙 {t("host.start")}
        </button>
      </div>
    </div>
  );
}

/** The lobby owner's small header buttons: lock badge, share the invite link, room settings. */
export function OwnerTools({ state, onSettings }: { state: ClientState; onSettings: () => void }) {
  const t = useT();
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {state.locked && <span title={t("lobby.locked")}>🔒</span>}
      <ShareRoom code={state.code} toolbar />
      <button className={`btn-ghost ${TOOL}`} onClick={onSettings} title={t("owner.settings")}>
        ⚙️<span className="sr-only">{t("owner.settings")}</span>
      </button>
    </div>
  );
}

/** Few people for this long: suggest bots so the game can start now. */
const BOT_HINT_AFTER_MS = 45_000;

/**
 * Lobby helpers everyone sees, so a room never waits on an absent person:
 * taking over from an owner (or host) who walked away, and adding bots when
 * too few people are here.
 */
export function LobbyHelp({ state, offset }: { state: ClientState; offset: number }) {
  const t = useT();
  const act = useOwnerAction();
  const showError = useErrorToast();
  const [since] = useState(() => Date.now());
  const local = useNow(500);
  const now = local + offset;
  if (state.phase.kind !== "lobby" || !state.me) return null;
  const iOwn = state.machineHost && state.me.id === state.ownerId;
  const humans = state.players.filter((p) => !p.isBot && p.connected).length;
  const cards: React.ReactNode[] = [];

  if (state.leaderAway) {
    cards.push(
      iOwn ? (
        <div key="away" className="flex items-center gap-2 rounded-xl border border-gold/40 bg-gold/10 p-2.5 text-sm">
          <span className="min-w-0 flex-1">👀 {t("lobbyHelp.youAway")}</span>
          <button className="btn-gold btn-sm shrink-0">{t("lobbyHelp.imHere")}</button>
        </div>
      ) : (
        <div key="away" className="flex items-center gap-2 rounded-xl border border-gold/40 bg-gold/10 p-2.5 text-sm">
          <span className="min-w-0 flex-1">💤 {t(state.machineHost ? "lobbyHelp.ownerAway" : "lobbyHelp.hostAway")}</span>
          <button className="btn-gold btn-sm shrink-0" onClick={async () => showError(await emitAck("room:claim"))}>
            👑 {t("lobbyHelp.claim")}
          </button>
        </div>
      ),
    );
  }

  // The owner already has the play-with-bots button in their toolbar.
  if (!iOwn && humans < MIN_PLAYERS && local - since >= BOT_HINT_AFTER_MS) {
    cards.push(
      <div key="bots" className="flex flex-col gap-2 rounded-xl border border-white/15 bg-white/5 p-2.5 text-sm">
        <span>
          🤖 {t("lobbyHelp.fewPeople", { n: humans, min: MIN_PLAYERS })}
          <span className="block text-xs text-white/60">{t("lobbyHelp.botsOther")}</span>
        </span>
        {!state.leaderAway && (
          <button
            className="btn-ghost btn-sm"
            onClick={async () => {
              const res = await emitAck("room:nudge");
              if (res.ok) toast(t("lobbyHelp.nudgeSent"), "info");
              else showError(res);
            }}
          >
            📣 {t("lobbyHelp.nudge")}
          </button>
        )}
      </div>,
    );
  }

  if (!cards.length) return null;
  return <div className="flex shrink-0 flex-col gap-1.5">{cards}</div>;
}

/**
 * Bots and roles, right in the lobby for everyone to see: the owner of a
 * machine-host room changes them here, everyone else sees what is set.
 */
export function LobbySetup({ state }: { state: ClientState }) {
  const t = useT();
  const iOwn = !!state.machineHost && !!state.me && state.ownerId === state.me.id;
  const bots = state.players.filter((p) => p.isBot).length;

  // The owner's bots sit in their toolbar (OwnerBar); here go the roles.
  if (iOwn)
    return (
      <HostActionProvider value={(a) => sendOwner(a as OwnerAction)}>
        <OwnerRoleSetup state={state} />
      </HostActionProvider>
    );

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-bold">🤖 {t("lobbySetup.bots", { count: bots })}</p>
      <RoleSummary counts={state.settings.roleCounts} n={state.players.length} />
    </div>
  );
}

/** What the owner can change before the game besides bots and roles (shown in the lobby). */
export function OwnerSettings({ state }: { state: ClientState }) {
  const t = useT();
  const act = useOwnerAction();
  return (
    <HostActionProvider value={(a) => sendOwner(a as OwnerAction)}>
      <section className="card flex flex-col gap-3">
        <h2 className="text-lg font-bold">{t("host.players")}</h2>
        <ul className="flex flex-col gap-1.5">
          {state.players.map((p) => (
            <li key={p.id} className="flex items-center gap-2 rounded-lg bg-white/5 p-1.5">
              <ProfileLink playerId={p.id} className="shrink-0">
                <Avatar p={p} size="sm" />
              </ProfileLink>
              <span className="min-w-0 flex-1 truncate font-semibold">
                <StyledName p={p} /> {p.id === state.ownerId && "👑"} {p.isBot && "🤖"}
              </span>
              {p.id !== state.ownerId && !p.isBot && p.connected && (
                <button
                  className="btn-ghost btn-sm"
                  title={t("owner.makeOwner")}
                  aria-label={t("owner.makeOwner")}
                  onClick={() => confirm(t("owner.confirmMakeOwner", { name: p.name })) && act({ type: "transferOwner", playerId: p.id })}
                >
                  👑
                </button>
              )}
              {p.id !== state.ownerId && (
                <button
                  className="btn-ghost btn-sm"
                  title={t("host.kick")}
                  onClick={() => confirm(t("host.confirmKick", { name: p.name })) && act({ type: "kick", playerId: p.id })}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
      <PasswordCard locked={state.locked} />
      <RulesCard state={state} defaultOpen={false} hidden={LOCKED} />
    </HostActionProvider>
  );
}
