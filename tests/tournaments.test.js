'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const tournamentsHandler = require('../api/tournaments.js');

function mockRes() {
  return {
    statusCode: undefined,
    headers: {},
    body: undefined,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(obj) {
      this.body = obj;
      return this;
    },
    setHeader(key, value) {
      this.headers[key] = value;
    }
  };
}

async function withAdminKey(value, fn) {
  const prior = process.env.TOURNAMENT_ADMIN_KEY;
  if (value === undefined) delete process.env.TOURNAMENT_ADMIN_KEY;
  else process.env.TOURNAMENT_ADMIN_KEY = value;
  try {
    return await fn();
  } finally {
    if (prior === undefined) delete process.env.TOURNAMENT_ADMIN_KEY;
    else process.env.TOURNAMENT_ADMIN_KEY = prior;
  }
}

async function withMockRedis(mockFn, fn) {
  const prior = tournamentsHandler.redisCommand;
  tournamentsHandler.redisCommand = mockFn;
  try {
    return await fn();
  } finally {
    tournamentsHandler.redisCommand = prior;
  }
}

const validTournament = {
  d: '2027-03-01',
  name: 'Test Open',
  club: 'PTC',
  venue: 'Test High School',
  addr: '123 Main St, Test, GA 30000'
};

// ---- validateAdminKey (fail-closed auth) ----

test('validateAdminKey fails closed when no admin key is configured', () => {
  assert.equal(tournamentsHandler.validateAdminKey('anything', undefined), false);
  assert.equal(tournamentsHandler.validateAdminKey('anything', ''), false);
});

test('validateAdminKey rejects wrong secret', () => {
  assert.equal(tournamentsHandler.validateAdminKey('wrong', 'correct-secret'), false);
});

test('validateAdminKey accepts exact match', () => {
  assert.equal(tournamentsHandler.validateAdminKey('correct-secret', 'correct-secret'), true);
});

test('validateAdminKey does not throw on mismatched lengths', () => {
  assert.doesNotThrow(() => tournamentsHandler.validateAdminKey('short', 'a-much-longer-secret-value'));
  assert.equal(tournamentsHandler.validateAdminKey('short', 'a-much-longer-secret-value'), false);
});

test('validateAdminKey rejects missing or non-string provided key', () => {
  assert.equal(tournamentsHandler.validateAdminKey(undefined, 'correct-secret'), false);
  assert.equal(tournamentsHandler.validateAdminKey(123, 'correct-secret'), false);
});

// ---- validateTournamentInput ----

test('validateTournamentInput accepts a well-formed submission', () => {
  const result = tournamentsHandler.validateTournamentInput(validTournament);
  assert.equal(result.valid, true);
  assert.equal(result.value.name, 'Test Open');
});

test('validateTournamentInput trims whitespace', () => {
  const result = tournamentsHandler.validateTournamentInput({
    ...validTournament,
    name: '  Test Open  ',
    venue: '  Test High School  '
  });
  assert.equal(result.valid, true);
  assert.equal(result.value.name, 'Test Open');
  assert.equal(result.value.venue, 'Test High School');
});

test('validateTournamentInput rejects invalid date format', () => {
  const result = tournamentsHandler.validateTournamentInput({ ...validTournament, d: '03/01/2027' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => /date/.test(e)));
});

test('validateTournamentInput rejects an impossible calendar date', () => {
  // Well-formed YYYY-MM-DD but not a real date — Feb has at most 29 days.
  const result = tournamentsHandler.validateTournamentInput({ ...validTournament, d: '2026-02-30' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => /date/.test(e)));
});

test('validateTournamentInput rejects unknown club', () => {
  const result = tournamentsHandler.validateTournamentInput({ ...validTournament, club: 'NotAClub' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => /club/.test(e)));
});

test('validateTournamentInput ignores a status field — status is not part of the public schema', () => {
  const result = tournamentsHandler.validateTournamentInput({ ...validTournament, status: 'confirmed-ish' });
  assert.equal(result.valid, true);
  assert.equal(result.value.status, undefined);
});

