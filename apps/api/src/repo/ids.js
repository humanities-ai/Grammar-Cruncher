"use strict";

// id_counters (name, next): `next` is the NEXT id to hand out, as the mock's counters are, and a missing row
// starts at 1. One upsert takes the id: a missing row is inserted with next = 2 (this call got 1), an existing
// one is bumped by 1, and the id this call was given is next - 1, read back in the same transaction. There is
// no locking read before the insert, so two first-ever calls never hold the empty table's gap lock while both
// insert into it (that interleaving deadlocked under InnoDB). The upsert leaves the row locked until the
// caller's transaction ends, so concurrent writes never share an id. Call it with the connection of a withTx.

async function nextId(conn, name, prefix = "") {
  await conn.query("INSERT INTO id_counters (`name`, `next`) VALUES (?, 2) ON DUPLICATE KEY UPDATE `next` = `next` + 1", [name]);
  // The row is already ours (locked by the upsert), so this FOR UPDATE takes no new lock; it only makes the read current.
  const [rows] = await conn.query("SELECT `next` FROM id_counters WHERE `name` = ? FOR UPDATE", [name]);
  const n = BigInt(rows[0].next) - 1n;
  return `${prefix}${n}`;
}

module.exports = { nextId };
