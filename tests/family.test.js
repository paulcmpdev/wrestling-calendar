'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const familyHandler = require('../api/family.js');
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

function withEnv(vars, fn) {
  const prior = {};
  for (const key of Object.keys(vars)) {
    prior[key] = process.env[key];
    if (vars[key] === undefined) delete process.env[key];
    else process.env[key] = vars[key];
  }
  const restore = () => {
    for (const key of Object.keys(prior)) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  };
  try {
    const result = fn();
    if (result && typeof result.finally === 'function') {
      return result.finally(restore);
    }
    restore();
    return result;
  } catch (err) {
    restore();
    throw err;
  }
}

function withMockRedis(mockFn, fn) {
  const prior = familyHandler.redisCommand;
  familyHandler.redisCommand = mockFn;
  try {
    const result = fn();
    if (result && typeof result.finally === 'function') {
      return result.finally(() => {
        familyHandler.redisCommand = prior;
      });
    }
    familyHandler.redisCommand = prior;
    return result;
  } catch (err) {
    familyHandler.redisCommand = prior;
    throw err;
  }
}

// In-memory Redis hash mock — lets tests exercise a write followed by an
// independent read against the *same* persisted state, like two separate
// requests hitting the real store would.
function createMemoryStore() {
  const hashes = new Map();
  return async function redisFn(cmd) {
    const [op, hashKey, field, value] = cmd;
    if (!hashes.has(hashKey)) hashes.set(hashKey, new Map());
    const hash = hashes.get(hashKey);
    if (op === 'HSET') {
      hash.set(field, value);
      return 'OK';
    }
    if (op === 'HGETALL') {
      const out = [];
      for (const [f, v] of hash.entries()) {
        out.push(f, v);
      }
      return out;
    }
    throw new Error(`Unsupported command in mock: ${op}`);
  };
}

const validStatus = {
  d: '2040-12-05',
  name: 'Example Open',
  venue: 'Venue Example',
  status: 'going'
};

// ---- validateViewAuth ----

test('validateViewAuth fails closed when nothing is configured', () => {
  withEnv({ FAMILY_VIEW_KEY: undefined, TOURNAMENT_ADMIN_KEY: undefined }, () => {
    assert.equal(familyHandler.validateViewAuth('anything'), false);
  });
});

test('validateViewAuth accepts the dedicated family view key', () => {
  withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: undefined }, () => {
    assert.equal(familyHandler.validateViewAuth('view-secret'), true);
  });
});

test('validateViewAuth also accepts the admin key', () => {
  withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, () => {
    assert.equal(familyHandler.validateViewAuth('admin-secret'), true);
  });
});

test('validateViewAuth rejects a wrong key', () => {
  withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, () => {
    assert.equal(familyHandler.validateViewAuth('wrong'), false);
  });
});

// ---- validateAdminAuth ----

test('validateAdminAuth fails closed when unset', () => {
  withEnv({ TOURNAMENT_ADMIN_KEY: undefined }, () => {
    assert.equal(familyHandler.validateAdminAuth('anything'), false);
  });
});

test('validateAdminAuth rejects the viewer key', () => {
  withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, () => {
    assert.equal(familyHandler.validateAdminAuth('view-secret'), false);
  });
});

test('validateAdminAuth accepts the admin key', () => {
  withEnv({ TOURNAMENT_ADMIN_KEY: 'admin-secret' }, () => {
    assert.equal(familyHandler.validateAdminAuth('admin-secret'), true);
  });
});

// ---- validateFamilyInput ----

test('validateFamilyInput accepts a well-formed submission', () => {
  const result = familyHandler.validateFamilyInput(validStatus);
  assert.equal(result.valid, true);
  assert.equal(result.value.status, 'going');
});

test('validateFamilyInput rejects invalid date format', () => {
  const result = familyHandler.validateFamilyInput({ ...validStatus, d: '12/05/2040' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => /date/.test(e)));
});

test('validateFamilyInput rejects an impossible calendar date', () => {
  // Well-formed YYYY-MM-DD but not a real date — Feb has at most 29 days.
  const result = familyHandler.validateFamilyInput({ ...validStatus, d: '2040-02-30' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => /date/.test(e)));
});

