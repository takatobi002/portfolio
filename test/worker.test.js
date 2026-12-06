import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { validate } from '../worker/index.js';
import { validateSlim, slimStats, slimColumns, csvCell, slimInsertSql } from '../worker/slim.js';

const valid = () => ({id:crypto.randomUUID(),cohort:'test-class',consent:true,life_evaluation:0,support:'はい',freedom:'満足',donation:null,government:'回答しない',business:'いいえ'});
test('zero and missing answers stay distinct; invalid consent, scores and choices fail',()=>{
  assert.equal(validate(valid())[2],0);
  for(const patch of [{consent:false},{life_evaluation:11},{life_evaluation:'7'},{support:'<script>'},{cohort:'=CMD()'},{life_evaluation:null,support:null,freedom:null,business:null}]) assert.throws(()=>validate({...valid(),...patch}));
});
test('admin HTML, statistics and CSV require authentication and never cache data',async()=>{
  for(const path of ['/admin','/admin/','/api/admin/cohorts','/api/admin/stats?cohort=test-class','/api/admin/export.csv?cohort=test-class']){
    const r=await worker.fetch(new Request('https://example.com'+path),{ADMIN_PASSWORD:'test-secret'});
    assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');
  }
  const r=await worker.fetch(new Request('https://example.com/admin',{headers:{authorization:'Basic '+btoa('teacher:test-secret')}}),{ADMIN_PASSWORD:'test-secret'});
  assert.equal(r.status,200);assert.match(await r.text(),/先生用集計/);
});
test('submission rejects foreign origins before touching storage',async()=>{
  const r=await worker.fetch(new Request('https://example.com/api/life-evaluation',{method:'POST',headers:{origin:'https://foreign.example','content-type':'application/json'},body:JSON.stringify(valid())}),{});
  assert.equal(r.status,403);
});

const slimAnswers = () => Object.fromEntries(['SLIM-01','SLIM-05','SLIM-11','SLIM-15','SLIM-19','SLIM-21','SLIM-26','SLIM-30','SLIM-34','SLIM-37','SLIM-42','SLIM-48','SLIM-51','SLIM-54','SLIM-59','SLIM-63','SLIM-65','SLIM-69'].map((id,i)=>[id,(i%7)+1]));
const slimValid = () => ({id:crypto.randomUUID(),cohort:'test-class',consent:true,activity:' テニス ',answers:slimAnswers()});
test('SLIM-J validation computes the total server-side and rejects incomplete or out-of-range answers',()=>{
  const v=validateSlim(slimValid());
  assert.equal(v[2],'テニス');
  assert.equal(v[3],v.slice(4).reduce((a,b)=>a+b,0));
  assert.equal(v.length,22);
  assert.equal(validateSlim({...slimValid(),activity:''})[2],null);
  const drop=slimAnswers();delete drop['SLIM-69'];
  for(const patch of [{consent:false},{website:'bot'},{cohort:'a b'},{activity:'あ'.repeat(41)},{activity:'x\u0007'},{activity:42},{answers:drop},{answers:{...slimAnswers(),'SLIM-01':8}},{answers:{...slimAnswers(),'SLIM-01':0}},{answers:{...slimAnswers(),'SLIM-01':'5'}},{answers:null}]) assert.throws(()=>validateSlim({...slimValid(),...patch}));
});
test('SLIM-J admin page and data require authentication; submission checks origin',async()=>{
  for(const path of ['/admin/slim-j','/admin/slim-j/','/api/admin/slim-j/cohorts','/api/admin/slim-j/stats?cohort=test-class','/api/admin/slim-j/export.csv?cohort=test-class']){
    const r=await worker.fetch(new Request('https://example.com'+path),{ADMIN_PASSWORD:'test-secret'});
    assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');
  }
  const ok=await worker.fetch(new Request('https://example.com/admin/slim-j/',{headers:{authorization:'Basic '+btoa('teacher:test-secret')}}),{ADMIN_PASSWORD:'test-secret'});
  assert.equal(ok.status,200);assert.match(await ok.text(),/SLIM-J/);
  const r=await worker.fetch(new Request('https://example.com/api/slim-j',{method:'POST',headers:{origin:'https://foreign.example','content-type':'application/json'},body:JSON.stringify(slimValid())}),{});
  assert.equal(r.status,403);
});
test('SLIM-J statistics and CSV cells are safe',()=>{
  const row=c=>({activity:c,total:18,...Object.fromEntries(slimColumns.map(k=>[k,1]))});
  const s=slimStats([row('テニス'),row(null),{...row('テニス'),total:126,...Object.fromEntries(slimColumns.map(k=>[k,7]))}]);
  assert.equal(s.n,3);assert.equal(s.histogram[0],2);assert.equal(s.histogram[11],1);assert.equal(s.median,18);
  assert.deepEqual(s.activities[0],{label:'テニス',count:2});
  assert.equal(csvCell('=HYPERLINK("x")'),`"'=HYPERLINK(""x"")"`);
  assert.equal(slimInsertSql.split('?').length-1,22);
});
