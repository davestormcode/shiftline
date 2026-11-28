import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import test from "node:test";
import { getStormPmConfig, issueStormPmGrant, readStormPmGrant, verifyStormPmToken } from "../lib/storm-pm-contract.ts";

const secret = randomBytes(32).toString("hex");
const env = { STORM_GIFF_PM_ENABLED: "true", STORM_PM_GIFF_SECRET: secret };
const timestamp = 1_800_000_000;
const claims = {
  v: 1, iss: "storm-pm", aud: "storm-giff:launch", sub: "pm@example.invalid",
  iat: timestamp, exp: timestamp + 180, jti: randomUUID(), intent: "open",
  jobKey: "pm:" + randomUUID(), actor: { name: "PM", email: "pm@example.invalid" },
  job: { reference: "PM-000001", name: "Example", pmName: "PM", location: "", startsAt: null, endsAt: null, syncedAt: null },
};
claims.jobKeys = [claims.jobKey, "onrent:101"];
const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
function signed(body, header = {alg:"HS256",typ:"JWT"}) {
  const message = [encode(header),encode(body)].join(".");
  return message + "." + createHmac("sha256",Buffer.from(secret,"hex")).update(message).digest("base64url");
}

test("accepts the versioned PM assertion only within its bounded lifetime and for this receiver", () => {
  assert.deepEqual(verifyStormPmToken(signed(claims),secret,timestamp),claims);
  assert.equal(verifyStormPmToken(signed(claims),randomBytes(32).toString("hex"),timestamp),null);
  assert.equal(verifyStormPmToken(signed(claims),secret,timestamp - 11),null);
  assert.equal(verifyStormPmToken(signed(claims),secret,claims.exp + 10),null);
  assert.equal(verifyStormPmToken(signed(claims,{alg:"HS256",typ:"other"}),secret,timestamp),null);
  for (const change of [
    {v:2}, {exp:timestamp + 181}, {exp:timestamp}, {iat:null}, {iss:"other"}, {aud:"other"}, {intent:"change"},
    {sub:"elsewhere@example.invalid"}, {jti:""}, {jobKeys:[]}, {jobKeys:["onrent:101"]},
    {jobKeys:[claims.jobKey,claims.jobKey]}, {jobKeys:[claims.jobKey,"onrent:01"]},
    {job:{...claims.job,startsAt:"tomorrow"}}, {job:{...claims.job,name:"x".repeat(501)}},
  ]) assert.equal(verifyStormPmToken(signed({...claims,...change}),secret,timestamp),null);
});

test("requires an explicitly isolated preview or local fixture and pins the production origins", () => {
  const prod = getStormPmConfig({...env,VERCEL_ENV:"production"});
  assert.equal(prod.pmOrigin,"https://pm.storm-tools.com");
  assert.equal(prod.giffOrigin,"https://giff.storm-tools.com");
  assert.equal(getStormPmConfig({...env,VERCEL_ENV:"production",STORM_GIFF_DB_SCHEMA:"storm_giff_preview"}),null);
  const preview = {...env,VERCEL_ENV:"preview",VERCEL_URL:"giff-fixture.vercel.app",STORM_GIFF_DB_SCHEMA:"storm_giff_preview",STORM_GIFF_PM_PREVIEW_ORIGIN:"self",STORM_GIFF_PM_PREVIEW_FIXTURE:"true"};
  assert.equal(getStormPmConfig(preview).pmOrigin,"https://giff-fixture.vercel.app");
  for (const change of [{STORM_GIFF_PM_ENABLED:"false"},{STORM_GIFF_DB_SCHEMA:""},{STORM_GIFF_PM_PREVIEW_FIXTURE:""},{STORM_GIFF_PM_PREVIEW_ORIGIN:"https://pm.storm-tools.com"},{STORM_PM_GIFF_SECRET:"bad"},{PM_ACCESS_CODE:secret}]) {
    assert.equal(getStormPmConfig({...preview,...change}),null);
  }
  const dev = {...env,NODE_ENV:"development",STORM_GIFF_PM_DEV_ORIGIN:"http://localhost:3001",STORM_GIFF_DEV_ORIGIN:"http://localhost:3002"};
  assert.equal(getStormPmConfig(dev).secure,false);
  assert.equal(getStormPmConfig({...dev,VERCEL:"1"}),null);
  assert.equal(getStormPmConfig({...dev,STORM_GIFF_PM_DEV_ORIGIN:"https://pm.storm-tools.com"}),null);
});

test("a planner grant stays scoped to its event, integration and absolute sign-in lifetime", () => {
  const config = getStormPmConfig({...env,VERCEL_ENV:"production"});
  const id = randomUUID();
  const first = issueStormPmGrant(config,id,claims,timestamp);
  assert.equal(readStormPmGrant(config,id,first.token,timestamp).jobKey,claims.jobKey);
  assert.equal(readStormPmGrant(config,randomUUID(),first.token,timestamp),null);
  assert.equal(readStormPmGrant({...config,pmOrigin:"https://other.invalid"},id,first.token,timestamp),null);
  assert.equal(readStormPmGrant(config,id,first.token,first.expiresAt),null);
  assert.equal(readStormPmGrant(config,id,first.token,first.expiresAt,true).actor,claims.sub);
  assert.equal(readStormPmGrant(config,id,first.token,first.expiresAt + 3600),null);
  assert.equal(readStormPmGrant(config,id,first.token,first.expiresAt + 3600,true).actor,claims.sub);
  assert.equal(first.maxAge,8*3600);
  const end = timestamp + 8*3600;
  const last = issueStormPmGrant(config,id,claims,end - 60,timestamp);
  assert.equal(last.expiresAt,end);
  assert.equal(readStormPmGrant(config,id,last.token,end,true),null);
  assert.throws(()=>issueStormPmGrant(config,id,claims,end,timestamp));
});