test('validateFamilyInput rejects unknown status', () => {
  const result = familyHandler.validateFamilyInput({ ...validStatus, status: 'maybe' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => /status/.test(e)));
});

test('validateFamilyInput rejects missing name/venue', () => {
  const result = familyHandler.validateFamilyInput({ ...validStatus, name: '', venue: '' });
  assert.equal(result.valid, false);
  assert.ok(result.errors.length >= 2);
});

// ---- dedupeKey: stable shared id with api/tournaments.js ----

test('dedupeKey matches api/tournaments.js dedupeKey for the same event', () => {
  const ev = { d: '2040-12-05', name: 'Example Open', venue: 'Venue Example' };
  assert.equal(familyHandler.dedupeKey(ev), tournamentsHandler.dedupeKey(ev));
});

test('dedupeKey is stable across normalization variants and differs for different events', () => {
  const a = familyHandler.dedupeKey({ d: '2040-12-05', name: 'Example Open', venue: 'Venue Example' });
  const b = familyHandler.dedupeKey({ d: '2040-12-05', name: '  example open  ', venue: 'VENUE EXAMPLE' });
  const c = familyHandler.dedupeKey({ d: '2040-12-06', name: 'Example Open', venue: 'Venue Example' });
  assert.equal(a, b);
  assert.notEqual(a, c);
});

// ---- GET: auth ----

test('GET rejects an anonymous request', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    const req = { method: 'GET', headers: {} };
    const res = mockRes();
    await familyHandler(req, res);
    assert.equal(res.statusCode, 403);
  });
});

test('GET rejects a wrong key', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    const req = { method: 'GET', headers: { 'x-family-key': 'nope' } };
    const res = mockRes();
    await familyHandler(req, res);
    assert.equal(res.statusCode, 403);
  });
});

test('GET sets Cache-Control: no-store', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret' }, async () => {
    const req = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
    const res = mockRes();
    await withMockRedis(async () => [], async () => {
      await familyHandler(req, res);
    });
    assert.equal(res.headers['Cache-Control'], 'no-store');
  });
});

// ---- GET: canEdit reflects the validated key, not just "unlocked" ----

test('GET reports canEdit:true for the admin key', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    const req = { method: 'GET', headers: { 'x-family-key': 'admin-secret' } };
    const res = mockRes();
    await withMockRedis(async () => [], async () => {
      await familyHandler(req, res);
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.canEdit, true);
  });
});

test('GET reports canEdit:false for the view-only key', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    const req = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
    const res = mockRes();
    await withMockRedis(async () => [], async () => {
      await familyHandler(req, res);
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.canEdit, false);
  });
});

test('GET falls back to an empty, non-fabricated map when storage is down', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret' }, async () => {
    const req = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
    const res = mockRes();
    await withMockRedis(
      async () => {
        throw new Error('ECONNREFUSED');
      },
      async () => {
        await familyHandler(req, res);
      }
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.degraded, true);
    assert.deepEqual(res.body.statuses, {});
  });
});

// ---- Write + independent readback against a shared mock store ----

test('a saved status change is visible to an independent second GET reader', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    const store = createMemoryStore();
    await withMockRedis(store, async () => {
      const postReq = {
        method: 'POST',
        headers: { 'x-admin-key': 'admin-secret' },
        body: validStatus
      };
      const postRes = mockRes();
      await familyHandler(postReq, postRes);
      assert.equal(postRes.statusCode, 200);
      const key = postRes.body.status.key;

      // Independent reader: a separate request/response cycle against the
      // same underlying store, simulating a different viewer.
      const getReq = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
      const getRes = mockRes();
      await familyHandler(getReq, getRes);
      assert.equal(getRes.statusCode, 200);
      assert.equal(getRes.body.degraded, false);
      assert.equal(getRes.body.statuses[key], 'going');
    });
  });
});

