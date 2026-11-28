import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import test from "node:test";

// Opt-in: run against the exact deployment's isolated preview database using a
// temporary standalone PIN and the PM sender's createGiffToken export.
test("PM opens resolve to one GIFF across retries, concurrent aliases and manual links", { skip: !process.env.STORM_PM_TEST_PREVIEW }, async () => {
  const origin = new URL(process.env.STORM_PM_TEST_PREVIEW).origin;
  assert.match(origin, /^https:\/\/shiftline-[a-z0-9]{9}-storm-events\.vercel\.app$/);
  assert.equal(process.env.STORM_GIFF_DB_SCHEMA, "storm_giff_preview");
  assert.equal(process.env.STORM_GIFF_PM_PREVIEW_FIXTURE, "true");
  assert.match(process.env.STORM_PM_GIFF_SECRET || "", /^[0-9a-f]{64}$/);
  const { createGiffToken } = await import(pathToFileURL(process.env.STORM_PM_TEST_SIGNER));
  const env = { NODE_ENV: "development", STORM_GIFF_ENABLED: "true", STORM_GIFF_DEV_ORIGIN: "http://localhost:3401",
    STORM_PM_GIFF_SECRET: process.env.STORM_PM_GIFF_SECRET };
  const actor = { name: "Mapping QA", email: "mapping-qa@example.invalid" };
  const tag = "PM mapping QA " + randomUUID().slice(0,8);
  const pmKey = () => "pm:" + randomUUID();
  const external = () => String(BigInt("0x" + randomUUID().replaceAll("-", "").slice(0, 15)));
  const sign = (id, providerId = null, intent = "open", who = actor) => createGiffToken(who, {
    id, source:id.split(":")[0], providerId, name:tag, reference:"Mapping test", location:"Fictional venue",
    startsAt:null, endsAt:"2026-12-01T14:00:00Z", syncedAt:null,
  }, intent, env);
  const ids = new Set();
  const call = (path, {method="GET", json, cookie, form} = {}) => fetch(new URL(path,origin), {
    method, redirect:"manual",
    headers: { Origin:origin,
      "x-vercel-trusted-oidc-idp-token": process.env.VERCEL_OIDC_TOKEN,
      ...(cookie ? {cookie} : {}), ...(form ? {"Content-Type":"application/x-www-form-urlencoded"} : json ? {"Content-Type":"application/json"} : {}) },
    body:form || (json ? JSON.stringify(json) : undefined),
  });
  function cookieValue(response, starts) {
    const entry = response.headers.getSetCookie().find(c => c.startsWith(starts));
    assert.ok(entry, "Expected a scoped session cookie"); return entry.split(";")[0];
  }
  async function open(token, expected = 303) {
    const response = await call("/integrations/storm-pm/launch",{method:"POST",form:new URLSearchParams({token})});
    assert.equal(response.status,expected,"Open signed test job");
    if (expected !== 303) return;
    const url = new URL(response.headers.get("location"));
    assert.equal(url.origin,origin);
    const id = url.pathname.split("/").at(-1);
    assert.match(id,/^[a-f\d-]{36}$/); ids.add(id);
    return {id, cookie:cookieValue(response,"__Host-giff-stormpm-"+id+"=")};
  }
  const login = await call("/api/pm/session",{method:"POST",json:{accessCode:process.env.PM_ACCESS_CODE}});
  assert.equal(login.status,200,"Sign in to the isolated GIFF preview");
  const pm = cookieValue(login,"shiftline_pm_session=");
  const eventList = async () => (await (await call("/api/pm/events",{cookie:pm})).json()).events;
  const link = (eventId,jobKey,cookie=pm) => call("/api/integrations/storm-pm/link", {cookie,method:"POST",json:{eventId,jobKey}});
  const manual = async label => {
    const r = await call("/api/pm/events",{cookie:pm,method:"POST",json:{name:tag+" "+label,pmName:"Standalone PM"}});
    assert.equal(r.status,201);
    const id = (await r.json()).createdEvent.id; ids.add(id); return id;
  };
  const archive = id => call("/api/pm/events",{method:"PATCH",cookie:pm,json:{action:"archiveEvent",eventId:id}});
  try {
    const a = pmKey(), onrent = external();
    const same = sign(a);
    const [one,two,three] = await Promise.all([open(same), open(sign(a)), open(sign(a,null,"open",{name:"Second PM",email:"second@example.invalid"}))]);
    assert.deepEqual([two.id,three.id],[one.id,one.id]);
    await open(same,409);
    const boardPath = "/integrations/storm-pm/events/"+one.id+"/board";
    const before = await (await call(boardPath,{cookie:one.cookie})).json();
    assert.equal(before.departureAt,null);
    const saved = await call(boardPath,{cookie:one.cookie,method:"PATCH",json:{
      revision:before.revision, action:{type:"add",day:before.board.activeDay,titles:["Retain this row"],location:"",hours:1,people:1},
    }});
    assert.equal(saved.status,200);
    const reference = await saved.json();
    const exported = await open(sign(a,onrent));
    assert.equal(exported.id,one.id);
    assert.equal((await open(sign("onrent:"+onrent,onrent))).id,one.id);
    assert.deepEqual((await (await call(boardPath,{cookie:exported.cookie})).json()).board,reference.board);
    const readyAction = { revision:reference.revision, action:{type:"setReadyBy",readyBy:"2027-07-06T08:00"} };
    const scopedWrite = (json,cookie=exported.cookie) => call(boardPath,{method:"PATCH",cookie,json});
    const publicPath = "/api/shifts/"+one.id;
    assert.equal((await call(publicPath,{method:"PATCH",json:readyAction})).status,401);
    assert.equal((await scopedWrite(readyAction,"")).status,401);
    assert.equal((await scopedWrite(readyAction)).status,200);
    const readyBoard = await (await call(publicPath)).json();
    assert.equal(readyBoard.departureAt,"2027-07-06T07:00:00.000Z");
    assert.equal(readyBoard.revision,reference.revision+1);
    assert.equal((await scopedWrite(readyAction)).status,409);
    const cleared = await call(publicPath,{method:"PATCH",cookie:pm,json:{revision:readyBoard.revision,action:{type:"setReadyBy",readyBy:""}}});
    assert.equal(cleared.status,200);
    assert.equal((await cleared.json()).departureAt,null);
    const renew = async (token,cookie=one.cookie,id=one.id) => call("/integrations/storm-pm/renew",{cookie,method:"POST",json:{token,eventId:id}});
    assert.equal((await renew(sign(a,onrent,"renew"))).status,200);
    assert.equal((await renew(sign(pmKey(),null,"renew"))).status,401);

    const raceKey=pmKey(), raceOnrent=external();
    const [overlapA,overlapB] = await Promise.all([open(sign(raceKey,raceOnrent)),open(sign("onrent:"+raceOnrent,raceOnrent))]);
    assert.equal(overlapA.id,overlapB.id); assert.notEqual(overlapA.id,one.id);
    const other=external(), otherEvent=await open(sign("onrent:"+other,other));
    await open(sign(a,other),409);
    assert.notEqual(otherEvent.id,one.id);
    assert.equal((await call("/integrations/storm-pm/events/"+otherEvent.id+"/board",{cookie:one.cookie})).status,401);
    assert.equal((await call("/api/pm/events",{cookie:one.cookie})).status,401);

    const designated=await manual("manual"), dedicatedKey=pmKey();
    assert.equal((await link(designated,dedicatedKey,one.cookie)).status,401);
    const linked=await link(designated,dedicatedKey); assert.equal(linked.status,200);
    assert.deepEqual((await linked.json()).jobKeys,[dedicatedKey]);
    assert.equal((await open(sign(dedicatedKey))).id,designated);
    assert.equal((await link(designated,a)).status,409);
    assert.equal((await archive(designated)).status,200);
    assert.equal((await open(sign(dedicatedKey))).id,designated);
    const actual = (await eventList()).filter(e=>e.name.startsWith(tag));
    assert.equal(actual.length,4,"No orphan GIFFs after concurrent opens, denied renewal or alias conflicts");
    assert.ok(actual.find(e=>e.id===designated)?.archived);
    const receipts = (await (await call("/api/pm/events?activityEventId="+one.id,{cookie:pm})).json()).activity;
    assert.equal(receipts.filter(e=>e.action==="pm_event_created").length,1);
    assert.ok(receipts.some(e=>e.action==="pm_job_linked" && e.actor===actor.email));
    assert.ok(receipts.some(e=>e.action==="ready_by_updated" && e.actor===actor.email));
  } finally {
    for (const event of (await eventList()).filter(e=>e.name.startsWith(tag))) {
      assert.ok(ids.has(event.id) || event.name === tag,"Only the test's generated records may be archived");
      if (!event.archived) assert.equal((await archive(event.id)).status,200);
    }
  }
});
