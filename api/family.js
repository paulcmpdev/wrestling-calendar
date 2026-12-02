'use strict';

// Vercel Node serverless function for PRIVATE family attendance status,
// kept fully separate from the public tournament records in
// api/tournaments.js. No npm dependencies.
//
// GET  - requires x-family-key (FAMILY_VIEW_KEY or TOURNAMENT_ADMIN_KEY).
//        Returns the family_status hash contents, plus canEdit: true only
//        when the provided key validates as the admin key (not the viewer
//        key), so the client knows whether to render an editable control
//        or read-only text. Never fabricates a status: if storage is
//        unreachable it reports degraded:true with an empty map rather
//        than guessing "going".
// POST - requires x-admin-key (TOURNAMENT_ADMIN_KEY only). Viewer key does
//        not grant write access. Writes {status, updatedAt} to the
//        family_status hash, keyed by the same date/name/venue-derived
//        id scheme as api/tournaments.js's dedupeKey, so retried or
//        corrected submissions overwrite the same field instead of
//        creating duplicates.
//
// Storage shape: a single Redis hash "family_status", separate from the
// "tournaments" hash, so attendance data and event records never collide
// or overwrite one another.
//
// Initial attendance defaults are never hardcoded here. A single optional
// seed (FAMILY_SEED_D / FAMILY_SEED_NAME / FAMILY_SEED_VENUE /
// FAMILY_SEED_STATUS env vars, set only in the deployment environment,
// never committed) overlays exactly one default status onto the response
// when no record exists yet for that event — computed fresh on every read
// and never written to storage. Because the seed never writes, it can
// never race with (or clobber) a concurrent admin decision; once any real
// record exists for that key, storage always wins. Everything else
// defaults to "not_decided" until Paul sets it.

const crypto = require('node:crypto');

const FAMILY_VIEW_KEY_ENV = 'FAMILY_VIEW_KEY';
const ADMIN_KEY_ENV = 'TOURNAMENT_ADMIN_KEY';
const UPSTASH_URL_ENV = 'UPSTASH_REDIS_REST_URL';
const UPSTASH_TOKEN_ENV = 'UPSTASH_REDIS_REST_TOKEN';
const HASH_KEY = 'family_status';

const SEED_D_ENV = 'FAMILY_SEED_D';
const SEED_NAME_ENV = 'FAMILY_SEED_NAME';
const SEED_VENUE_ENV = 'FAMILY_SEED_VENUE';
const SEED_STATUS_ENV = 'FAMILY_SEED_STATUS';

const STATUSES = new Set(['going', 'not_decided', 'not_going']);

function timingSafeEqualStrings(a, b) {
  const ah = crypto.createHash('sha256').update(String(a)).digest();
  const bh = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ah, bh);
}

function keyMatches(providedKey, configuredKey) {
  if (!configuredKey) return false; // fail closed: unset env means no access
  if (!providedKey || typeof providedKey !== 'string') return false;
  return timingSafeEqualStrings(providedKey, configuredKey);
}

// View access: either the dedicated family key or Paul's admin key works.
function validateViewAuth(providedKey) {
  return (
    keyMatches(providedKey, process.env[FAMILY_VIEW_KEY_ENV]) ||
    keyMatches(providedKey, process.env[ADMIN_KEY_ENV])
  );
}

// Write access: admin key only. A viewer key never grants edit rights.
function validateAdminAuth(providedKey) {
  return keyMatches(providedKey, process.env[ADMIN_KEY_ENV]);
}

function normalize(s) {
  return String(s || '').trim();
}