test('no duplicate record after changing status for the same event', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    const store = createMemoryStore();
    await withMockRedis(store, async () => {
      for (const status of ['going', 'not_going', 'not_decided']) {
        const postReq = {
          method: 'POST',
          headers: { 'x-admin-key': 'admin-secret' },
          body: { ...validStatus, status }
        };
        const postRes = mockRes();
        await familyHandler(postReq, postRes);
        assert.equal(postRes.statusCode, 200);
      }

      const getReq = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
      const getRes = mockRes();
      await familyHandler(getReq, getRes);
      assert.equal(Object.keys(getRes.body.statuses).length, 1);
      assert.equal(Object.values(getRes.body.statuses)[0], 'not_decided');
    });
  });
});

// ---- Write auth: anonymous / viewer rejected ----

test('POST rejects an anonymous write and does not touch storage', async () => {
  await withEnv({ TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    let called = false;
    await withMockRedis(
      async () => {
        called = true;
        return 'OK';
      },
      async () => {
        const req = { method: 'POST', headers: {}, body: validStatus };
        const res = mockRes();
        await familyHandler(req, res);
        assert.equal(res.statusCode, 403);
        assert.equal(called, false);
      }
    );
  });
});

test('POST rejects a viewer key used as the admin key and does not touch storage', async () => {
  await withEnv({ FAMILY_VIEW_KEY: 'view-secret', TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    let called = false;
    await withMockRedis(
      async () => {
        called = true;
        return 'OK';
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'view-secret' },
          body: validStatus
        };
        const res = mockRes();
        await familyHandler(req, res);
        assert.equal(res.statusCode, 403);
        assert.equal(called, false);
      }
    );
  });
});

test('POST rejects invalid input before touching storage', async () => {
  await withEnv({ TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    let called = false;
    await withMockRedis(
      async () => {
        called = true;
        return 'OK';
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'admin-secret' },
          body: { ...validStatus, status: 'maybe' }
        };
        const res = mockRes();
        await familyHandler(req, res);
        assert.equal(res.statusCode, 400);
        assert.equal(called, false);
      }
    );
  });
});

test('POST reports failure (no fake success) when storage is down', async () => {
  await withEnv({ TOURNAMENT_ADMIN_KEY: 'admin-secret' }, async () => {
    await withMockRedis(
      async () => {
        throw new Error('ECONNREFUSED');
      },
      async () => {
        const req = {
          method: 'POST',
          headers: { 'x-admin-key': 'admin-secret' },
          body: validStatus
        };
        const res = mockRes();
        await familyHandler(req, res);
        assert.equal(res.statusCode, 502);
        assert.equal(res.body.status, undefined);
      }
    );
  });
});

// ---- Seeding: unconfirmed defaults + explicit reset wins over seed ----

test('GET does not invent a status for an event with no seed and no record', async () => {
  await withEnv(
    {
      FAMILY_VIEW_KEY: 'view-secret',
      FAMILY_SEED_D: undefined,
      FAMILY_SEED_NAME: undefined,
      FAMILY_SEED_VENUE: undefined
    },
    async () => {
      const store = createMemoryStore();
      await withMockRedis(store, async () => {
        const req = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
        const res = mockRes();
        await familyHandler(req, res);
        assert.equal(res.statusCode, 200);
        assert.deepEqual(res.body.statuses, {});
      });
    }
  );
});

test('GET overlays the configured seed default on every read without ever persisting it', async () => {
  await withEnv(
    {
      FAMILY_VIEW_KEY: 'view-secret',
      FAMILY_SEED_D: '2040-12-05',
      FAMILY_SEED_NAME: 'Example Open',
      FAMILY_SEED_VENUE: 'Venue Example',
      FAMILY_SEED_STATUS: 'going'
    },
    async () => {
      const store = createMemoryStore();
      await withMockRedis(store, async () => {
        const key = familyHandler.dedupeKey({
          d: '2040-12-05',
          name: 'Example Open',
          venue: 'Venue Example'
        });

        const req1 = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
        const res1 = mockRes();
        await familyHandler(req1, res1);
        assert.equal(res1.body.statuses[key], 'going');
        assert.equal(Object.keys(res1.body.statuses).length, 1);

        // The seed is a read-time overlay only — nothing was ever written to
        // storage for it, so the underlying store is still empty.
        const raw = await store(['HGETALL', 'family_status']);
        assert.deepEqual(raw, []);

        // A second independent read computes the same overlay again, from
        // the still-empty store — not from a persisted row.
        const req2 = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
        const res2 = mockRes();
        await familyHandler(req2, res2);
        assert.equal(res2.body.statuses[key], 'going');
        assert.equal(Object.keys(res2.body.statuses).length, 1);
      });
    }
  );
});

