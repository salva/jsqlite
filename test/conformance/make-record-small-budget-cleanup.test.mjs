import test from 'node:test';
import assert from 'node:assert/strict';
import {VdbeStatement, DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';
import {KeyInfo} from '../../src/internal/comparison.ts';
import {PrivateStateByteBudget} from '../../src/internal/private-state.ts';

// Numeric TEXT scanning is admitted first, but the packed reservation must
// fail atomically while that scratch is live, before reaching Insert.
test('MakeRecord small-budget admission failure is atomic and retains error across reset', async () => {
  const reserve = PrivateStateByteBudget.prototype.reserve;
  const release = PrivateStateByteBudget.prototype.release;
  const budgets = new Set(), events = [];
  PrivateStateByteBudget.prototype.reserve = function(bytes, ...args) {
    budgets.add(this);
    const before = this.usedBytes;
    try {
      const result = reserve.call(this, bytes, ...args);
      if (bytes) events.push(['reserve', before, bytes, this.usedBytes]);
      return result;
    } catch (error) {
      events.push(['reject', before, bytes, this.usedBytes]);
      throw error;
    }
  };
  PrivateStateByteBudget.prototype.release = function(bytes) {
    const before = this.usedBytes;
    const result = release.call(this, bytes);
    if (bytes) events.push(['release', before, bytes, this.usedBytes]);
    return result;
  };
  const trace = [
    ['reserve', 0, 3, 3], ['reserve', 3, 76, 79], ['reject', 79, 71, 79],
    ['release', 79, 76, 3], ['release', 3, 3, 0],
  ];
  const refunded = () => {
    assert.ok(budgets.size > 0);
    for (const budget of budgets) {
      const a = budget.snapshot();
      assert.equal(budget.usedBytes, 0);
      assert.equal(a.memBytes + a.recordBytes + a.scratchBytes, 0);
      assert.equal(a.chargedBytes, a.refundedBytes);
    }
  };
  const isLimit = error => error.kind === 'limit' && error.message === 'private state exceeds total byte limit';
  let statement, primary;
  try {
    statement = new VdbeStatement({ops: [
      {code:'OpenEphemeral',p1:1,keyInfo:new KeyInfo({encoding:'utf-8',totalFieldCount:2,keyFieldCount:0,terms:[]})},
      {code:'Integer',p1:7n,p2:1},{code:'String8',p1:new TextEncoder().encode('abc'),p2:2},
      {code:'MakeRecord',p1:1,p2:2,p3:3,p4Affinity:['blob','numeric']},{code:'NewRowid',p1:1,p2:4},
      {code:'Insert',p1:1,p2:3,p3:4},{code:'Halt'},
    ],registers:5,encoding:'utf-8',columns:[],parameters:[],maxRows:1,maxWorkUnits:100,maxResultBytes:1000,
    privateStateLimits:{...DEFAULT_PRIVATE_STATE_LIMITS,maxEntries:1,maxKeyBytes:32,maxBytes:81}},()=>{},()=>()=>{},()=>{});
    let saved;
    await assert.rejects(statement.step(), error => {saved=error;return isLimit(error);});
    assert.deepEqual(events, trace);
    refunded();
    await assert.rejects(statement.step(), error=>error===saved);
    assert.throws(()=>statement.reset(),error=>error===saved);
    statement.reset();
    assert.deepEqual(events, trace, 'sticky step and reset do not rerun admission');
    events.length=0;
    let second;
    await assert.rejects(statement.step(),error=>{second=error;return isLimit(error)&&error!==saved;});
    assert.deepEqual(events, trace);
    refunded();
    assert.throws(()=>statement.reset(),error=>error===second);
    statement.reset();
    statement.finalize();statement=undefined;
    refunded();
    assert.deepEqual(events, trace, 'reset and finalize do not refund twice');
  } catch (error) {
    primary=error; throw error;
  } finally {
    try {statement?.finalize();} catch (error) {if(!primary)throw error;} finally {
      PrivateStateByteBudget.prototype.reserve=reserve;
      PrivateStateByteBudget.prototype.release=release;
    }
  }
});
