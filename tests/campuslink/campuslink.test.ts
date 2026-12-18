import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { createExpressApp } from '../../server.ts';
import { initDatabase, db } from '../../src/db/index.ts';
import { createSession } from '../../src/server/auth.ts';

/**
 * Tests d'intégration CampusLink: identité partagée, visibilité, protection des mineurs,
 * séparation des rôles scolaires et des droits de modération.
 */
const ORG_A = 'org_cl_a';
const ORG_B = 'org_cl_b';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

let app: any;
const tokens: Record<string, string> = {};

async function exec(query: any) { await db.execute(query); }

async function makeUser(id: string, org: string, role: string, name: string) {
  await exec(sql`INSERT INTO users (id, organization_id, institutional_id, email, password_hash, role, full_name, is_active)
    VALUES (${id}, ${org}, ${id.toUpperCase()}, ${id + '@cl.test'}, 'x', ${role}, ${name}, TRUE) ON CONFLICT (id) DO NOTHING`);
  tokens[id] = await createSession({ id, organizationId: org, email: `${id}@cl.test`, role: role as any, fullName: name, isActive: true, institutionalId: id.toUpperCase() } as any);
}

function api(user: string) {
  const auth = { Authorization: `Bearer ${tokens[user]}` };
  return {
    get: (url: string) => request(app).get(`/api/campuslink${url}`).set(auth),
    post: (url: string, body: any = {}) => request(app).post(`/api/campuslink${url}`).set(auth).send(body),
    put: (url: string, body: any = {}) => request(app).put(`/api/campuslink${url}`).set(auth).send(body),
    patch: (url: string, body: any = {}) => request(app).patch(`/api/campuslink${url}`).set(auth).send(body),
    del: (url: string) => request(app).delete(`/api/campuslink${url}`).set(auth),
    upload: (buf: Buffer, purpose = 'POST') => request(app).post('/api/campuslink/media').set(auth).set('Content-Type', 'image/png').set('X-CL-Purpose', purpose).send(buf),
  };
}

async function publishImage(user: string, visibility: string, extra: Record<string, any> = {}) {
  const up = await api(user).upload(PNG);
  expect(up.status).toBe(201);
  const res = await api(user).post('/posts', { kind: 'IMAGE', mediaId: up.body.id, description: 'Révision #maths', category: 'EDUCATION', visibility, publish: true, ...extra });
  return { res, mediaId: up.body.id as string };
}

