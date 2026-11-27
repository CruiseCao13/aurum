import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginQuoteAuthorization,exchangeQuoteAuthorization} from '../src/server/moomoo.ts';

test('quote OAuth requests PKCE and rejects a broader actual grant without fetching quotes',async ()=>{
  const {url,pending}=await beginQuoteAuthorization({clientId:'synthetic',redirectUri:'https://example.test/broker/callback'});
  assert.equal(new URL(url).searchParams.get('code_challenge_method'),'S256');
  assert.equal(new URL(url).searchParams.get('scope'),'quote:read');
  assert.ok(!url.includes(pending.verifier));
  let calls=0;
  const respond=async()=>{
    calls++;
    return Response.json({scope:'quote:read trade:write',access_token:'synthetic',token_type:'Bearer',expires_in:1800});
  };
  await assert.rejects(exchangeQuoteAuthorization(pending,'synthetic','wrong',respond),/invalid_oauth_callback/);
  await assert.rejects(exchangeQuoteAuthorization(pending,'synthetic',pending.state,respond,pending.until+1),/invalid_oauth_callback/);
  assert.equal(calls,0);
  await assert.rejects(exchangeQuoteAuthorization(pending,'synthetic',pending.state,respond),/unsafe_broker_scope/);
  assert.equal(calls,1);
});

test('quote snapshot uses fixed read endpoint and retains upstream decimal precision and time',async ()=>{
  const {pending}=await beginQuoteAuthorization({clientId:'synthetic',redirectUri:'https://example.test/broker/callback'});
  const stamp=Date.now()-3_600_000;
  const transport:typeof fetch=async (input,init)=>{
    const url=new URL(String(input));
    assert.equal(url.origin,'https://webapi.moomoo.com');
    assert.equal(init?.redirect,'error');
    if(url.pathname==='/oauth2/token') {
      assert.equal((init?.body as URLSearchParams).get('code_verifier'),pending.verifier);
      return Response.json({scope:'quote:read',access_token:'synthetic',token_type:'Bearer',expires_in:1800});
    }
    assert.equal(url.pathname,'/api/v1.0/quote/snapshot');
    assert.deepEqual(JSON.parse(init?.body as string),{code_list:['US.TEST']});
    return new Response(`{"ret_code":0,"data":{"snapshot_list":[{"code":"US.TEST","name":"Synthetic","data_date":"2026-11-25","update_time":${stamp},"last_price":123456789.12345678901234}]}}`);
  };
  const provider=await exchangeQuoteAuthorization(pending,'synthetic',pending.state,transport);
  await assert.rejects(provider.quotes(['SG.ABC']));
  assert.deepEqual(await provider.quotes(['US.TEST','US.TEST']),[{
    symbol:'US.TEST',name:'Synthetic',date:'2026-11-25',time:new Date(stamp).toISOString(),
    price:'123456789.12345678901234',currency:'USD',freshness:'stale'
  }]);
});
