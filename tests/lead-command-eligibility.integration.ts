import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {getPrisma} from "../src/lib/prisma";
import {POST} from "../src/app/api/lead-eligibility/check/route";

async function main() {
  const url = new URL(process.env.DATABASE_URL || "");
  if (url.hostname !== "127.0.0.1" || url.port !== "5432" || url.pathname !== "/ghost_lead_command_eligibility_test" || process.env.GITHUB_ACTIONS !== "true") throw Error("fixture CI database only");
  const p = getPrisma();
  const key="c".repeat(64);
  process.env.LEAD_COMMAND_ELIGIBILITY_KEY_HASH=createHash("sha256").update(key).digest("hex");
  const w=await p.workspace.create({data:{name:"Fixture Ghost",slug:"ghost-ai-solutions"}});
  const other=await p.workspace.create({data:{name:"Other Fixture",slug:"fixture-other"}});
  const company=await p.company.create({data:{workspaceId:w.id,name:"Fixture Company",niche:"fixture",domain:"fixture.example.invalid"}});
  const contact=await p.contact.create({data:{workspaceId:w.id,companyId:company.id,name:"Fixture Contact",email:"contact@fixture.example.invalid",phone:"+1 (903) 555-0100"}});
  const lead=await p.lead.create({data:{workspaceId:w.id,companyId:company.id,contactId:contact.id,name:"Fixture lead",companyName:company.name,niche:"fixture",stage:"Contacted",source:"fixture",lastTouch:"fixture",nextAction:"fixture"}});
  await p.suppressionRecord.create({data:{workspaceId:w.id,type:"email",value:"blocked@example.invalid",reason:"fixture",source:"fixture"}});
  await p.suppressionRecord.create({data:{workspaceId:other.id,type:"email",value:"other@example.invalid",reason:"fixture",source:"fixture"}});
  await p.reply.create({data:{workspaceId:w.id,channel:"email",from:"stop@example.invalid",body:"fixture",classification:"stop",source:"fixture"}});
  await p.outreachQueueItem.create({data:{workspaceId:w.id,leadId:lead.id,channel:"email",provider:"fixture",body:"fixture",status:"sent",sentAt:new Date(0)}});
  await p.sequenceStep.create({data:{workspaceId:w.id,leadId:lead.id,stepNumber:1,dayOffset:1,channel:"email",body:"fixture"}});
  await p.waitlistSubmission.create({data:{workspaceId:w.id,email:"wait@example.invalid",payload:{fixture:true}}});
  const conversation=await p.inboundConversation.create({data:{workspaceId:w.id,leadId:lead.id,contactId:contact.id,companyId:company.id,channel:"email",provider:"fixture"}});
  await p.inboundMessage.create({data:{conversationId:conversation.id,leadId:lead.id,direction:"inbound",body:"fixture",senderType:"contact",classification:"STOP"}});
  const counts=async()=>Promise.all([p.workspace.count(),p.suppressionRecord.count(),p.reply.count(),p.company.count(),p.contact.count(),p.lead.count(),p.outreachQueueItem.count(),p.sequenceStep.count(),p.waitlistSubmission.count(),p.inboundConversation.count(),p.inboundMessage.count()]);
  const before=await counts();
  async function check(input:Record<string,string>) {
    const r=await POST(new Request("https://example.invalid/api/lead-eligibility/check",{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json"},body:JSON.stringify(input)}));
    assert.equal(r.status,200);
    const j=await r.json(); assert.equal(j.outreachAuthorized,false); assert.equal(Object.keys(j.flags).length,9); return j;
  }
  assert.equal((await check({email:"blocked@example.invalid"})).flags.suppressed,true);
  const stop=await check({email:"stop@example.invalid"}); assert.equal(stop.flags.suppressed,true); assert.equal(stop.flags.priorReply,true);
  const match=await check({phone:"9035550100"}); for(const k of ["suppressed","knownCompany","knownContact","knownLead","priorOutreach","queuedOrSequenced","priorInboundConversation"]) assert.equal(match.flags[k],true,k);
  assert.equal((await check({email:"wait@example.invalid"})).flags.waitlisted,true);
  for (const email of ["other@example.invalid","absent@example.invalid"]) {const j=await check({email}); assert.equal(j.status,"no_match_in_lead_command"); assert.ok(Object.values(j.flags).every(v=>v===false));}
  assert.deepEqual(await counts(),before);
  await p.$disconnect();
  console.log("Fixture endpoint: suppression, replies, queue/sequence, inbound, isolation and no row changes PASS");
}
main().catch(e=>{console.error(e);process.exitCode=1;});
