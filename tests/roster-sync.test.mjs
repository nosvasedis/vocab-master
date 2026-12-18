import { test } from "node:test";
import assert from "node:assert/strict";
import * as roster from "../desktop/renderer/js/roster.js";

test("scoped edits preserve arrived members and never recreate deletions", () => {
  const values = new Map();
  globalThis.localStorage = { getItem: (key) => values.get(key), setItem: (key, value) => values.set(key, value) };
  try {
    const cls = roster.createClass("A", { names: ["Ada"] });
    const incoming = roster.getClass(cls.id);
    roster.addNames(incoming, "Bea");
    roster.saveClasses([incoming]);
    roster.updateClass(cls.id, (latest) => { latest.name = "New name"; });
    assert.equal(roster.getClass(cls.id).name, "New name");
    assert.deepEqual(roster.getClass(cls.id).players.map((p) => p.name), ["Ada", "Bea"]);
    roster.updateClass(cls.id, (latest) => roster.removePlayer(latest, cls.players[0].id));
    const before = values.get(roster.ROSTER_KEY);
    assert.equal(roster.updateClass(cls.id, (latest) => roster.renamePlayer(latest, cls.players[0].id, "Other")), null);
    assert.equal(values.get(roster.ROSTER_KEY), before);
    roster.saveClasses([]);
    assert.equal(roster.updateClass(cls.id, () => assert.fail("deleted class was edited")), null);
    assert.deepEqual(roster.loadClasses(), []);
  } finally { delete globalThis.localStorage; }
});