test('an explicit admin change wins over the seed and is not reverted on reset', async () => {
  await withEnv(
    {
      FAMILY_VIEW_KEY: 'view-secret',
      TOURNAMENT_ADMIN_KEY: 'admin-secret',
      FAMILY_SEED_D: '2040-12-05',
      FAMILY_SEED_NAME: 'Example Open',
      FAMILY_SEED_VENUE: 'Venue Example',
      FAMILY_SEED_STATUS: 'going'
    },
    async () => {
      const store = createMemoryStore();
      await withMockRedis(store, async () => {
        const key = familyHandler.dedupeKey({
          d: '2040-12-05',
          name: 'Example Open',
          venue: 'Venue Example'
        });

        const seedReq = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
        await familyHandler(seedReq, mockRes());

        const resetReq = {
          method: 'POST',
          headers: { 'x-admin-key': 'admin-secret' },
          body: { d: '2040-12-05', name: 'Example Open', venue: 'Venue Example', status: 'not_decided' }
        };
        await familyHandler(resetReq, mockRes());

        const afterReq = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
        const afterRes = mockRes();
        await familyHandler(afterReq, afterRes);
        assert.equal(afterRes.body.statuses[key], 'not_decided');
        assert.equal(Object.keys(afterRes.body.statuses).length, 1);
      });
    }
  );
});

test('a seed read concurrent with an admin write can never clobber the admin write', async () => {
  // Simulates the exact race this design avoids: a GET's HGETALL observes an
  // empty store, then — before that GET finishes — an admin POST writes a
  // real decision. Because the seed is never persisted, the GET's response
  // reflects only that one request's in-memory overlay and storage itself
  // is left holding only the admin's write.
  await withEnv(
    {
      FAMILY_VIEW_KEY: 'view-secret',
      TOURNAMENT_ADMIN_KEY: 'admin-secret',
      FAMILY_SEED_D: '2040-12-05',
      FAMILY_SEED_NAME: 'Example Open',
      FAMILY_SEED_VENUE: 'Venue Example',
      FAMILY_SEED_STATUS: 'going'
    },
    async () => {
      const store = createMemoryStore();
      const key = familyHandler.dedupeKey({
        d: '2040-12-05',
        name: 'Example Open',
        venue: 'Venue Example'
      });

      // Interleave: read the (empty) map, then write the admin decision,
      // then let the GET handler finish computing its response.
      let statusMapSnapshot;
      await withMockRedis(store, async () => {
        statusMapSnapshot = await familyHandler.getAllStatuses(store);

        const resetReq = {
          method: 'POST',
          headers: { 'x-admin-key': 'admin-secret' },
          body: { d: '2040-12-05', name: 'Example Open', venue: 'Venue Example', status: 'not_going' }
        };
        await familyHandler(resetReq, mockRes());

        const overlaid = familyHandler.applySeed(statusMapSnapshot);
        assert.equal(overlaid[key].status, 'going'); // this request's own view

        // But storage itself was never touched by the seed, so it holds
        // only the admin's real write.
        const afterReq = { method: 'GET', headers: { 'x-family-key': 'view-secret' } };
        const afterRes = mockRes();
        await familyHandler(afterReq, afterRes);
        assert.equal(afterRes.body.statuses[key], 'not_going');
      });
    }
  );
});

// ---- Method handling ----

test('unsupported method returns 405', async () => {
  const req = { method: 'DELETE', headers: {} };
  const res = mockRes();
  await familyHandler(req, res);
  assert.equal(res.statusCode, 405);
});