describe('CampusLink', () => {
  beforeAll(async () => {
    await initDatabase();
    app = await createExpressApp();
    await exec(sql`INSERT INTO organizations (id, name, code, status) VALUES (${ORG_A}, 'Lycée CampusLink A', 'CLA', 'ACTIVE') ON CONFLICT DO NOTHING`);
    await exec(sql`INSERT INTO organizations (id, name, code, status) VALUES (${ORG_B}, 'Collège CampusLink B', 'CLB', 'ACTIVE') ON CONFLICT DO NOTHING`);
    await makeUser('cl_teacher_a', ORG_A, 'PROFESSEUR', 'Prof Jean');
    await makeUser('cl_director_a', ORG_A, 'DIRECTION', 'Directrice Marie');
    await makeUser('cl_student_a', ORG_A, 'ELEVE', 'Élève Paul');
    await makeUser('cl_student_a2', ORG_A, 'ELEVE', 'Élève Rose');
    await makeUser('cl_adult_b', ORG_B, 'PROFESSEUR', 'Prof Luc');
    await makeUser('cl_mod_b', ORG_B, 'PROFESSEUR', 'Modératrice Anne');
    await makeUser('cl_mod_a_review', ORG_A, 'PROFESSEUR', 'Modérateur A révision');
    // Élève mineur (date de naissance School Haïti)
    const minorBirth = `${new Date().getFullYear() - 14}-03-10`;
    for (const [sid, uid] of [['stu_cl_a', 'cl_student_a'], ['stu_cl_a2', 'cl_student_a2']]) {
      await exec(sql`INSERT INTO students (id, organization_id, user_id, matricule, first_name, last_name, gender, birth_date)
        VALUES (${sid}, ${ORG_A}, ${uid}, ${sid}, 'E', 'L', 'M', ${minorBirth}) ON CONFLICT (id) DO NOTHING`);
    }
  }, 60000);

  it('crée automatiquement le profil social à partir du compte School Haïti, sans inscription', async () => {
    const res = await api('cl_teacher_a').get('/me');
    expect(res.status).toBe(200);
    expect(res.body.profile.id).toBe('cl_teacher_a');
    expect(res.body.profile.handle).toMatch(/^[a-z0-9_]+$/);
    expect(res.body.capabilities.canModerate).toBe(false);
    const signup = await request(app).post('/api/campuslink/signup').send({ email: 'x@y.z', password: 'abc' });
    expect([401, 403, 404]).toContain(signup.status);
    const anon = await request(app).get('/api/campuslink/me');
    expect(anon.status).toBe(401);
  });

  it('exige une version explicite pour renouveler une clé E2EE existante', async () => {
    const auth = { Authorization: `Bearer ${tokens.cl_teacher_a}` };
    const makePublicKey = (seed: string) => JSON.stringify({
      kty: 'EC', crv: 'P-256',
      x: Buffer.from(seed.repeat(32).slice(0, 32)).toString('base64url').padEnd(43, 'A').slice(0, 43),
      y: Buffer.from(seed.toUpperCase().repeat(32).slice(0, 32)).toString('base64url').padEnd(43, 'B').slice(0, 43),
    });
    const initial = await request(app).post('/api/auth/update-public-key').set(auth)
      .send({ publicKeyE2ee: makePublicKey('a') });
    expect(initial.status).toBe(200);
    const version = initial.body.keyVersion as number;
    expect(version).toBeGreaterThan(1);

    const rotation = await request(app).post('/api/auth/update-public-key').set(auth)
      .send({ publicKeyE2ee: makePublicKey('c'), expectedKeyVersion: version });
    expect(rotation.status).toBe(200);
    expect(rotation.body.keyVersion).toBe(version + 1);

    const stale = await request(app).post('/api/auth/update-public-key').set(auth)
      .send({ publicKeyE2ee: makePublicKey('d'), expectedKeyVersion: version });
    expect(stale.status).toBe(409);
    expect(stale.body.code).toBe('KEY_VERSION_CONFLICT');

    const missingConfirmation = await request(app).post('/api/auth/update-public-key').set(auth)
      .send({ publicKeyE2ee: makePublicKey('e') });
    expect(missingConfirmation.status).toBe(409);
  });

  it('applique les protections mineurs par défaut', async () => {
    const res = await api('cl_student_a').get('/me');
    expect(res.body.capabilities.isMinor).toBe(true);
    expect(res.body.profile.isPrivate).toBe(true);
    expect(res.body.settings.whoCanMessage).toBe('MUTUAL');
    const pub = await api('cl_student_a').patch('/me/profile', { isPrivate: false });
    expect(pub.status).toBe(403);
  });

  it('refuse une publication publique d’un mineur', async () => {
    const up = await api('cl_student_a').upload(PNG);
    const res = await api('cl_student_a').post('/posts', { kind: 'IMAGE', mediaId: up.body.id, visibility: 'PUBLIC', publish: true });
    expect(res.status).toBe(403);
  });

  it('rejette un fichier dont le contenu ne correspond pas au type', async () => {
    const res = await request(app).post('/api/campuslink/media').set('Authorization', `Bearer ${tokens.cl_teacher_a}`)
      .set('Content-Type', 'video/mp4').send(Buffer.from('<html><script>alert(1)</script></html>'));
    expect(res.status).toBe(415);
  });

  it('supprime le fichier physique d’un média appartenant à son établissement', async () => {
    const up = await api('cl_teacher_a').upload(PNG);
    expect(up.status).toBe(201);
    expect((await api('cl_teacher_a').get(`/media/${up.body.id}`)).status).toBe(200);
    expect((await api('cl_adult_b').del(`/media/${up.body.id}`)).status).toBe(404);
    const deleted = await api('cl_teacher_a').del(`/media/${up.body.id}`);
    expect(deleted.status).toBe(200);
    expect((await api('cl_teacher_a').get(`/media/${up.body.id}`)).status).toBe(404);
  });

  it('publie réellement, rend le J’aime idempotent et respecte la visibilité', async () => {
    const { res, mediaId } = await publishImage('cl_teacher_a', 'PUBLIC');
    expect(res.status).toBe(201);
    expect(res.body.post.status).toBe('AVAILABLE');
    const id = res.body.post.id;
    for (let i = 0; i < 3; i++) await api('cl_adult_b').put(`/posts/${id}/like`);
    const after = await api('cl_adult_b').get(`/posts/${id}`);
    expect(after.body.post.counts.likes).toBe(1);
    expect(after.body.post.viewer.liked).toBe(true);
    // Fil « Pour toi » : contenu réel, avec raison
    const feed = await api('cl_adult_b').get('/feed?tab=foryou');
    expect(feed.status).toBe(200);
    expect(feed.body.items.some((p: any) => p.id === id)).toBe(true);
    expect(feed.body.items[0].reason.code).toBeTruthy();
    // Média accessible
    const media = await api('cl_adult_b').get(`/media/${mediaId}`);
    expect(media.status).toBe(200);
  });

  it('protège les publications FOLLOWERS, PRIVATE et INSTITUTION par lien direct et média', async () => {
    const followers = (await publishImage('cl_teacher_a', 'FOLLOWERS')).res.body.post;
    const priv = await publishImage('cl_teacher_a', 'PRIVATE');
    const inst = (await publishImage('cl_teacher_a', 'INSTITUTION')).res.body.post;
    expect((await api('cl_adult_b').get(`/posts/${followers.id}`)).status).toBe(404);
    expect((await api('cl_adult_b').get(`/posts/${priv.res.body.post.id}`)).status).toBe(404);
    expect((await api('cl_adult_b').get(`/media/${priv.mediaId}`)).status).toBe(404);
    expect((await api('cl_adult_b').get(`/posts/${inst.id}`)).status).toBe(404);
    expect((await api('cl_director_a').get(`/posts/${inst.id}`)).status).toBe(200);
    // Après abonnement (compte public): FOLLOWERS devient visible
    const f = await api('cl_adult_b').post('/users/cl_teacher_a/follow');
    expect(f.body.followStatus).toBe('ACCEPTED');
    expect((await api('cl_adult_b').get(`/posts/${followers.id}`)).status).toBe(200);
    expect((await api('cl_adult_b').get(`/posts/${priv.res.body.post.id}`)).status).toBe(404);
  });

  it('isole les mineurs des adultes d’autres établissements', async () => {
    const { res } = await publishImage('cl_student_a', 'INSTITUTION');
    expect(res.status).toBe(201);
    expect((await api('cl_adult_b').get(`/posts/${res.body.post.id}`)).status).toBe(404);
    expect((await api('cl_adult_b').get('/users/cl_student_a')).status).toBe(404);
    const conv = await api('cl_adult_b').post('/conversations', { userId: 'cl_student_a' });
    expect(conv.status).toBe(403);
    const search = await api('cl_adult_b').get('/search?q=Paul&type=users');
    expect(search.body.results.users.some((u: any) => u.id === 'cl_student_a')).toBe(false);
  });

  it('demande d’abonnement pour un compte privé, et messages mineurs seulement entre mutuels', async () => {
    const req1 = await api('cl_student_a2').post('/users/cl_student_a/follow');
    expect(req1.body.followStatus).toBe('PENDING');
    const perm = await api('cl_student_a2').get('/messages/permission/cl_student_a');
    expect(perm.body.allowed).toBe(false);
    const ok = await api('cl_student_a').post('/follow-requests/cl_student_a2/accept');
    expect(ok.body.status).toBe('ACCEPTED');
    await api('cl_student_a').post('/users/cl_student_a2/follow');
    await api('cl_student_a2').post('/follow-requests/cl_student_a/accept');
    const perm2 = await api('cl_student_a2').get('/messages/permission/cl_student_a');
    expect(perm2.body.allowed).toBe(true);
  });

  it('ne donne aucun droit de modération à un enseignant ou une direction', async () => {
    expect((await api('cl_teacher_a').get('/moderation/reports')).status).toBe(403);
    expect((await api('cl_director_a').get('/moderation/reports')).status).toBe(403);
    expect((await api('cl_director_a').get('/admin/stats')).status).toBe(403);
  });

  it('traite un signalement par un modérateur désigné dans son périmètre uniquement', async () => {
    const { res } = await publishImage('cl_teacher_a', 'PUBLIC');
    const postId = res.body.post.id;
    const rep = await api('cl_adult_b').post('/reports', { targetType: 'POST', targetId: postId, reason: 'SPAM', details: 'test' });
    expect(rep.status).toBe(201);
    const dup = await api('cl_adult_b').post('/reports', { targetType: 'POST', targetId: postId, reason: 'SPAM' });
    expect(dup.body.duplicate).toBe(true);
    // Modératrice désignée pour l'établissement B: pas de visibilité sur un contenu de A
    await exec(sql`INSERT INTO cl_moderators (user_id, scope, organization_id, granted_by) VALUES ('cl_mod_b', 'ORGANIZATION', ${ORG_B}, 'cl_mod_b') ON CONFLICT DO NOTHING`);
    const queueB = await api('cl_mod_b').get('/moderation/reports');
    expect(queueB.status).toBe(200);
    expect(queueB.body.items.some((x: any) => x.id === rep.body.id)).toBe(false);
    expect((await api('cl_mod_b').post(`/moderation/reports/${rep.body.id}/decision`, { action: 'REMOVE_CONTENT', reason: 'Spam répété' })).status).toBe(404);
    // Modérateur désigné pour A
    await exec(sql`INSERT INTO cl_moderators (user_id, scope, organization_id, granted_by) VALUES ('cl_director_a', 'ORGANIZATION', ${ORG_A}, 'cl_mod_b') ON CONFLICT DO NOTHING`);
    const decision = await api('cl_director_a').post(`/moderation/reports/${rep.body.id}/decision`, { action: 'REMOVE_CONTENT', reason: 'Spam répété' });
    expect(decision.status).toBe(200);
    expect(decision.body.status).toBe('RESOLVED');
    expect((await api('cl_adult_b').get(`/posts/${postId}`)).status).toBe(404);
    const mine = await api('cl_adult_b').get('/reports/mine');
    expect(mine.body.items.find((x: any) => x.id === rep.body.id).status).toBe('RESOLVED');
    // Recours par l'auteur, examiné par une autre personne
    const sanctions = await api('cl_teacher_a').get('/me/sanctions');
    const action = sanctions.body.items[0];
    expect(action.canAppeal).toBe(true);
    const appeal = await api('cl_teacher_a').post('/appeals', { actionId: action.id, message: 'Ce n’était pas du spam, c’est un cours.' });
    expect(appeal.status).toBe(201);
    const audit = await db.execute(sql`SELECT COUNT(*)::int AS n FROM cl_audit_logs WHERE action = 'MOD_REMOVE_CONTENT'`);
    expect(((audit as any).rows ?? audit)[0].n).toBeGreaterThan(0);
  });

  it('isole les recours issus d’une action directe sans signalement par établissement', async () => {
    const directAction = await api('cl_director_a').post('/moderation/actions', {
      targetType: 'PROFILE',
      targetId: 'cl_teacher_a',
      action: 'WARN_USER',
      reason: 'Vérification du périmètre de recours',
    });
    expect(directAction.status).toBe(201);

    const appeal = await api('cl_teacher_a').post('/appeals', {
      actionId: directAction.body.id,
      message: 'Je demande une révision de cette décision directe.',
    });
    expect(appeal.status).toBe(201);

    const queueB = await api('cl_mod_b').get('/moderation/appeals');
    expect(queueB.status).toBe(200);
    expect(queueB.body.items.some((item: any) => item.id === appeal.body.id)).toBe(false);

    await exec(sql`INSERT INTO cl_moderators (user_id, scope, organization_id, granted_by) VALUES ('cl_mod_a_review', 'ORGANIZATION', ${ORG_A}, 'cl_mod_b') ON CONFLICT DO NOTHING`);
    const queueA = await api('cl_mod_a_review').get('/moderation/appeals');
    expect(queueA.status).toBe(200);
    expect(queueA.body.items.some((item: any) => item.id === appeal.body.id)).toBe(true);

    const foreignDecision = await api('cl_mod_b').post(`/moderation/appeals/${appeal.body.id}/decide`, {
      decision: 'UPHELD',
      reason: 'Test de refus inter-établissements',
    });
    expect(foreignDecision.status).toBe(404);
  });

  it('verrouille le cycle des signalements et interdit au rapporteur de les traiter', async () => {
    await exec(sql`INSERT INTO cl_moderators (user_id, scope, organization_id, granted_by)
      VALUES ('cl_mod_a_review', 'ORGANIZATION', ${ORG_A}, 'cl_director_a') ON CONFLICT DO NOTHING`);
    const { res } = await publishImage('cl_teacher_a', 'PUBLIC');
    const report = await api('cl_mod_a_review').post('/reports', {
      targetType: 'POST', targetId: res.body.post.id, reason: 'SPAM', details: 'Signalement pour vérifier les conflits d’intérêts',
    });
    expect(report.status).toBe(201);

    const selfTake = await api('cl_mod_a_review').post(`/moderation/reports/${report.body.id}/status`, { status: 'IN_REVIEW' });
    expect(selfTake.status).toBe(404);

    const take = await api('cl_director_a').post(`/moderation/reports/${report.body.id}/status`, { status: 'IN_REVIEW' });
    expect(take.status).toBe(200);
    expect(take.body.status).toBe('IN_REVIEW');

    const decision = await api('cl_director_a').post(`/moderation/reports/${report.body.id}/decision`, {
      action: 'REMOVE_CONTENT', reason: 'Contenu non conforme après examen',
    });
    expect(decision.status).toBe(200);
    expect(decision.body.status).toBe('RESOLVED');

    const reopen = await api('cl_director_a').post(`/moderation/reports/${report.body.id}/status`, { status: 'ACTION_REQUIRED' });
    expect(reopen.status).toBe(409);
  });

  it('rend les signalements concurrents idempotents pour un même auteur et une même cible', async () => {
    const { res } = await publishImage('cl_mod_b', 'PUBLIC');
    const payload = { targetType: 'POST', targetId: res.body.post.id, reason: 'SPAM', details: 'Signalement simultané' };
    const [first, second] = await Promise.all([
      api('cl_adult_b').post('/reports', payload),
      api('cl_adult_b').post('/reports', payload),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect([first.body.duplicate === true, second.body.duplicate === true].filter(Boolean)).toHaveLength(1);
    expect(first.body.id).toBe(second.body.id);
  });

  it('commentaires, réponses et suppression par l’auteur', async () => {
    const { res } = await publishImage('cl_teacher_a', 'PUBLIC');
    const postId = res.body.post.id;
    const c = await api('cl_adult_b').post(`/posts/${postId}/comments`, { body: 'Très clair, merci' });
    expect(c.status).toBe(201);
    const reply = await api('cl_teacher_a').post(`/posts/${postId}/comments`, { body: 'Avec plaisir', parentId: c.body.comment.id });
    expect(reply.body.comment.parentId).toBe(c.body.comment.id);
    const list = await api('cl_adult_b').get(`/posts/${postId}/comments`);
    expect(list.body.items[0].replies).toBe(1);
    expect((await api('cl_student_a2').del(`/comments/${c.body.comment.id}`)).status).toBe(403);
    expect((await api('cl_adult_b').del(`/comments/${c.body.comment.id}`)).status).toBe(200);
  });

  it('communautés, événements et recherche sur données réelles', async () => {
    const com = await api('cl_teacher_a').post('/communities', { name: 'Club de robotique', kind: 'CLUB', joinPolicy: 'OPEN' });
    expect(com.status).toBe(201);
    expect(com.body.community.visibility).toBe('INSTITUTION');
    expect((await api('cl_adult_b').get(`/communities/${com.body.community.slug}`)).status).toBe(404);
    const join = await api('cl_student_a').post(`/communities/${com.body.community.slug}/join`);
    expect(join.body.status).toBe('ACTIVE');
    const start = new Date(Date.now() + 86400000).toISOString();
    const ev = await api('cl_teacher_a').post('/events', { title: 'Atelier robots', startsAt: start, location: 'Salle 3', visibility: 'INSTITUTION' });
    expect(ev.status).toBe(201);
    expect(ev.body.event.participantCount).toBe(0);
    const go = await api('cl_student_a').put(`/events/${ev.body.event.id}/participation`);
    expect(go.body.participantCount).toBe(1);
    const cats = await api('cl_teacher_a').get('/discover/categories');
    expect(cats.body.items.every((c: any) => c.count > 0)).toBe(true);
    const trends = await api('cl_teacher_a').get('/discover/trends');
    expect(trends.status).toBe(200);
    const s = await api('cl_teacher_a').get('/search?q=robot');
    expect(s.body.results.clubs.length).toBe(1);
  });
});