// A real-calendar check, not just a format check: JS Date silently rolls
// invalid day-of-month values over into the next month (e.g. "2026-02-30"
// becomes March 2) instead of rejecting them, so format-matching alone
// would accept impossible dates. Round-tripping through UTC ISO and
// comparing against the original string catches that rollover.
function isValidDateString(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const dt = new Date(`${d}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return false;
  return dt.toISOString().slice(0, 10) === d;
}

// Explicitly identical canonicalization to api/tournaments.js's dedupeKey,
// so a tournament record and its family status share the same id without
// either file importing the other.
function dedupeKey(ev) {
  const norm = (s) => normalize(s).toLowerCase().replace(/\s+/g, ' ');
  return crypto
    .createHash('sha256')
    .update(`${ev.d}|${norm(ev.name)}|${norm(ev.venue)}`)
    .digest('hex');
}

function validateFamilyInput(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  const d = normalize(body.d);
  const name = normalize(body.name);
  const venue = normalize(body.venue);
  const status = normalize(body.status);

  if (!isValidDateString(d)) errors.push('date must be YYYY-MM-DD');
  if (!name || name.length > 200) errors.push('name is required (max 200 chars)');
  if (!venue || venue.length > 200) errors.push('venue is required (max 200 chars)');
  if (!STATUSES.has(status)) errors.push('status must be one of going, not_decided, not_going');

  if (errors.length) return { valid: false, errors };
  return { valid: true, value: { d, name, venue, status } };
}

// Reads the one-time seed from env only. Returns null when not configured,
// so there is never a fabricated default baked into source.
function computeSeedEntry() {
  const d = normalize(process.env[SEED_D_ENV]);
  const name = normalize(process.env[SEED_NAME_ENV]);
  const venue = normalize(process.env[SEED_VENUE_ENV]);
  if (!d || !name || !venue) return null;

  const rawStatus = normalize(process.env[SEED_STATUS_ENV]);
  const status = STATUSES.has(rawStatus) ? rawStatus : 'going';
  return { key: dedupeKey({ d, name, venue }), status };
}

async function redisCommand(cmd) {
  const url = process.env[UPSTASH_URL_ENV];
  const token = process.env[UPSTASH_TOKEN_ENV];
  if (!url || !token) throw new Error('Upstash is not configured');

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(cmd)
  });

  if (!res.ok) throw new Error(`Upstash request failed with status ${res.status}`);
  const data = await res.json();
  if (data && data.error) throw new Error(String(data.error));
  return data.result;
}

async function getAllStatuses(redisFn) {
  const result = await redisFn(['HGETALL', HASH_KEY]);
  const map = {};
  if (Array.isArray(result)) {
    for (let i = 0; i < result.length; i += 2) {
      try {
        map[result[i]] = JSON.parse(result[i + 1]);
      } catch {
        // skip any corrupt entry rather than failing the whole response
      }
    }
  }
  return map;
}

// Overlays the configured seed default onto the response when storage has
// no record for that key — computed fresh on every call, never written.
// Because this never writes to storage, it cannot race with (or overwrite)
// a concurrent admin decision: whatever lands in storage always wins over
// this purely in-memory default, with no window where a stale read could
// clobber a fresher write.
function applySeed(statusMap) {
  const seed = computeSeedEntry();
  if (!seed || Object.prototype.hasOwnProperty.call(statusMap, seed.key)) {
    return statusMap;
  }
  return { ...statusMap, [seed.key]: { status: seed.status, updatedAt: null } };
}

async function saveStatus(redisFn, value) {
  const key = dedupeKey(value);
  const payload = { status: value.status, updatedAt: new Date().toISOString() };
  await redisFn(['HSET', HASH_KEY, key, JSON.stringify(payload)]);
  return { key, d: value.d, name: value.name, venue: value.venue, status: value.status, updatedAt: payload.updatedAt };
}

function parseBody(req) {
  if (req.body === undefined || req.body === null) return null;
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return null;
}

async function handler(req, res) {
  try {
    // Attendance status is private: never let any response be cached.
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'GET') {
      const providedKey = req.headers ? req.headers['x-family-key'] : undefined;
      if (!validateViewAuth(providedKey)) {
        return res.status(403).json({ error: 'Unauthorized' });
      }

      const canEdit = validateAdminAuth(providedKey);

      try {
        let statusMap = await getAllStatuses(handler.redisCommand);
        statusMap = applySeed(statusMap);
        const statuses = {};
        for (const key of Object.keys(statusMap)) {
          statuses[key] = statusMap[key].status;
        }
        return res.status(200).json({ statuses, canEdit, degraded: false });
      } catch {
        // Storage outage: report degraded, not a fabricated "going".
        return res.status(200).json({ statuses: {}, canEdit, degraded: true });
      }
    }

    if (req.method === 'POST') {
      const providedKey = req.headers ? req.headers['x-admin-key'] : undefined;
      if (!validateAdminAuth(providedKey)) {
        return res.status(403).json({ error: 'Unauthorized' });
      }

      const body = parseBody(req);
      const validation = validateFamilyInput(body);
      if (!validation.valid) {
        return res.status(400).json({ error: 'Invalid input', details: validation.errors });
      }

      try {
        const saved = await saveStatus(handler.redisCommand, validation.value);
        return res.status(200).json({ status: saved });
      } catch {
        return res.status(502).json({ error: 'Storage unavailable — status was not saved' });
      }
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch {
    return res.status(500).json({ error: 'Internal error' });
  }
}

// Default (real) storage implementation. Tests override this to inject a
// mock without network access or real credentials.
handler.redisCommand = redisCommand;

handler.validateViewAuth = validateViewAuth;
handler.validateAdminAuth = validateAdminAuth;
handler.validateFamilyInput = validateFamilyInput;
handler.dedupeKey = dedupeKey;
handler.computeSeedEntry = computeSeedEntry;
handler.getAllStatuses = getAllStatuses;
handler.applySeed = applySeed;
handler.saveStatus = saveStatus;
handler.isValidDateString = isValidDateString;
handler.STATUSES = STATUSES;

module.exports = handler;
