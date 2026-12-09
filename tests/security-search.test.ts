import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {securitySearch} from '../src/finance/security-search.ts';

test('public security directory ranks exact ticker first and matches misspelled issuer names',()=>{
  const directory=JSON.parse(readFileSync(new URL('../public/us-securities.json',import.meta.url),'utf8'));
  const search=securitySearch(directory,[{symbol:'HK.00700',name:'Tencent',bare:'00700',exchange:'HKEX'}]);
  assert.equal(search('AAPL')[0].symbol,'US.AAPL');
  assert.ok(search('microsft').some(item=>item.symbol==='US.MSFT'));
  assert.equal(search('00700')[0].symbol,'HK.00700');
  assert.deepEqual(search('x'),[]);
});

test('single-character tickers match exactly without fuzzy results',()=>{
  const search=securitySearch([['US.F','Ford Motor','NYSE'],['US.C','Citigroup','NYSE'],['US.FA','Example','NYSE']]);
  assert.deepEqual(search(' f ').map(item=>item.symbol),['US.F']);
  assert.deepEqual(search('C').map(item=>item.symbol),['US.C']);
  assert.deepEqual(search('x'),[]);
  assert.deepEqual(search(' '),[]);
});
