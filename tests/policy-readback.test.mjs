import test from 'node:test';
import assert from 'node:assert/strict';
import {policySaveOutcome} from '../public/policy-actions.mjs';
test('a save receipt without verified readback cannot claim the current fee',()=>{
  for(const readbackVerified of [false,undefined,null]){
    const outcome=policySaveOutcome({readbackVerified,record:{upgrade_fee_usd:500,revision:2}});
    assert.equal(outcome.verified,false);
    assert.match(outcome.status,/not verified/);
    assert.match(outcome.status,/Read saved fee/);
    assert.doesNotMatch(outcome.status,/Saved and read back/);
  }
});
test('verified readback requires a record before updating the scenario',()=>{
  assert.equal(policySaveOutcome({readbackVerified:true}).verified,false);
  assert.equal(policySaveOutcome({readbackVerified:true,record:{upgrade_fee_usd:500,revision:2}}).verified,true);
});
