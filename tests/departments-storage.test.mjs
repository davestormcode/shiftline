import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

// Optional local PostgreSQL engine; never connects to a hosted database.
test('department storage is shared and revision-guarded in PostgreSQL', { skip: !process.env.GIFF_TEST_POSTGRES_MODULE }, async t => {
  assert.notEqual(process.env.STORM_GIFF_DB_SCHEMA, 'storm_giff_preview', 'Run this local test without hosted preview settings');
  const { PGlite } = await import(process.env.GIFF_TEST_POSTGRES_MODULE);
  const database = new PGlite();
  const fragment = Symbol('sql');
  function query(text, params=[]) {
    return { [fragment]:true, text, params,
      then(resolve,reject){return database.query(text,params).then(result=>result.rows).then(resolve,reject);}
    };
  }
  function sql(parts,...values) {
    let text=parts[0]; const params=[];
    values.forEach((value,i)=>{
      if(value?.[fragment]) {const offset=params.length;text+=value.text.replace(/\$(\d+)/g,(_,n)=>'$'+(Number(n)+offset));params.push(...value.params);}
      else {params.push(value);text+='$'+params.length;}
      text+=parts[i+1];
    });
    return query(text,params);
  }
  sql.query=query;
  const previousSql = globalThis.shiftlineSql;
  globalThis.shiftlineSql=sql;
  const hooks = registerHooks({resolve(specifier,context,next){
   if(specifier==='server-only')return {url:'data:text/javascript,export {}',shortCircuit:true};
   if(specifier.startsWith('.')){
    const base=new URL(specifier,context.parentURL);
    for(const suffix of ['/index.ts','.ts'])if(existsSync(fileURLToPath(base)+suffix))return {url:base.href+suffix,shortCircuit:true};
   }
   return next(specifier,context);
  }});
  t.after(async () => {
    hooks.deregister();
    globalThis.shiftlineSql = previousSql;
    await database.close();
  });
  const {ensureSchema}=await import('../db/index.ts');
  const {readLiveShift,changeLiveShift}=await import('../lib/live-shift.ts');
  await ensureSchema();
  const a=randomUUID(),b=randomUUID(),legacy=randomUUID();
  await sql`INSERT INTO events (id,name) VALUES (${a},'Department test A'),(${b},'Department test B')`;
  await sql`INSERT INTO jobs (id,event_id,title) VALUES (${legacy},${a},'Existing task')`;
  assert.equal((await readLiveShift(a)).board.tasks[0].department,'Anyone');
  assert.deepEqual((await readLiveShift(b)).board.departments,['Anyone']);
  const add=(department,titles=['Lighting task'])=>({type:'add',day:'day-1',titles,location:'Stage',people:2,hours:1,department});
  let one=await changeLiveShift(a,add('Lighting',['Focus lights','Patch dimmers']),0);
  assert.deepEqual(one.board.tasks.slice(-2).map(t=>t.department),['Lighting','Lighting']);
  let two=await readLiveShift(b);assert.equal(two.revision,0);assert.deepEqual(two.board.departments,['Anyone','Lighting']);
  two=await changeLiveShift(b,add('LIGHTING'),two.revision);assert.equal(two.board.tasks[0].department,'Lighting');
  await assert.rejects(changeLiveShift(a,add('Failed save'),0),/Someone updated/);
  assert.ok(!(await readLiveShift(b)).board.departments.includes('Failed save'));
  assert.equal((await database.query("SELECT count(*)::int AS count FROM departments WHERE key='lighting'")).rows[0].count,1);
  let task=one.board.tasks.at(-1);
  one=await changeLiveShift(a,{type:'edit',...task,department:'Sound',title:task.title},one.revision);
  assert.equal(one.board.tasks.at(-1).department,'Sound');
  const oldConfirm={type:'complete',id:task.id,completedBy:'Test crew',taskVersion:task.version};
  await assert.rejects(changeLiveShift(a,oldConfirm,one.revision),/job has changed/);
  task=one.board.tasks.at(-1);
  one=await changeLiveShift(a,{...oldConfirm,taskVersion:task.version},one.revision);assert.equal(one.board.tasks.at(-1).done,true);
  const completedAt=one.board.tasks.at(-1).completedAt;
  assert.ok(Number.isFinite(Date.parse(completedAt)), 'The display receives the saved PostgreSQL completion time');
  assert.equal((await changeLiveShift(a,{...oldConfirm,taskVersion:task.version},one.revision)).board.tasks.at(-1).completedAt,completedAt);
  const oldEditor={type:'edit',...one.board.tasks.at(-1),title:'Retain tag from older editor'};delete oldEditor.department;
  one=await changeLiveShift(a,oldEditor,one.revision);assert.equal(one.board.tasks.at(-1).department,'Sound');
  assert.equal(one.board.tasks.at(-1).completedAt,completedAt,'Editing the task does not restart its display timer');
  one=await changeLiveShift(a,{...oldEditor,department:''},one.revision);assert.equal(one.board.tasks.at(-1).department,'Anyone');
  one=await changeLiveShift(a,{type:'remove',id:task.id},one.revision);assert.ok(one.board.departments.includes('Sound'));
  const saved=await sql`SELECT count(*)::int AS count FROM activity WHERE event_id=${a}`;assert.equal(saved[0].count,6);

  await t.test('moving a live job preserves its fields, order and activity with revision protection', async () => {
    const eventId = randomUUID();
    await sql`INSERT INTO events (id,name) VALUES (${eventId},'Shift move test')`;
    let state = await readLiveShift(eventId);
    state = await changeLiveShift(eventId, {type:'addDay',label:'Show morning'}, state.revision);
    const nextDay = state.board.days.at(-1).id;
    state = await changeLiveShift(eventId, {...add('Lighting',['First job','Job to move']),details:'Keep this description',hours:1.75}, state.revision);
    state = await changeLiveShift(eventId, {...add('Sound',['Existing next-shift job']),day:nextDay}, state.revision);
    const id = state.board.tasks.find(task => task.title === 'Job to move').id;
    await sql`UPDATE jobs SET status='blocked', blocked_reason='Waiting for access', priority='high', assignee='Alex' WHERE id=${id}`;
    state = await readLiveShift(eventId);
    const before = state.board.tasks.find(task => task.id === id);
    const action = {type:'moveToNextShift',id};
    const moved = await changeLiveShift(eventId, action, state.revision, 'Test PM');
    const after = moved.board.tasks.at(-1);
    assert.deepEqual(after, {...before,day:nextDay,version:after.version});
    assert.notEqual(after.version,before.version);
    assert.equal(moved.board.activeDay,state.board.activeDay);
    assert.deepEqual(moved.board.tasks.slice(0,-1),state.board.tasks.filter(task=>task.id!==id));
    assert.equal(moved.revision,state.revision+1);
    await assert.rejects(changeLiveShift(eventId,action,state.revision),/Someone updated/);
    await assert.rejects(changeLiveShift(eventId,action,moved.revision),/Add another day/);
    assert.equal((await readLiveShift(eventId)).revision,moved.revision);
    const entries = await sql`SELECT action, actor, description FROM activity WHERE event_id=${eventId} AND action='task_moved'`;
    assert.equal(entries.length,1);
    assert.equal(entries[0].actor,'Test PM');
    assert.match(entries[0].description,/Job to move.*Show morning/);
  });
});
