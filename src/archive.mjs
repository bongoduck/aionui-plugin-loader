import fs from "node:fs";
import crypto from "node:crypto";

export const hash = (b) => crypto.createHash("sha256").update(b).digest("hex");

export function load(file) {
  const b = fs.readFileSync(file);
  const header = JSON.parse(b.subarray(16, 16 + b.readUInt32LE(12)).toString("utf8"));
  const base = 8 + b.readUInt32LE(4);
  return { b, header, base };
}

export function entry(a, name) {
  let e = a.header;
  for (const part of name.split("/")) {
    if (!e || !e.files || !e.files[part]) throw new Error(`ASAR entry not found: ${name}`);
    e = e.files[part];
  }
  return e;
}

export function bytes(a, name) {
  const e = entry(a, name);
  const start = a.base + Number(e.offset);
  return a.b.subarray(start, start + e.size);
}

export function listLeaves(node, prefix = "", acc = new Map()) {
  if (!node || !node.files) return acc;
  for (const [name, child] of Object.entries(node.files)) {
    const rel = prefix ? `${prefix}/${name}` : name;
    if (child.files) listLeaves(child, rel, acc);
    else acc.set(rel, child);
  }
  return acc;
}

/**
 * Compacting ASAR repacker:
 * Rebuilds the payload contiguously from live referenced entries (reclaiming dead bytes)
 * while preserving every untouched member's exact bytes and integrity metadata.
 */
export function repack(source, destination, replacements) {
  const a = typeof source === "string" ? load(source) : source;
  const newHeader = structuredClone(a.header);
  const chunks = [];
  let offset = 0;

  function walk(node, prefix = "") {
    if (!node || !node.files) return;
    for (const [name, child] of Object.entries(node.files)) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (child.files) {
        walk(child, rel);
        continue;
      }
      if (child.unpacked || child.link) continue;

      if (Object.prototype.hasOwnProperty.call(replacements, rel)) {
        const data = replacements[rel];
        const blockSize = child.integrity?.blockSize || 4 * 1024 * 1024;
        const blocks = [];
        for (let i = 0; i < data.length; i += blockSize) {
          blocks.push(hash(data.subarray(i, i + blockSize)));
        }
        child.offset = String(offset);
        child.size = data.length;
        child.integrity = { algorithm: "SHA256", hash: hash(data), blockSize, blocks };
        chunks.push(data);
        offset += data.length;
      } else {
        const orig = bytes(a, rel);
        child.offset = String(offset);
        chunks.push(orig);
        offset += orig.length;
      }
    }
  }

  walk(newHeader);

  const h = Buffer.from(JSON.stringify(newHeader), "utf8");
  const padding = (4 - (h.length % 4)) % 4;
  const pickle = Buffer.alloc(8 + h.length + padding);
  pickle.writeUInt32LE(pickle.length - 4, 0);
  pickle.writeUInt32LE(h.length, 4);
  h.copy(pickle, 8);
  const size = Buffer.alloc(8);
  size.writeUInt32LE(4, 0);
  size.writeUInt32LE(pickle.length, 4);

  const fd = fs.openSync(destination, "w");
  try {
    fs.writeSync(fd, size);
    fs.writeSync(fd, pickle);
    const BATCH = 16 * 1024 * 1024;
    let bufParts = [];
    let bufLen = 0;
    const flush = () => {
      if (!bufParts.length) return;
      fs.writeSync(fd, bufParts.length === 1 ? bufParts[0] : Buffer.concat(bufParts, bufLen));
      bufParts = [];
      bufLen = 0;
    };
    for (const c of chunks) {
      if (c.length === 0) continue;
      if (bufLen + c.length > BATCH) flush();
      bufParts.push(c);
      bufLen += c.length;
    }
    flush();
  } finally {
    fs.closeSync(fd);
  }
}

export function verifyDiff(arcOld, arcNew) {
  const oldLeaves = listLeaves(arcOld.header);
  const newLeaves = listLeaves(arcNew.header);
  const changed = [];
  const added = [];
  const removed = [];
  let identical = 0;

  for (const [rel, oldMeta] of oldLeaves.entries()) {
    if (!newLeaves.has(rel)) {
      removed.push(rel);
      continue;
    }
    const newMeta = newLeaves.get(rel);
    if (oldMeta.unpacked || newMeta.unpacked) {
      if (Boolean(oldMeta.unpacked) !== Boolean(newMeta.unpacked)) changed.push(rel);
      else identical++;
      continue;
    }
    const b1 = bytes(arcOld, rel);
    const b2 = bytes(arcNew, rel);
    if (b1.length === b2.length && b1.equals(b2)) {
      identical++;
    } else {
      changed.push({ path: rel, beforeSha256: hash(b1), afterSha256: hash(b2), beforeSize: b1.length, afterSize: b2.length });
    }
  }
  for (const rel of newLeaves.keys()) {
    if (!oldLeaves.has(rel)) added.push(rel);
  }
  return { total: oldLeaves.size, identical, changed, added, removed };
}
