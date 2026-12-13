// Ticket 05: Publishing, Public Access Consent, and the PDF link.
// A thesis is a draft until an Admin publishes it. Its full text can be read
// only once it is published AND the Author has given consent.
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { require, connectTestDB, clearDB, disconnectTestDB } from './helpers.mjs';
import { makeDepartment, makePerson, thesisFields, author } from './fixtures.mjs';

const { app } = require('../src/app');
const { Thesis } = require('../src/modules/catalogue');
const { storage } = require('../src/modules/ingestion');
const { tokens } = require('../src/modules/access');
const { domainEvents } = require('../src/modules/events');

beforeAll(connectTestDB);
afterEach(async () => {
  vi.restoreAllMocks();
  await clearDB();
});
afterAll(disconnectTestDB);

const ADMIN_ID = '64b000000000000000000001';
const bearer = (departmentId, role = 'ADMIN') =>
  `Bearer ${tokens.sign({ id: ADMIN_ID, role, departmentId: String(departmentId), status: 'active' })}`;

// A thesis in `dept` with the given status and consent.
async function makeThesis(dept, { status = 'draft', consent = false } = {}) {
  const a = await makePerson(dept._id, 'Asha Rao');
  return Thesis.create(
    thesisFields(dept._id, [author(a)], {
      status,
      consent: { given: consent, recordedBy: consent ? ADMIN_ID : undefined, recordedAt: consent ? new Date() : undefined },
    }),
  );
}

const fakeSignedUrl = () => vi.spyOn(storage, 'signedGetUrl').mockResolvedValue('https://s3.example/signed?x=1');

// Records every domain event emitted while `fn` runs.
async function eventsDuring(fn) {
  const seen = [];
  const stop = domainEvents.onAny((name, payload) => seen.push({ name, payload }));
  try {
    await fn();
  } finally {
    stop();
  }
  return seen;
}

describe('the thesis model', () => {
  it('has draft and published statuses, and consent instead of allowDownload', () => {
    expect(Thesis.schema.path('status').enumValues).toEqual(['draft', 'published']);
    expect(Thesis.schema.path('status').defaultValue).toBe('draft');
    expect(Thesis.schema.path('allowDownload')).toBeUndefined();
    expect(Thesis.schema.path('consent.given')).toBeDefined();
    expect(Thesis.schema.path('consent.recordedBy')).toBeDefined();
    expect(Thesis.schema.path('consent.recordedAt')).toBeDefined();
  });
});

