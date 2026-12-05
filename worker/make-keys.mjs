// Makes the ECDSA P-256 licence signing key pair.
//   node worker/make-keys.mjs            -> prints both (local use; never commit the private one)
//   node worker/make-keys.mjs --split    -> writes the private JWK to ./signing.jwk and prints only the public JWK
//                                           (used by the deploy workflow so the private key never reaches the logs)
import {writeFileSync} from 'node:fs';
const {publicKey, privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', publicKey), priv = await crypto.subtle.exportKey('jwk', privateKey);
delete pub.key_ops; delete pub.ext;
if (process.argv.includes('--split')) {
  writeFileSync('signing.jwk', JSON.stringify(priv), {mode: 0o600});
  console.log(JSON.stringify(pub));
} else {
  console.log('SIGNING_JWK (secret):\n' + JSON.stringify(priv) + '\n');
  console.log('PRO_PUBLIC_JWK (public, goes in the app):\n' + JSON.stringify(pub));
}
