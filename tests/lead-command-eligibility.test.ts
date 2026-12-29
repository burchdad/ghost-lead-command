import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {NextRequest} from "next/server";
import {middleware} from "../middleware";
import {POST} from "../src/app/api/lead-eligibility/check/route";
import {identity, flags, result, type Flags} from "../src/lib/eligibility-read";

const key = "a".repeat(64);
const target = "/api/lead-eligibility/check";
process.env.LEAD_COMMAND_ELIGIBILITY_KEY_HASH = createHash("sha256").update(key).digest("hex");
process.env.LEAD_COMMAND_ACCESS_KEY = "fixture-legacy-operator";
function request(path:string, token?:string, raw="{}", method="POST") {
  return new NextRequest("https://example.invalid"+path,{method,headers:{"content-type":"application/json",...(token?{authorization:"Bearer "+token}:{})},...(method==="POST"?{body:raw}:{})});
}
test("dedicated route rejects missing, incorrect and operator credentials", async()=>{
  for (const token of [undefined,"b".repeat(64),"fixture-legacy-operator"]) {
    assert.equal((await POST(request(target,token))).status,401);
  }
});
test("dedicated credential cannot access legacy or public actions", async()=>{
  for (const path of ["/api/leads","/api/suppression","/api/agent/run","/api/sendgrid/test","/api/waitlist"]) {
    assert.equal((await middleware(request(path,key))).status,401);
  }
  assert.equal((await middleware(request(target,key))).headers.get("x-middleware-next"),"1");
  assert.equal((await middleware(request("/api/leads","fixture-legacy-operator"))).headers.get("x-middleware-next"),"1");
});
test("bad input fails before database access", async()=>{
  for (const body of ["{}", '{"email":"malformed"}','{"email":"sample@example.invalid","workspaceId":"other"}','{"company":"'+ "x".repeat(2500)+'"}']) {
    assert.equal((await POST(request(target,key,body))).status,400);
  }
});
test("normalization and fail-closed output", ()=>{
  assert.deepEqual(identity({email:" A@EXAMPLE.INVALID ",domain:"WWW.EXAMPLE.INVALID",phone:"+1 (903) 555-0100",company:" Test  Company "}),{email:"a@example.invalid",domain:"example.invalid",phone:"19035550100",company:"test company"});
  const v = Object.fromEntries(flags.map(k=>[k,false])) as Flags;
  assert.equal(result(v).status,"no_match_in_lead_command");
  assert.equal(result(v).outreachAuthorized,false);
  assert.equal(result({...v,priorReply:true}).status,"match_in_lead_command");
  assert.throws(()=>result({} as Flags));
});

import {sourceDiagnostic} from "../src/lib/eligibility-diagnostic";
test("source diagnostics emit only allowlisted categories, never exception data",()=>{
  assert.equal(sourceDiagnostic({code:"P2010",meta:{code:"42P01",message:"fixture secret"},message:"fixture SQL"}),"P2010/42P01");
  assert.equal(sourceDiagnostic({errorCode:"P1001",message:"fixture secret"}),"P1001");
  assert.equal(sourceDiagnostic({message:"workspace missing"}),"workspace-missing");
  assert.equal(sourceDiagnostic({code:"PRIVATE",message:"fixture secret"}),"unknown-source-error");
  assert.equal(sourceDiagnostic({code:"P2010",meta:{code:"fixture secret"}}),"P2010");
});

import {missingSchemaColumns,requiredSchema} from "../src/lib/eligibility-diagnostic";
test("schema diagnostic lists only static missing dependencies and excludes unknown metadata",()=>{
  const rows=Object.entries(requiredSchema).flatMap(([table_name,columns])=>columns.map(column_name=>({table_name,column_name})));
  assert.deepEqual(missingSchemaColumns(rows),[]);
  assert.deepEqual(missingSchemaColumns([...rows.filter(r=>!(r.table_name==="InboundConversation" && r.column_name==="companyId")),{table_name:"fixture secret",column_name:"fixture secret"}]),["InboundConversation.companyId"]);
});
