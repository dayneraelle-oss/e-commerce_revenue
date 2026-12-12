import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allocate} from '../src/services/commerce';
import {csv,filters,windowFor} from '../src/services/reports';

test('discount allocation is deterministic and reconciles fractional centavos',()=>{
  assert.deepEqual(allocate(2,[100,100,100]),[1,1,0]);
  assert.deepEqual(allocate(500,[123,377]),[123,377]);
  assert.deepEqual(allocate(0,[0,0]),[0,0]);
});
test('Manila dates map to a half-open UTC interval',()=>{
  const {gte,lt}=windowFor(filters.parse({from:'2026-01-01',to:'2026-01-02'}));
  assert.equal(gte.toISOString(),'2025-12-31T16:00:00.000Z');
  assert.equal(lt.toISOString(),'2026-01-02T16:00:00.000Z');
  assert.equal(filters.safeParse({from:'2026-02-31'}).success,false);
});
test('CSV neutralizes formula-like strings and preserves numeric negatives',()=>{
  assert.equal(csv([{label:' =HYPERLINK("x")',profit:-450}],['label','profit']),`"label","profit"\r\n"' =HYPERLINK(""x"")","-450"\r\n`);
});