describe('a draft', () => {
  it('is invisible to the public: not listed, and its detail and PDF link are 404', async () => {
    const dept = await makeDepartment();
    const draft = await makeThesis(dept, { status: 'draft', consent: true });
    const signed = fakeSignedUrl();

    const list = await request(app).get('/api/thesis');
    expect(list.body.count).toBe(0);
    expect((await request(app).get(`/api/thesis/${draft._id}`)).status).toBe(404);
    expect((await request(app).get(`/api/thesis/pdf/${draft._id}`)).status).toBe(404);
    expect(signed).not.toHaveBeenCalled();
  });

  it('is visible to an Admin of its own department, but not to another department', async () => {
    const dept = await makeDepartment('CSE');
    const other = await makeDepartment('ECE');
    const draft = await makeThesis(dept);

    const own = await request(app).get('/api/thesis').set('Authorization', bearer(dept._id));
    expect(own.body.required_thesis.map((t) => t._id)).toEqual([String(draft._id)]);
    const detail = await request(app).get(`/api/thesis/${draft._id}`).set('Authorization', bearer(dept._id));
    expect(detail.status).toBe(200);
    expect(detail.body.thesis.status).toBe('draft');

    const foreign = await request(app).get('/api/thesis').set('Authorization', bearer(other._id));
    expect(foreign.body.count).toBe(0);
  });

  it('is what archiving creates, with consent recorded when the Admin ticks it', async () => {
    const dept = await makeDepartment();
    const a = await makePerson(dept._id, 'Asha Rao');
    vi.spyOn(storage, 'put').mockResolvedValue('thesis_pdfs/t.pdf');
    const res = await request(app)
      .post('/api/thesis/create')
      .set('Authorization', bearer(dept._id))
      .field('title', 'T')
      .field('abstract', 'A')
      .field('departmentId', String(dept._id))
      .field('degreeType', 'MTech')
      .field('year', '2025')
      .field('authors', JSON.stringify([String(a._id)]))
      .field('consent', 'true')
      .field('status', 'published') // ignored: publishing is its own step
      .attach('pdf', Buffer.from('%PDF-1.4'), { filename: 't.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(201);
    const saved = await Thesis.findById(res.body.thesis._id).lean();
    expect(saved.status).toBe('draft');
    expect(saved.consent.given).toBe(true);
    expect(String(saved.consent.recordedBy)).toBe(ADMIN_ID);
    expect(saved.consent.recordedAt).toBeInstanceOf(Date);
  });
});

describe('a published thesis without consent', () => {
  it('is listed and has a public detail page, but its PDF link is 403', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept, { status: 'published', consent: false });
    const signed = fakeSignedUrl();

    const list = await request(app).get('/api/thesis');
    expect(list.body.required_thesis.map((t) => t._id)).toEqual([String(thesis._id)]);

    const detail = await request(app).get(`/api/thesis/${thesis._id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.thesis.consent).toEqual({ given: false });

    const pdf = await request(app).get(`/api/thesis/pdf/${thesis._id}`);
    expect(pdf.status).toBe(403);
    expect(signed).not.toHaveBeenCalled();
  });

  it('never shows the public its storage key or who recorded consent', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept, { status: 'published', consent: true });
    const detail = await request(app).get(`/api/thesis/${thesis._id}`);
    const [listed] = (await request(app).get('/api/thesis')).body.required_thesis;
    for (const t of [detail.body.thesis, listed]) {
      expect(t).not.toHaveProperty('pdfUrl');
      expect(t.consent).toEqual({ given: true });
    }
  });
});

describe('a published thesis with consent', () => {
  it('gets a 10-minute signed link, without logging in', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept, { status: 'published', consent: true });
    const signed = fakeSignedUrl();

    const res = await request(app).get(`/api/thesis/pdf/${thesis._id}`);

    expect(res.status).toBe(200);
    expect(res.body.url).toBe('https://s3.example/signed?x=1');
    expect(signed).toHaveBeenCalledWith('thesis_pdfs/x.pdf', 600);
  });

  it('stops getting new links once consent is withdrawn', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept, { status: 'published', consent: true });
    fakeSignedUrl();
    expect((await request(app).get(`/api/thesis/pdf/${thesis._id}`)).status).toBe(200);

    const withdraw = await request(app)
      .put(`/api/thesis/${thesis._id}/consent`)
      .set('Authorization', bearer(dept._id))
      .send({ given: false });
    expect(withdraw.status).toBe(200);

    expect((await request(app).get(`/api/thesis/pdf/${thesis._id}`)).status).toBe(403);
  });
});

describe('POST /api/thesis/:id/publish', () => {
  it('publishes a draft and announces ThesisPublished once', async () => {
    const dept = await makeDepartment();
    const draft = await makeThesis(dept);
    const publish = () =>
      request(app).post(`/api/thesis/${draft._id}/publish`).set('Authorization', bearer(dept._id));

    let res;
    const events = await eventsDuring(async () => {
      res = await publish();
      expect((await publish()).status).toBe(200); // publishing again is a no-op
    });

    expect(res.status).toBe(200);
    expect(res.body.thesis.status).toBe('published');
    const saved = await Thesis.findById(draft._id).lean();
    expect(saved.status).toBe('published');
    expect(String(saved.publishedBy)).toBe(ADMIN_ID);
    expect(saved.publishedAt).toBeInstanceOf(Date);
    expect(events).toEqual([
      {
        name: 'ThesisPublished',
        payload: { thesisId: String(draft._id), departmentId: String(dept._id), publishedBy: ADMIN_ID },
      },
    ]);
    expect((await request(app).get('/api/thesis')).body.count).toBe(1);
  });

  it('needs a login (401) and an Admin of the same department (403)', async () => {
    const dept = await makeDepartment('CSE');
    const other = await makeDepartment('ECE');
    const draft = await makeThesis(dept);
    const url = `/api/thesis/${draft._id}/publish`;

    expect((await request(app).post(url)).status).toBe(401);
    expect((await request(app).post(url).set('Authorization', bearer(other._id))).status).toBe(403);
    expect((await request(app).post(url).set('Authorization', bearer(dept._id, 'LIBRARY_ADMIN'))).status).toBe(403);
    expect((await Thesis.findById(draft._id)).status).toBe('draft');

    const hod = await request(app).post(url).set('Authorization', bearer(dept._id, 'HEAD_ADMIN'));
    expect(hod.status).toBe(200);
  });

  it('answers 404 for a thesis that does not exist', async () => {
    const dept = await makeDepartment();
    const res = await request(app)
      .post('/api/thesis/64b0000000000000000000ff/publish')
      .set('Authorization', bearer(dept._id));
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/thesis/:id/consent', () => {
  it('records who gave consent and when, and announces ConsentChanged only on a change', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept, { status: 'published' });
    const setConsent = (given) =>
      request(app).put(`/api/thesis/${thesis._id}/consent`).set('Authorization', bearer(dept._id)).send({ given });

    let res;
    const events = await eventsDuring(async () => {
      res = await setConsent(true);
      await setConsent(true); // already given: no second event
    });

    expect(res.status).toBe(200);
    expect(res.body.thesis.consent.given).toBe(true);
    const saved = await Thesis.findById(thesis._id).lean();
    expect(String(saved.consent.recordedBy)).toBe(ADMIN_ID);
    expect(saved.consent.recordedAt).toBeInstanceOf(Date);
    expect(events).toEqual([
      {
        name: 'ConsentChanged',
        payload: { thesisId: String(thesis._id), departmentId: String(dept._id), given: true, recordedBy: ADMIN_ID },
      },
    ]);
  });

  it('rejects a body without a true or false `given` (400)', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept);
    const res = await request(app)
      .put(`/api/thesis/${thesis._id}/consent`)
      .set('Authorization', bearer(dept._id))
      .send({ given: 'maybe' });
    expect(res.status).toBe(400);
  });

  it('needs a login (401) and an Admin of the same department (403)', async () => {
    const dept = await makeDepartment('CSE');
    const other = await makeDepartment('ECE');
    const thesis = await makeThesis(dept, { status: 'published' });
    const url = `/api/thesis/${thesis._id}/consent`;

    expect((await request(app).put(url).send({ given: true })).status).toBe(401);
    const foreign = await request(app).put(url).set('Authorization', bearer(other._id)).send({ given: true });
    expect(foreign.status).toBe(403);
    expect((await Thesis.findById(thesis._id)).consent.given).toBe(false);
  });

  it('cannot be changed through the general edit route', async () => {
    const dept = await makeDepartment();
    const thesis = await makeThesis(dept);
    await request(app)
      .put(`/api/thesis/${thesis._id}`)
      .set('Authorization', bearer(dept._id))
      .send({ title: 'New', status: 'published', consent: { given: true } });
    const saved = await Thesis.findById(thesis._id).lean();
    expect(saved.title).toBe('New');
    expect(saved.status).toBe('draft');
    expect(saved.consent.given).toBe(false);
  });
});
