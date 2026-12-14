// The dead players' side game: they can't see anyone's role, so they bet chips
// on who is what. Nothing is settled before the game is over (a result shown
// earlier would give the role away).

import { ROLE_IDS, isWolf } from "./roles";
import type { ActionResult, Bet, Player, RoleId, Room } from "./types";

export const BET_START_CHIPS = 100;
export const BET_STAKES = [10, 20, 50] as const;
const MIN_ODDS = 1.5;
const MAX_ODDS = 6;

export interface BettingView {
  /** Chips left to bet. */
  chips: number;
  bets: Bet[];
  /** Players this viewer may still bet on. */
  targets: string[];
  /** Roles in this game and what a right guess pays (stake × odds). */
  odds: Partial<Record<RoleId, number>>;
}

export interface BetResult {
  playerId: string;
  /** Chips at the end. */
  total: number;
  bets: (Bet & { won: boolean })[];
}

/** The rarer the role, the more a right guess pays. Uses only the role list, never who has what. */
export function betOdds(room: Room): Partial<Record<RoleId, number>> {
  const dealt = Object.values(room.game?.originalRoles ?? {});
  const odds: Partial<Record<RoleId, number>> = {};
  for (const r of ROLE_IDS) {
    const count = dealt.filter((x) => x === r).length;
    if (count) odds[r] = Math.min(MAX_ODDS, Math.max(MIN_ODDS, Math.round((dealt.length / count) * 2) / 2));
  }
  return odds;
}

export const betsOf = (room: Room, playerId: string): Bet[] => room.game?.bets?.[playerId] ?? [];

export const chipsLeft = (room: Room, playerId: string) =>
  BET_START_CHIPS - betsOf(room, playerId).reduce((s, b) => s + b.stake, 0);

export function canBet(room: Room, p: Player): boolean {
  return !!room.game && room.phase.kind !== "lobby" && room.phase.kind !== "gameOver" && !p.alive && !p.isBot;
}

/** Everyone the player hasn't bet on yet and whose role they don't already know for sure. */
export function betTargets(room: Room, p: Player): string[] {
  const game = room.game;
  if (!game) return [];
  const known = new Set<string>([p.id, ...betsOf(room, p.id).map((b) => b.targetId)]);
  // The pack and the Minion know the wolves, the Sisters know each other.
  if (isWolf(game.roles[p.id]) || game.roles[p.id] === "minion") for (const x of room.players) if (isWolf(game.roles[x.id])) known.add(x.id);
  if (game.originalRoles[p.id] === "sister") for (const x of room.players) if (game.originalRoles[x.id] === "sister") known.add(x.id);
  // A Seer knows the wolves they found; the Wolf Seer and the Medium saw exact roles.
  for (const r of game.seerResults[p.id] ?? []) if (r.isWolf || r.roleId) known.add(r.targetId);
  // Publicly known: a revealed Idiot, a Hunter called to shoot, and the dead when roles are revealed on death.
  for (const id of [...(game.revealedIdiots ?? []), ...Object.keys(game.hunterShots)]) known.add(id);
  if (room.phase.kind === "hunter" && game.pendingHunters[0]) known.add(game.pendingHunters[0]);
  if (room.settings.revealRoleOnDeath) for (const x of room.players) if (!x.alive) known.add(x.id);
  return room.players.filter((x) => !known.has(x.id)).map((x) => x.id);
}

export function placeBet(room: Room, p: Player, input: { targetId?: unknown; roleId?: unknown; stake?: unknown }): ActionResult {
  const game = room.game;
  if (!game || !canBet(room, p)) return { ok: false, error: "err.onlyDeadBet" };
  const targetId = String(input.targetId ?? "");
  const roleId = input.roleId as RoleId;
  const stake = Number(input.stake);
  const odds = betOdds(room);
  if (!betTargets(room, p).includes(targetId)) return { ok: false, error: "err.invalidTarget" };
  if (!Object.hasOwn(odds, String(roleId))) return { ok: false, error: "err.invalidTarget" };
  if (!(BET_STAKES as readonly number[]).includes(stake)) return { ok: false, error: "err.betStake" };
  if (stake > chipsLeft(room, p.id)) return { ok: false, error: "err.notEnoughChips" };
  ((game.bets ??= {})[p.id] ??= []).push({ targetId, roleId, stake, odds: odds[roleId]! });
  return { ok: true };
}

/** A player who comes back to life can't keep their bets. */
export function clearBets(room: Room, playerId: string) {
  if (room.game?.bets) delete room.game.bets[playerId];
}

export function bettingView(room: Room, p: Player): BettingView | null {
  if (!canBet(room, p)) return null;
  return { chips: chipsLeft(room, p.id), bets: betsOf(room, p.id), targets: betTargets(room, p), odds: betOdds(room) };
}

/**
 * Everyone's bets, richest first. Empty until the game is over. A role that
 * changed on the way (a curse, the Wild Child) wins with the card dealt or the final one.
 */
export function betResults(room: Room): BetResult[] {
  const game = room.game;
  if (!game || room.phase.kind !== "gameOver") return [];
  return Object.entries(game.bets ?? {})
    .filter(([, bets]) => bets.length)
    .map(([playerId, list]) => {
      const bets = list.map((b) => ({ ...b, won: game.roles[b.targetId] === b.roleId || game.originalRoles[b.targetId] === b.roleId }));
      return {
        playerId,
        total: chipsLeft(room, playerId) + bets.reduce((s, b) => s + (b.won ? b.stake * b.odds : 0), 0),
        bets,
      };
    })
    .sort((a, b) => b.total - a.total);
}
