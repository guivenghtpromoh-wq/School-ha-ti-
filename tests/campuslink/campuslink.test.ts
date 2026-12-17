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
    await makeUser('cl_parent_a', ORG_A, 'PARENT', 'Parent Jean');
    await makeUser('cl_student_a', ORG_A, 'ELEVE', 'Élève Paul');
    await makeUser('cl_student_a2', ORG_A, 'ELEVE', 'Élève Rose');
    await makeUser('cl_adult_b', ORG_B, 'PROFESSEUR', 'Prof Luc');
    await makeUser('cl_mod_b', ORG_B, 'PROFESSEUR', 'Modératrice Anne');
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

  it('téléverse, enregistre et affiche une photo de profil avec le même flux binaire que le mobile', async () => {
    const upload = await request(app).post('/api/campuslink/media')
      .set('Authorization', `Bearer ${tokens.cl_teacher_a}`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-CL-Purpose', 'AVATAR')
      .send(PNG);
    expect(upload.status).toBe(201);
    expect(upload.body.kind).toBe('IMAGE');
    const saved = await api('cl_teacher_a').patch('/me/profile', { avatarMediaId: upload.body.id });
    expect(saved.status).toBe(200);
    expect(saved.body.profile.avatarUrl).toBe(`/api/campuslink/media/${upload.body.id}`);
    const image = await api('cl_teacher_a').get(`/media/${upload.body.id}`);
    expect(image.status).toBe(200);
    const cleared = await api('cl_teacher_a').patch('/me/profile', { avatarMediaId: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.profile.avatarUrl).toBeNull();
  });

  it('rejette un fichier dont le contenu ne correspond pas au type', async () => {
    const res = await request(app).post('/api/campuslink/media').set('Authorization', `Bearer ${tokens.cl_teacher_a}`)
      .set('Content-Type', 'video/mp4').send(Buffer.from('<html><script>alert(1)</script></html>'));
    expect(res.status).toBe(415);
  });

  it('accepte un conteneur vidéo MP4 envoyé en binaire et publie le média', async () => {
    // En-tête MP4 minimal : ce test vérifie le transport binaire et le flux API, pas le décodage codec.
    const mp4 = Buffer.alloc(32);
    mp4.writeUInt32BE(24, 0);
    mp4.write('ftyp', 4, 'ascii');
    mp4.write('isom', 8, 'ascii');
    mp4.write('isom', 12, 'ascii');
    mp4.writeUInt32BE(0x200, 16);
    mp4.write('avc1', 20, 'ascii');

    const upload = await request(app).post('/api/campuslink/media')
      .set('Authorization', `Bearer ${tokens.cl_teacher_a}`)
      .set('Content-Type', 'application/octet-stream')
      .set('X-CL-Purpose', 'POST')
      .set('X-CL-Duration', '5000')
      .send(mp4);
    expect(upload.status).toBe(201);
    expect(upload.body.kind).toBe('VIDEO');

    const published = await api('cl_teacher_a').post('/posts', {
      kind: 'VIDEO', mediaId: upload.body.id, durationMs: 5000,
      description: 'Présentation du cours', category: 'EDUCATION', visibility: 'PUBLIC', publish: true,
    });
    expect(published.status).toBe(201);
    expect(published.body.post.kind).toBe('VIDEO');
    expect(published.body.post.status).toBe('AVAILABLE');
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

  it('ne permet plus à l’auteur de consulter une publication retirée par son lien direct', async () => {
    const { res } = await publishImage('cl_teacher_a', 'PUBLIC');
    expect(res.status).toBe(201);
    const postId = res.body.post.id;
    expect((await api('cl_teacher_a').get(`/posts/${postId}`)).status).toBe(200);
    expect((await api('cl_teacher_a').del(`/posts/${postId}`)).status).toBe(200);
    expect((await api('cl_teacher_a').get(`/posts/${postId}`)).status).toBe(404);
    expect((await api('cl_adult_b').get(`/posts/${postId}`)).status).toBe(404);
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

  it('respecte le réglage de fermeture des messages même dans une conversation déjà acceptée', async () => {
    const keyA = 'cl-public-key-a-0123456789';
    const keyB = 'cl-public-key-b-0123456789';
    await exec(sql`UPDATE users SET public_key_e2ee = ${keyA} WHERE id = 'cl_teacher_a'`);
    await exec(sql`UPDATE users SET public_key_e2ee = ${keyB} WHERE id = 'cl_adult_b'`);
    await exec(sql`UPDATE cl_settings SET who_can_message = 'FOLLOWERS', allow_message_requests = TRUE WHERE user_id = 'cl_adult_b'`);
    await exec(sql`INSERT INTO cl_follows (follower_id, following_id, status) VALUES
      ('cl_teacher_a', 'cl_adult_b', 'ACCEPTED'), ('cl_adult_b', 'cl_teacher_a', 'ACCEPTED')
      ON CONFLICT (follower_id, following_id) DO UPDATE SET status = 'ACCEPTED'`);
    const created = await api('cl_teacher_a').post('/conversations', { userId: 'cl_adult_b' });
    expect(created.status).toBe(201);
    await exec(sql`UPDATE cl_settings SET who_can_message = 'NOBODY', allow_message_requests = FALSE WHERE user_id = 'cl_adult_b'`);
    const sent = await api('cl_teacher_a').post(`/conversations/${created.body.id}/messages`, {
      ciphertext: 'ciphertext-valid-length', iv: 'iv-valid-length',
      senderPublicKey: keyA, recipientPublicKey: keyB,
    });
    expect(sent.status).toBe(403);
    expect(sent.body.code).toBe('CLOSED');
  });

  it('bloque les contacts privés élève-adulte et masque les anciennes conversations mixtes', async () => {
    await exec(sql`UPDATE cl_settings SET who_can_message = 'EVERYONE', allow_message_requests = TRUE WHERE user_id = 'cl_teacher_a'`);
    await exec(sql`INSERT INTO cl_follows (follower_id, following_id, status) VALUES
      ('cl_teacher_a', 'cl_student_a', 'ACCEPTED'), ('cl_student_a', 'cl_teacher_a', 'ACCEPTED')
      ON CONFLICT (follower_id, following_id) DO UPDATE SET status = 'ACCEPTED'`);
    const adultPermission = await api('cl_teacher_a').get('/messages/permission/cl_student_a');
    const studentPermission = await api('cl_student_a').get('/messages/permission/cl_teacher_a');
    expect(adultPermission.body).toMatchObject({ allowed: false, code: 'ROLE_BOUNDARY' });
    expect(studentPermission.body).toMatchObject({ allowed: false, code: 'ROLE_BOUNDARY' });
    expect((await api('cl_teacher_a').post('/conversations', { userId: 'cl_student_a' })).status).toBe(403);
    expect((await api('cl_student_a').post('/conversations', { userId: 'cl_teacher_a' })).status).toBe(403);

    await exec(sql`INSERT INTO cl_conversations (id, created_by) VALUES ('cl_legacy_mixed', 'cl_teacher_a') ON CONFLICT DO NOTHING`);
    await exec(sql`INSERT INTO cl_conversation_members (conversation_id, user_id, state) VALUES
      ('cl_legacy_mixed', 'cl_teacher_a', 'ACTIVE'), ('cl_legacy_mixed', 'cl_student_a', 'ACTIVE')
      ON CONFLICT DO NOTHING`);
    expect((await api('cl_teacher_a').get('/conversations/cl_legacy_mixed')).status).toBe(404);
    const inbox = await api('cl_teacher_a').get('/conversations');
    expect(inbox.body.items.some((item: any) => item.peer.id === 'cl_student_a')).toBe(false);
  });

  it('applique la frontière élève-adulte aux comptes parents dans les deux sens', async () => {
    const parentPermission = await api('cl_parent_a').get('/messages/permission/cl_student_a');
    const studentPermission = await api('cl_student_a').get('/messages/permission/cl_parent_a');
    expect(parentPermission.body).toMatchObject({ allowed: false, code: 'ROLE_BOUNDARY' });
    expect(studentPermission.body).toMatchObject({ allowed: false, code: 'ROLE_BOUNDARY' });
    expect((await api('cl_parent_a').post('/conversations', { userId: 'cl_student_a' })).status).toBe(403);
    expect((await api('cl_student_a').post('/conversations', { userId: 'cl_parent_a' })).status).toBe(403);
  });

  it('refuse une demande de suivi si le demandeur est désactivé avant acceptation', async () => {
    await exec(sql`DELETE FROM cl_follows WHERE follower_id = 'cl_student_a2' AND following_id = 'cl_student_a'`);
    const requestFollow = await api('cl_student_a2').post('/users/cl_student_a/follow');
    expect(requestFollow.body.followStatus).toBe('PENDING');
    await exec(sql`UPDATE users SET is_active = FALSE WHERE id = 'cl_student_a2'`);
    const denied = await api('cl_student_a').post('/follow-requests/cl_student_a2/accept');
    expect(denied.status).toBe(404);
    await exec(sql`UPDATE users SET is_active = TRUE WHERE id = 'cl_student_a2'`);
    const accepted = await api('cl_student_a').post('/follow-requests/cl_student_a2/accept');
    expect(accepted.status).toBe(200);
    expect(accepted.body.status).toBe('ACCEPTED');
  });

  it('permet à un professeur de créer et administrer une communauté privée pédagogique', async () => {
    const created = await api('cl_teacher_a').post('/communities', {
      kind: 'COMMUNITY', name: 'Groupe pédagogique du professeur', description: 'Espace privé de classe.',
      visibility: 'PRIVATE', joinPolicy: 'INVITE',
    });
    expect(created.status).toBe(201);
    expect(created.body.community.viewer).toMatchObject({ role: 'OWNER', canManage: true, status: 'ACTIVE' });
    const details = await api('cl_teacher_a').get('/communities/' + created.body.community.slug);
    expect(details.status).toBe(200);
    expect(details.body.community.viewer.role).toBe('OWNER');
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
