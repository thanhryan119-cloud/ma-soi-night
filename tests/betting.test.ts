import { describe, expect, it } from "vitest";
import { addPlayer, createRoom, hostAction, playerAction } from "../shared/engine";
import { buildView } from "../shared/views";
import type { RoleId } from "../shared/types";

function setup(roles: RoleId[]) {
  const room = createRoom("BET01", "vi");
  const ids = roles.map((_, i) => addPlayer(room, { name: `P${i + 1}` }).player!.id);
  ids.forEach((id, i) => hostAction(room, { type: "assignManual", playerId: id, roleId: roles[i] }));
  hostAction(room, { type: "start" });
  const kill = (id: string) => hostAction(room, { type: "override", action: { kind: "kill", playerId: id } });
  return { room, ids, kill };
}
const ROLES8: RoleId[] = ["werewolf", "werewolf", "seer", "bodyguard", "witch", "villager", "villager", "villager"];

describe("betting on roles", () => {
  it("is for dead players only", () => {
    const { room, ids, kill } = setup(ROLES8);
    const bet = { type: "bet", targetId: ids[0], roleId: "werewolf", stake: 20 } as const;
    expect(playerAction(room, ids[5], bet).error).toBe("err.onlyDeadBet");
    expect(buildView(room, "player", ids[5]).betting).toBeUndefined();
    kill(ids[5]);
    expect(playerAction(room, ids[5], bet).ok).toBe(true);
    const view = buildView(room, "player", ids[5]);
    expect(view.betting).toMatchObject({ chips: 80, bets: [{ targetId: ids[0], roleId: "werewolf", stake: 20, odds: 4 }] });
    expect(view.players.filter((p) => p.roleId).map((p) => p.id)).toEqual([ids[5]]);
  });

  it("one bet per player, within the chips, never on oneself", () => {
    const { room, ids, kill } = setup(ROLES8);
    kill(ids[5]);
    const bet = (targetId: string, stake: number, roleId = "seer" as RoleId) => playerAction(room, ids[5], { type: "bet", targetId, roleId, stake });
    expect(bet(ids[5], 10).error).toBe("err.invalidTarget");
    expect(bet(ids[0], 15).error).toBe("err.betStake");
    expect(bet(ids[0], -10).error).toBe("err.betStake");
    expect(bet(ids[0], 10, "cupid").error).toBe("err.invalidTarget");
    expect(bet(ids[0], 50).ok).toBe(true);
    expect(bet(ids[0], 10).error).toBe("err.invalidTarget");
    expect(bet(ids[1], 50).ok).toBe(true);
    expect(bet(ids[2], 10).error).toBe("err.notEnoughChips");
  });

  it("can't bet on roles the player already knows", () => {
    const { room, ids, kill } = setup(ROLES8);
    kill(ids[0]);
    expect(buildView(room, "player", ids[0]).betting!.targets).not.toContain(ids[1]);
    room.game!.seerResults[ids[2]] = [{ night: 1, targetId: ids[1], isWolf: true }];
    kill(ids[2]);
    const targets = buildView(room, "player", ids[2]).betting!.targets;
    expect(targets).not.toContain(ids[1]);
    expect(targets).toContain(ids[0]);
  });

  it("stays secret until the end, then pays out", () => {
    const { room, ids, kill } = setup(ROLES8);
    kill(ids[5]);
    playerAction(room, ids[5], { type: "bet", targetId: ids[0], roleId: "werewolf", stake: 20 });
    playerAction(room, ids[5], { type: "bet", targetId: ids[1], roleId: "seer", stake: 10 });
    for (const v of [buildView(room, "screen"), buildView(room, "player", ids[6]), buildView(room, "host")]) {
      expect(v.betResults).toBeUndefined();
      expect(v.betting).toBeUndefined();
    }
    hostAction(room, { type: "endGame", winner: "village" });
    const res = buildView(room, "screen").betResults!;
    expect(res).toHaveLength(1);
    expect(res[0].total).toBe(100 - 30 + 80);
    expect(res[0].bets.map((b) => b.won)).toEqual([true, false]);
  });

  it("a revived player loses their bets", () => {
    const { room, ids, kill } = setup(ROLES8);
    kill(ids[5]);
    playerAction(room, ids[5], { type: "bet", targetId: ids[0], roleId: "werewolf", stake: 20 });
    hostAction(room, { type: "override", action: { kind: "revive", playerId: ids[5] } });
    expect(room.game!.bets).toEqual({});
  });
});
