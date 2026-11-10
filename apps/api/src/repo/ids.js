"use strict";

// id_counters (name, next): `next` is the NEXT id to hand out, as the mock's counters are, and a missing row
// starts at 1. The row is read FOR UPDATE inside the caller's transaction, so concurrent writes never share
// an id. Call it with the connection of a withTx.

async function nextId(conn, name, prefix = "") {
  let [rows] = await conn.query("SELECT `next` FROM id_counters WHERE `name` = ? FOR UPDATE", [name]);
  if (rows.length === 0) {
    await conn.query("INSERT IGNORE INTO id_counters (`name`, `next`) VALUES (?, 1)", [name]);
    [rows] = await conn.query("SELECT `next` FROM id_counters WHERE `name` = ? FOR UPDATE", [name]);
  }
  const n = BigInt(rows[0].next);
  await conn.query("UPDATE id_counters SET `next` = ? WHERE `name` = ?", [String(n + 1n), name]);
  return `${prefix}${n}`;
}

module.exports = { nextId };
