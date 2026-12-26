const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const exportsForTest={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/features/dashboard/notification-read.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports:exportsForTest});
const {parseReadState,unreadNotificationCount,notificationReadKey,waitingNotificationIds}=exportsForTest;
test('viewed notifications stay read after reloading saved state',()=>{
 const saved=JSON.stringify({waiting:['1:late:2026-12-26'],alerts:[42],complaints:3});
 assert.equal(unreadNotificationCount(parseReadState(saved),['1:late:2026-12-26'],[42],3),0);
});
test('a new pending item becomes unread even when the pending total stays the same',()=>{
 const read=parseReadState(JSON.stringify({waiting:['old'],alerts:[1],complaints:2}));
 assert.equal(unreadNotificationCount(read,['replacement'],[1],2),1);
 assert.equal(unreadNotificationCount(read,[],[1],1),0);
 assert.equal(unreadNotificationCount(read,['old'],[1,2],3),2);
});
test('viewing waiting items does not mark unrelated alerts read',()=>{
 const read=parseReadState(JSON.stringify({waiting:['pending'],alerts:[],complaints:0}));
 assert.equal(unreadNotificationCount(read,['pending'],[1],2),2);
});
test('read state is isolated by account and safely handles invalid stored data',()=>{
 assert.notEqual(notificationReadKey(1),notificationReadKey(2));
 for(const raw of ['', 'null', '{', '{"waiting":false,"alerts":3}']) assert.equal(unreadNotificationCount(parseReadState(raw),['item'],[1]),2);
});
test('pending items are identified individually without duplicate department memberships',()=>{
 const person={userId:7,late:['2026-12-26'],early:[],absent:[],leave:[{id:5}]};
 const data={departments:[{people:[person]}],forHr:[person]};
 assert.deepEqual(Array.from(waitingNotificationIds(data)),['7:late:2026-12-26','leave:5']);
});
