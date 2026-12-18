import { createECDH } from 'node:crypto';

const ecdh = createECDH('prime256v1');
ecdh.generateKeys();
const publicKey = ecdh.getPublicKey(undefined, 'uncompressed').toString('base64url');
const privateKey = ecdh.getPrivateKey().toString('base64url');

console.log('Copiez les variables dans les services indiqués. Ne publiez jamais la clé privée.\n');
console.log(`CAMPUSLINK_VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`CAMPUSLINK_VAPID_PRIVATE_KEY=${privateKey}`);
console.log('CAMPUSLINK_VAPID_SUBJECT=mailto:adresse-de-contact@votre-domaine.ht');
console.log(`VITE_CAMPUSLINK_VAPID_PUBLIC_KEY=${publicKey}`);