test('validateTournamentInput rejects missing name/venue', () => {
  const result = tournamentsHandler.validateTournamentInput({ ...validTournament, name: '', venue: '' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 2);
});

test('validateTournamentInput rejects overly long fields', () => {
  const result = tournamentsHandler.validateTournamentInput({
    ...validTournament,
    name: 'x'.repeat(201),
    addr: 'y'.repeat(301)
  });
  assert.equal(result.valid, false);
});

// ---- dedupeKey ----

test('dedupeKey is stable for the same normalized date+name+venue', () => {
  const a = tournamentsHandler.dedupeKey({ d: '2027-03-01', name: 'Test Open', venue: 'Test High School' });
  const b = tournamentsHandler.dedupeKey({ d: '2027-03-01', name: '  test open  ', venue: 'TEST HIGH SCHOOL' });
  assert.equal(a, b);
});

test('dedupeKey differs for different events', () => {
  const a = tournamentsHandler.dedupeKey({ d: '2027-03-01', name: 'Test Open', venue: 'Test High School' });
  const b = tournamentsHandler.dedupeKey({ d: '2027-03-02', name: 'Test Open', venue: 'Test High School' });
  assert.notEqual(a, b);
});

// ---- GET handler ----

test('GET returns tournaments from storage in safe-field shape', async () => {
  const stored = tournamentsHandler.toPublicEvent(validTournament);
  const key = tournamentsHandler.dedupeKey(validTournament);

  await withMockRedis(
    async (cmd) => {
      assert.deepEqual(cmd, ['HGETALL', 'tournaments']);
      return [key, JSON.stringify(stored)];
    },
    async () => {
      const req = { method: 'GET', headers: {} };
      const res = mockRes();
      await tournamentsHandler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.degraded, false);
      assert.equal(res.body.tournaments.length, 1);
      assert.deepEqual(res.body.tournaments[0], stored);
      assert.equal(res.body.tournaments[0].secret, undefined);
    }
  );
});

test('GET strips private/legacy fields from rows written before status was removed', async () => {
  const key = tournamentsHandler.dedupeKey(validTournament);
  const legacyRow = {
    type: 'event',
    d: validTournament.d,
    name: validTournament.name,
    club: validTournament.club,
    status: 'planned', // removed field — must never reach a client
    venue: validTournament.venue,
    addr: validTournament.addr,
    note: 'arbitrary note that should never be echoed back', // must be overwritten
    secret: 'top-secret' // must never reach a client
  };

  await withMockRedis(
    async () => [key, JSON.stringify(legacyRow)],
    async () => {
      const req = { method: 'GET', headers: {} };
      const res = mockRes();
      await tournamentsHandler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.tournaments.length, 1);
      const out = res.body.tournaments[0];
      assert.deepEqual(out, tournamentsHandler.toPublicEvent(legacyRow));
      assert.equal(out.status, undefined);
      assert.equal(out.secret, undefined);
      assert.equal(out.note, 'Added via admin form.');
    }
  );
});

test('GET falls back to empty list (not fake data) when storage is down', async () => {
  await withMockRedis(
    async () => {
      throw new Error('ECONNREFUSED');
    },
    async () => {
      const req = { method: 'GET', headers: {} };
      const res = mockRes();
      await tournamentsHandler(req, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.degraded, true);
      assert.deepEqual(res.body.tournaments, []);
    }
  );
});

// ---- POST handler ----

test('POST rejects when admin key is not configured on the server (fail closed)', async () => {
  await withAdminKey(undefined, async () => {
    let called = false;
    await withMockRedis(
      async () => {
        called = true;
        return 'OK';
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'whatever' },
          body: validTournament
        };
        const res = mockRes();
        await tournamentsHandler(req, res);
        assert.equal(res.statusCode, 403);
        assert.equal(called, false);
      }
    );
  });
});

