// Publishes firestore.rules to Firebase (used by the GitHub Pages workflow).
// Needs the service-account JSON in the FIREBASE_SERVICE_ACCOUNT environment variable.
// Talks to the Firebase Rules API directly, so it needs only the permission to publish rules.
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';

const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}');
if (!sa.client_email || !sa.private_key) {
  console.log('No FIREBASE_SERVICE_ACCOUNT – skipping');
  process.exit(0);
}
const project = process.env.FIREBASE_PROJECT || sa.project_id;
const b64 = (x) => Buffer.from(x).toString('base64url');

// 1. a short-lived access token for the service account
const now = Math.floor(Date.now() / 1000);
const claims = { iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600 };
const unsigned = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify(claims))}`;
const jwt = `${unsigned}.${crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key, 'base64url')}`;
const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }),
});
const { access_token: token, error_description } = await tokenRes.json();
if (!token) throw new Error(`Could not sign in with the service account: ${error_description || tokenRes.status}`);

const api = async (method, path, body) => {
  const res = await fetch(`https://firebaserules.googleapis.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data.error?.message || ''}`);
  return data;
};

// 2. upload the rules (Google compiles them and refuses anything invalid)
const source = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const ruleset = await api('POST', `projects/${project}/rulesets`, { source: { files: [{ name: 'firestore.rules', content: source }] } });

// 3. make them the live Firestore rules
const release = `projects/${project}/releases/cloud.firestore`;
await api('PATCH', release, { release: { name: release, rulesetName: ruleset.name } });
console.log(`Published firestore.rules to ${project} (${ruleset.name})`);
