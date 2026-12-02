'use strict';

// Vercel Node serverless function: GET (public, safe fields only) and
// POST (admin-only, authenticated with TOURNAMENT_ADMIN_KEY) for
// publicly-submitted tournament additions, backed by Upstash Redis REST
// (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN). No npm dependencies.
//
// This is the PUBLIC tournament calendar: it stores only tournament-level
// facts (date, name, club, venue, address). It never stores or returns
// family-attendance status or any other private/family-identifying
// information — that lives on the separate, role-based family page.
// A legacy `status` field may still arrive on input (older clients) or be
// present on rows written before this field was removed; it is silently
// ignored on write and stripped on read — toPublicEvent is the single,
// strict allowlist both paths funnel through.
//
// Storage shape: a single Redis hash "tournaments" where the field name is
// a content-derived hash of (date|name|venue), so retried/duplicate
// submissions overwrite the same field instead of creating duplicates.

const crypto = require('node:crypto');

const ADMIN_KEY_ENV = 'TOURNAMENT_ADMIN_KEY';
const UPSTASH_URL_ENV = 'UPSTASH_REDIS_REST_URL';
const UPSTASH_TOKEN_ENV = 'UPSTASH_REDIS_REST_TOKEN';
const HASH_KEY = 'tournaments';

const CLUBS = new Set(['CMP', 'PTC', 'Both']);

function timingSafeEqualStrings(a, b) {
  // Hash both sides to a fixed length first so timingSafeEqual never throws
  // on mismatched lengths and comparison time doesn't leak the secret length.
  const ah = crypto.createHash('sha256').update(String(a)).digest();
  const bh = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ah, bh);
}

function validateAdminKey(providedKey, configuredKey) {
  if (!configuredKey) return false; // fail closed: unset env means no admin access
  if (!providedKey || typeof providedKey !== 'string') return false;
  return timingSafeEqualStrings(providedKey, configuredKey);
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

function normalize(s) {
  return String(s || '').trim();
}

function validateTournamentInput(body) {
  const errors = [];
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object'] };
  }

  const d = normalize(body.d);
  const name = normalize(body.name);
  const club = normalize(body.club);
  const venue = normalize(body.venue);
  const addr = normalize(body.addr);

  if (!isValidDateString(d)) errors.push('date must be YYYY-MM-DD');
  if (!name || name.length > 200) errors.push('name is required (max 200 chars)');
  if (!venue || venue.length > 200) errors.push('venue is required (max 200 chars)');
  if (!CLUBS.has(club)) errors.push('club must be one of CMP, PTC, Both');
  if (addr.length > 300) errors.push('addr must be 300 chars or fewer');

  if (errors.length) return { valid: false, errors };
  return { valid: true, value: { d, name, club, venue, addr } };
}

function dedupeKey(ev) {
  const norm = (s) => normalize(s).toLowerCase().replace(/\s+/g, ' ');
  return crypto
    .createHash('sha256')
    .update(`${ev.d}|${norm(ev.name)}|${norm(ev.venue)}`)
    .digest('hex');
}

// Strict output allowlist. Applied to every row, both on write (from
// validated input) and on read (from whatever is already in storage), so
// legacy rows carrying a since-removed `status` field or an arbitrary
// stored `note` can never reach a client — only these exact fields, with
// `note` always the fixed string below.
function toPublicEvent(ev) {
  return {
    type: 'event',
    d: ev.d,
    name: ev.name,
    club: ev.club,
    venue: ev.venue,
    addr: ev.addr || '',
    note: 'Added via admin form.'
  };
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

async function getAllTournaments(redisFn) {
  const result = await redisFn(['HGETALL', HASH_KEY]);
  const list = [];
  if (Array.isArray(result)) {
    for (let i = 1; i < result.length; i += 2) {
      try {
        const parsed = JSON.parse(result[i]);
        // Every stored row — including legacy ones written before `status`
        // was removed — is funneled through the same strict allowlist as a
        // fresh write, so no private or arbitrary field can leak on read.
        list.push(toPublicEvent(parsed));
      } catch {
        // skip any corrupt entry rather than failing the whole response
      }
    }
  }
  return list;
}

async function saveTournament(redisFn, value) {
  const key = dedupeKey(value);
  const payload = toPublicEvent(value);
  await redisFn(['HSET', HASH_KEY, key, JSON.stringify(payload)]);
  return payload;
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
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const tournaments = await getAllTournaments(handler.redisCommand);
        return res.status(200).json({ tournaments, degraded: false });
      } catch {
        // Upstash outage: do not fake data, just report no additions so the
        // client falls back to its baseline schedule.
        return res.status(200).json({ tournaments: [], degraded: true });
      }
    }

    if (req.method === 'POST') {
      const configuredKey = process.env[ADMIN_KEY_ENV];
      const providedKey = req.headers ? req.headers['x-admin-key'] : undefined;
      if (!validateAdminKey(providedKey, configuredKey)) {
        return res.status(403).json({ error: 'Unauthorized' });
      }

      const body = parseBody(req);
      const validation = validateTournamentInput(body);
      if (!validation.valid) {
        return res.status(400).json({ error: 'Invalid input', details: validation.errors });
      }

      try {
        const saved = await saveTournament(handler.redisCommand, validation.value);
        return res.status(201).json({ tournament: saved });
      } catch {
        return res.status(502).json({ error: 'Storage unavailable — tournament was not saved' });
      }
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch {
    return res.status(500).json({ error: 'Internal error' });
  }
}

// Default (real) storage implementation. Tests can override this property
// to inject a mock without needing network access or real credentials.
handler.redisCommand = redisCommand;

handler.validateAdminKey = validateAdminKey;
handler.validateTournamentInput = validateTournamentInput;
handler.dedupeKey = dedupeKey;
handler.toPublicEvent = toPublicEvent;
handler.getAllTournaments = getAllTournaments;
handler.saveTournament = saveTournament;
handler.isValidDateString = isValidDateString;

module.exports = handler;
