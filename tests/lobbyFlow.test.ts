import { describe, expect, it } from "vitest";
import { addPlayer, createRoom } from "../shared/engine";
import {
  LEADER_IDLE_MS,
  claimError,
  leaderAway,
  makeMachineRoom,
  ownerAction,
  setOwner,
} from "../shared/multiplayer";
import { buildView } from "../shared/views";

const T0 = 1_000_000;

const room = (humans: number) => {
  const r = createRoom("TEST", "vi");
  const ps = Array.from({ length: humans }, (_, i) => {
    const p = addPlayer(r, { name: `P${i}`, avatar: "🐺", locale: "vi" }).player!;
    p.connected = true;
    p.activeAt = T0;
    p.userId = `u${i}`;
    return p;
  });
  makeMachineRoom(r, ps[0].id);
  return { r, ps };
};

describe("an owner who walked away", () => {
  it("is away only after the idle time, and only with someone else waiting", () => {
    const { r, ps } = room(2);
    expect(leaderAway(r, T0 + LEADER_IDLE_MS - 1)).toBe(false);
    expect(leaderAway(r, T0 + LEADER_IDLE_MS)).toBe(true);
    ps[1].connected = false;
    expect(leaderAway(r, T0 + LEADER_IDLE_MS)).toBe(false);
  });

  it("counts an offline owner from when they left", () => {
    const { r, ps } = room(2);
    ps[0].connected = false;
    ps[0].offlineSince = T0 + 10_000;
    expect(leaderAway(r, T0 + 10_000 + LEADER_IDLE_MS - 1)).toBe(false);
    expect(leaderAway(r, T0 + 10_000 + LEADER_IDLE_MS)).toBe(true);
  });

  it("can be replaced by a waiting player, never while still here", () => {
    const { r, ps } = room(3);
    expect(claimError(r, ps[1].id, T0 + 1000)).toBe("err.leaderHere");
    expect(claimError(r, ps[0].id, T0 + LEADER_IDLE_MS)).toBe("err.invalidTarget");
    expect(claimError(r, ps[1].id, T0 + LEADER_IDLE_MS)).toBeNull();
    setOwner(r, ps[1].id);
    expect(r.ownerId).toBe(ps[1].id);
    expect(r.creatorId).toBe("u1");
    expect(ownerAction(r, ps[1].id, { type: "addBots", count: 1 }).ok).toBe(true);
  });

  it("only in the lobby", () => {
    const { r, ps } = room(4);
    expect(ownerAction(r, ps[0].id, { type: "playNow" }).ok).toBe(true);
    expect(leaderAway(r, T0 + 10 * LEADER_IDLE_MS)).toBe(false);
    expect(claimError(r, ps[1].id, T0 + 10 * LEADER_IDLE_MS)).toBe("err.wrongPhase");
  });

  it("is shown to the phones", () => {
    const { r, ps } = room(2);
    ps[0].activeAt = 1;
    expect(buildView(r, "player", ps[1].id).leaderAway).toBe(true);
  });
});

describe("starting the game", () => {
  it("is only ever the owner's call, however many people are waiting", () => {
    const { r, ps } = room(8);
    const view = buildView(r, "player", ps[1].id);
    expect(view.phase.kind).toBe("lobby");
    expect(view).not.toHaveProperty("autoStartAt");
    expect(ownerAction(r, ps[1].id, { type: "start" }).error).toBe("err.notOwner");
    expect(ownerAction(r, ps[1].id, { type: "playNow" }).error).toBe("err.notOwner");
    expect(r.phase.kind).toBe("lobby");
    expect(ownerAction(r, ps[0].id, { type: "playNow" }).ok).toBe(true);
    expect(r.phase.kind).not.toBe("lobby");
  });
});