test('POST rejects wrong admin key and does not touch storage', async () => {
  await withAdminKey('correct-secret', async () => {
    let called = false;
    await withMockRedis(
      async () => {
        called = true;
        return 'OK';
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'wrong-secret' },
          body: validTournament
        };
        const res = mockRes();
        await tournamentsHandler(req, res);
        assert.equal(res.statusCode, 403);
        assert.equal(called, false);
      }
    );
  });
});

test('POST rejects invalid input before touching storage', async () => {
  await withAdminKey('correct-secret', async () => {
    let called = false;
    await withMockRedis(
      async () => {
        called = true;
        return 'OK';
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'correct-secret' },
          body: { ...validTournament, club: 'NotAClub' }
        };
        const res = mockRes();
        await tournamentsHandler(req, res);
        assert.equal(res.statusCode, 400);
        assert.equal(called, false);
      }
    );
  });
});

test('POST with correct key and valid input saves safe fields only', async () => {
  await withAdminKey('correct-secret', async () => {
    let savedCmd = null;
    await withMockRedis(
      async (cmd) => {
        savedCmd = cmd;
        return 'OK';
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'correct-secret' },
          body: { ...validTournament, secret: 'should-be-ignored' }
        };
        const res = mockRes();
        await tournamentsHandler(req, res);
        assert.equal(res.statusCode, 201);
        assert.equal(res.body.tournament.name, validTournament.name);
        assert.equal(res.body.tournament.secret, undefined);
        assert.equal(savedCmd[0], 'HSET');
        assert.equal(savedCmd[1], 'tournaments');
        assert.doesNotMatch(savedCmd[3], /should-be-ignored/);
      }
    );
  });
});

test('POST from the public admin form (no status field at all) succeeds', async () => {
  await withAdminKey('correct-secret', async () => {
    let savedCmd = null;
    await withMockRedis(
      async (cmd) => {
        savedCmd = cmd;
        return 'OK';
      },
      async () => {
        // Matches exactly what index.html's admin form sends — no `status`.
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'correct-secret' },
          body: {
            d: validTournament.d,
            name: validTournament.name,
            club: validTournament.club,
            venue: validTournament.venue,
            addr: validTournament.addr
          }
        };
        const res = mockRes();
        await tournamentsHandler(req, res);
        assert.equal(res.statusCode, 201);
        assert.equal(res.body.tournament.status, undefined);
        assert.equal(savedCmd[0], 'HSET');
        assert.doesNotMatch(savedCmd[3], /status/);
      }
    );
  });
});

test('POST retries with the same tournament use the same dedupe key (idempotent)', async () => {
  await withAdminKey('correct-secret', async () => {
    const keysUsed = [];
    await withMockRedis(
      async (cmd) => {
        keysUsed.push(cmd[2]);
        return 'OK';
      },
      async () => {
        for (let i = 0; i < 3; i++) {
          const req = {
            method: 'POST',
            headers: { 'x-admin-key': 'correct-secret' },
            body: validTournament
          };
          const res = mockRes();
          await tournamentsHandler(req, res);
          assert.equal(res.statusCode, 201);
        }
        assert.equal(keysUsed.length, 3);
        assert.equal(keysUsed[0], keysUsed[1]);
        assert.equal(keysUsed[1], keysUsed[2]);
      }
    );
  });
});

test('POST reports failure (no fake success) when storage is down', async () => {
  await withAdminKey('correct-secret', async () => {
    await withMockRedis(
      async () => {
        throw new Error('ECONNREFUSED');
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'correct-secret' },
          body: validTournament
        };
        const res = mockRes();
        await tournamentsHandler(req, res);
        assert.equal(res.statusCode, 502);
        assert.equal(res.body.tournament, undefined);
      }
    );
  });
});

test('unsupported method returns 405', async () => {
  const req = { method: 'DELETE', headers: {} };
  const res = mockRes();
  await tournamentsHandler(req, res);
  assert.equal(res.statusCode, 405);
});
