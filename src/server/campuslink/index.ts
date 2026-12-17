/**
 * CampusLink — point d'entrée serveur.
 * Monté sous /api/campuslink, derrière l'authentification School Haïti existante
 * (aucun compte ni mot de passe propre à CampusLink).
 */
import { Router } from 'express';
import { loadViewer } from './core.ts';
import { mediaRouter } from './media.ts';
import { postsRouter } from './posts.ts';
import { commentsRouter } from './comments.ts';
import { socialRouter } from './social.ts';
import { feedRouter } from './feed.ts';
import { searchRouter } from './search.ts';
import { messagingRouter } from './messaging.ts';
import { notificationsRouter } from './notifications.ts';
import { communitiesRouter } from './communities.ts';
import { eventsRouter } from './events.ts';
import { institutionsRouter } from './institutions.ts';
import { moderationRouter } from './moderation.ts';
import { adminRouter } from './admin.ts';

export function createCampusLinkRouter(): Router {
  const r = Router();
  r.use(loadViewer as any);
  r.use(adminRouter());
  r.use(moderationRouter());
  r.use(mediaRouter());
  r.use(feedRouter());
  r.use(postsRouter());
  r.use(commentsRouter());
  r.use(socialRouter());
  r.use(searchRouter());
  r.use(messagingRouter());
  r.use(notificationsRouter());
  r.use(communitiesRouter());
  r.use(eventsRouter());
  r.use(institutionsRouter());
  r.use((_req, res) => res.status(404).json({ error: 'Ressource CampusLink introuvable.', code: 'NOT_FOUND' }));
  return r;
}
