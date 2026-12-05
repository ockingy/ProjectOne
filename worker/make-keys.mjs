// Run once: `node worker/make-keys.mjs`
// Prints the private JWK (store with `wrangler secret put SIGNING_JWK`, never commit it)
// and the public JWK (paste into PRO_PUBLIC_JWK in index.html).
const {publicKey, privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', publicKey), priv = await crypto.subtle.exportKey('jwk', privateKey);
delete pub.key_ops; delete pub.ext;
console.log('SIGNING_JWK (secret):\n' + JSON.stringify(priv) + '\n');
console.log('PRO_PUBLIC_JWK (public, goes in the app):\n' + JSON.stringify(pub));
