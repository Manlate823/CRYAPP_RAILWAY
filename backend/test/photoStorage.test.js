const test = require('node:test');
const assert = require('node:assert');

function load(env) {
  Object.assign(process.env, { S3_BUCKET: 'bkt', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's', S3_REGION: 'auto' }, env);
  delete require.cache[require.resolve('../photoStorage')];
  return require('../photoStorage');
}

test('endpoint without a path does not hang and signs virtual-hosted URL', () => {
  const { _signedRequest } = load({ S3_ENDPOINT: 'https://storage.example.com', S3_URL_STYLE: 'virtual' });
  const r = _signedRequest('GET', 'a.jpg');
  assert.equal(r.target.href, 'https://bkt.storage.example.com/a.jpg');
});

test('endpoint with trailing slash and path-style', () => {
  const { _signedRequest } = load({ S3_ENDPOINT: 'https://storage.example.com/', S3_URL_STYLE: 'path' });
  assert.equal(_signedRequest('GET', 'a.jpg').target.href, 'https://storage.example.com/bkt/a.jpg');
});

test('endpoint with a base path keeps it', () => {
  const { _signedRequest } = load({ S3_ENDPOINT: 'https://storage.example.com/base//', S3_URL_STYLE: 'virtual' });
  assert.equal(_signedRequest('GET', 'a.jpg').target.href, 'https://bkt.storage.example.com/base/a.jpg');
});
