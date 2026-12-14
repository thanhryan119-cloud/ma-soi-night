"use client";

// The dead players' side game: bet chips on who has which role. Results are
// only shown once the game is over.

import { useState } from "react";
import { BET_STAKES } from "@shared/betting";
import { ROLE_IDS, ROLES } from "@shared/roles";
import type { RoleId } from "@shared/types";
import type { ClientState } from "@shared/views";
import { Avatar, RoleBadge, StyledName, useErrorToast } from "./ui";
import { useT } from "@/lib/i18n";
import { emitAck } from "@/lib/socket";
import { ProphecyPanel } from "./Prophecy";

/** Everything a dead player can bet on: what happens next (the prophecy), and who has which role. */
export function GhostBets({ state }: { state: ClientState }) {
  const t = useT();
  const [tab, setTab] = useState<"events" | "roles">("events");
  if (!state.betting) return <ProphecyPanel state={state} />;
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" className="grid grid-cols-2 gap-1.5">
        {(["events", "roles"] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`rounded-lg border py-2 pointer-coarse:min-h-11 text-sm font-bold ${tab === k ? "border-violet-300 bg-violet-500/25" : "border-white/10 bg-white/5 hover:bg-white/10"}`}
          >
            {k === "events" ? `🔮 ${t("bet.tabEvents")}` : `🎲 ${t("bet.tabRoles")}`}
          </button>
        ))}
      </div>
      {tab === "events" ? <ProphecyPanel state={state} /> : <BettingPanel state={state} />}
    </div>
  );
}

/** Place bets and see the ones already placed. Scrolls inside its parent. */
function BettingPanel({ state }: { state: ClientState }) {
  const t = useT();
  const showError = useErrorToast();
  const [target, setTarget] = useState<string | null>(null);
  const [role, setRole] = useState<RoleId | null>(null);
  const [stake, setStake] = useState<number>(BET_STAKES[0]);
  const [busy, setBusy] = useState(false);
  const b = state.betting;
  if (!b) return null;
  const player = (id: string) => state.players.find((p) => p.id === id);
  const roles = ROLE_IDS.filter((r) => b.odds[r]);
  const open = b.targets.length > 0 && b.chips >= BET_STAKES[0];
  const targetPlayer = target && b.targets.includes(target) ? player(target) : undefined;
  const amount = stake <= b.chips ? stake : BET_STAKES[0];
  const odds = role ? b.odds[role] : undefined;

  async function place() {
    if (!targetPlayer || !role) return;
    setBusy(true);
    const ok = showError(await emitAck("player:action", { type: "bet", targetId: targetPlayer.id, roleId: role, stake: amount }));
    setBusy(false);
    if (ok) {
      setTarget(null);
      setRole(null);
    }
  }

  const pickCls = (on: boolean) => (on ? "border-gold bg-gold/20" : "border-white/10 bg-white/5 hover:bg-white/10");

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-lg font-bold">🎲 {t("bet.title")}</h2>
        <span className="chip text-gold">🪙 {t("bet.chips", { n: b.chips })}</span>
      </div>
      <p className="text-xs text-white/60">{t("bet.hint")}</p>

      {open ? (
        <>
          <div>
            <span className="ui-label">{t("bet.who")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {b.targets.map((id) => {
                const p = player(id);
                return p ? (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={target === id}
                    onClick={() => setTarget(id)}
                    className={`flex min-w-0 items-center gap-2 rounded-lg border px-2 py-1.5 pointer-coarse:min-h-11 text-left text-sm font-semibold ${pickCls(target === id)}`}
                  >
                    <Avatar p={p} size="sm" />
                    <span className="truncate">
                      <StyledName p={p} />
                    </span>
                  </button>
                ) : null;
              })}
            </div>
          </div>
          <div>
            <span className="ui-label">{t("bet.whatRole")}</span>
            <div className="grid grid-cols-2 gap-1.5">
              {roles.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={role === r}
                  onClick={() => setRole(r)}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-2 pointer-coarse:min-h-11 text-left text-sm font-semibold ${pickCls(role === r)}`}
                >
                  <span aria-hidden>{ROLES[r].emoji}</span>
                  <span className="flex-1 truncate">{t(`roles.${r}.name`)}</span>
                  <span className="text-xs text-gold">×{b.odds[r]}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="ui-label">{t("bet.stake")}</span>
            <div className="flex gap-1.5">
              {BET_STAKES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={amount === s}
                  disabled={s > b.chips}
                  onClick={() => setStake(s)}
                  className={`flex-1 rounded-lg border py-2 font-bold disabled:opacity-30 ${pickCls(amount === s)}`}
                >
                  🪙 {s}
                </button>
              ))}
            </div>
          </div>
          <button className="btn-primary py-3" disabled={busy || !targetPlayer || !odds} onClick={place}>
            {targetPlayer && role && odds
              ? t("bet.place", { name: targetPlayer.name, role: t(`roles.${role}.name`), win: amount * odds })
              : t("bet.choose")}
          </button>
        </>
      ) : (
        <p className="rounded-lg bg-white/5 p-3 text-center text-sm text-white/70">{t("bet.noMore")}</p>
      )}

      {b.bets.length > 0 && (
        <div>
          <span className="ui-label">{t("bet.mine")}</span>
          <ul className="flex flex-col gap-1">
            {b.bets.map((x) => (
              <li key={x.targetId} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate font-semibold">{player(x.targetId)?.name ?? "?"}</span>
                <RoleBadge roleId={x.roleId} />
                <span className="shrink-0 text-xs text-gold">
                  🪙 {x.stake} ×{x.odds}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Game over: who guessed best from the grave. Renders nothing when nobody bet. */
export function BetResults({ state }: { state: ClientState }) {
  const t = useT();
  const results = state.betResults ?? [];
  if (!results.length) return null;
  const player = (id: string) => state.players.find((p) => p.id === id);
  return (
    <section className="rounded-xl border border-gold/30 bg-gold/5 p-3 text-left">
      <h3 className="mb-2 font-bold text-gold">🎲 {t("bet.results")}</h3>
      <ol className="flex flex-col gap-2">
        {results.map((r, i) => {
          const p = player(r.playerId);
          return (
            <li key={r.playerId} className="text-sm">
              <div className="flex items-center gap-2 font-semibold">
                <span className="w-5 text-white/50">{i + 1}.</span>
                {p && <Avatar p={p} size="sm" />}
                <span className="min-w-0 flex-1 truncate">{p?.name ?? "?"}</span>
                <span className="text-gold">🪙 {r.total}</span>
              </div>
              <ul className="mt-1 ml-7 flex flex-wrap gap-1">
                {r.bets.map((x) => (
                  <li key={x.targetId} className={`chip ${x.won ? "text-emerald-300" : "text-white/50"}`}>
                    {x.won ? "✓" : "✗"} {player(x.targetId)?.name ?? "?"} = {t(`roles.${x.roleId}.name`)} ({x.won ? `+${x.stake * x.odds - x.stake}` : `−${x.stake}`})
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
