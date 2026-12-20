import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
  publicKeyEncoding: { type: 'spki', format: 'der' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const uncompressedPoint = publicKey.subarray(-65);
if (uncompressedPoint.length !== 65 || uncompressedPoint[0] !== 4) {
  throw new Error('Unable to export the P-256 public point.');
}

console.log('WEB_PUSH_VAPID_PUBLIC_KEY=' + uncompressedPoint.toString('base64url'));
console.log('WEB_PUSH_VAPID_PRIVATE_KEY=' + privateKey.replace(/\\n/g, '\\\\n'));
console.log('WEB_PUSH_VAPID_SUBJECT=mailto:YOUR-REAL-ADMIN-EMAIL');
console.error('Store these values in Railway secrets. Never commit the private key.');
