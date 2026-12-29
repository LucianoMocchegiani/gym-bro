import { agentRuntimeSessionUrl } from './agent-runtime-link.ts';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

describe('agentRuntimeSessionUrl', () => {
  it('arma el vínculo con ambos tokens en el fragmento', () => {
    const url = agentRuntimeSessionUrl({
      baseUrl: 'https://agent-runtime.faciliter.xyz/',
      accessToken: 'acc 1',
      refreshToken: 'ref/2',
    });
    assert.ok(url);
    const [base, hash] = url.split('#');
    assert.equal(base, 'https://agent-runtime.faciliter.xyz/');
    const params = new URLSearchParams(hash);
    assert.equal(params.get('access_token'), 'acc 1');
    assert.equal(params.get('refresh_token'), 'ref/2');
  });

  it('no arma nada si falta alguno de los tokens', () => {
    assert.equal(agentRuntimeSessionUrl({ baseUrl: 'https://x', accessToken: 'a', refreshToken: '' }), null);
    assert.equal(agentRuntimeSessionUrl({ baseUrl: '', accessToken: 'a', refreshToken: 'r' }), null);
  });
});
