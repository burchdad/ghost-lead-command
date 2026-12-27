import { getPrisma } from "@/lib/prisma";
import type { Flags, Identity } from "./eligibility-read";

// A single parameterized SELECT; no bootstrap, upsert, DDL, or record bodies.
export async function checkLeadCommand(i: Identity): Promise<Flags> {
  const rows = await getPrisma().$queryRaw<Flags[]>`
  WITH input AS (
    SELECT ${i.email}::text AS email, ${i.phone}::text AS phone, ${i.domain}::text AS domain, ${i.company}::text AS company
  ), w AS (SELECT id FROM "Workspace" WHERE slug = 'ghost-ai-solutions'),
  companies AS (
    SELECT c.id FROM "Company" c, w, input i WHERE c."workspaceId"=w.id AND (
      (i.company<>'' AND lower(regexp_replace(trim(c.name),'[[:space:]]+',' ','g'))=i.company) OR
      (i.domain<>'' AND (regexp_replace(lower(trim(coalesce(c.domain,''))),'^www\\.','')=i.domain OR
       regexp_replace(split_part(regexp_replace(lower(coalesce(c.website,'')),'^https?://(www\\.)?',''), '/',1),'^www\\.','')=i.domain))
    )
  ), contacts AS (
    SELECT c.id FROM "Contact" c, w, input i WHERE c."workspaceId"=w.id AND (
      c."companyId" IN (SELECT id FROM companies) OR
      (i.email<>'' AND lower(trim(c.email))=i.email) OR
      (i.phone<>'' AND right(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'),10)=right(i.phone,10)) OR
      (i.domain<>'' AND split_part(lower(trim(c.email)),'@',2)=i.domain)
    )
  ), leads AS (
    SELECT l.id FROM "Lead" l,w,input i WHERE l."workspaceId"=w.id AND (
      l."companyId" IN (SELECT id FROM companies) OR l."contactId" IN (SELECT id FROM contacts) OR
      (i.company<>'' AND lower(regexp_replace(trim(l."companyName"),'[[:space:]]+',' ','g'))=i.company)
    )
  ), replies AS (
    SELECT r.classification FROM "Reply" r,w,input i WHERE r."workspaceId"=w.id AND (
      r."leadId" IN (SELECT id FROM leads) OR
      (i.email<>'' AND lower(trim(r."from"))=i.email) OR
      (i.phone<>'' AND right(regexp_replace(r."from",'[^0-9]','','g'),10)=right(i.phone,10)) OR
      (i.domain<>'' AND split_part(lower(trim(r."from")),'@',2)=i.domain)
    )
  ), conversations AS (
    SELECT c.id FROM "InboundConversation" c,w WHERE c."workspaceId"=w.id AND (
      c."leadId" IN (SELECT id FROM leads) OR c."contactId" IN (SELECT id FROM contacts) OR c."companyId" IN (SELECT id FROM companies)
    )
  ), queue AS (
    SELECT q."sentAt", q.status FROM "OutreachQueueItem" q,w WHERE q."workspaceId"=w.id AND q."leadId" IN (SELECT id FROM leads)
    UNION ALL SELECT s."sentAt",s.status FROM "SequenceStep" s,w WHERE s."workspaceId"=w.id AND s."leadId" IN (SELECT id FROM leads)
  )
  SELECT (
    EXISTS(SELECT 1 FROM "SuppressionRecord" s,w,input i WHERE s."workspaceId"=w.id AND (
      (lower(s.type)='email' AND i.email<>'' AND lower(trim(s.value))=i.email) OR
      (lower(s.type)='phone' AND i.phone<>'' AND right(regexp_replace(s.value,'[^0-9]','','g'),10)=right(i.phone,10)) OR
      (lower(s.type)='domain' AND i.domain<>'' AND regexp_replace(lower(trim(s.value)),'^www\\.','')=i.domain) OR
      (lower(s.type)='company' AND i.company<>'' AND lower(regexp_replace(trim(s.value),'[[:space:]]+',' ','g'))=i.company)
    )) OR EXISTS(SELECT 1 FROM replies WHERE lower(classification) IN ('stop','dead','unsubscribe','spam','not_interested','not-interested')) OR
    EXISTS(SELECT 1 FROM "InboundMessage" m WHERE m."conversationId" IN (SELECT id FROM conversations) AND m.classification IN ('STOP','UNSUBSCRIBE','SPAM','NOT_INTERESTED'))
  ) AS "suppressed",
  (EXISTS(SELECT 1 FROM companies) OR EXISTS(SELECT 1 FROM "Contact" c,w WHERE c."workspaceId"=w.id AND c.id IN (SELECT id FROM contacts) AND c."companyId" IS NOT NULL)) AS "knownCompany",
  EXISTS(SELECT 1 FROM contacts) AS "knownContact",
  EXISTS(SELECT 1 FROM leads) AS "knownLead",
  (EXISTS(SELECT 1 FROM queue WHERE "sentAt" IS NOT NULL OR lower(status)='sent') OR
   EXISTS(SELECT 1 FROM "Interaction" x WHERE (x."leadId" IN (SELECT id FROM leads) OR x."contactId" IN (SELECT id FROM contacts)) AND lower(x.direction)='outbound')) AS "priorOutreach",
  EXISTS(SELECT 1 FROM replies) AS "priorReply",
  EXISTS(SELECT 1 FROM queue) AS "queuedOrSequenced",
  EXISTS(SELECT 1 FROM "WaitlistSubmission" a,w,input i WHERE a."workspaceId"=w.id AND
    ((i.email<>'' AND lower(trim(a.email))=i.email) OR (i.domain<>'' AND split_part(lower(trim(a.email)),'@',2)=i.domain))) AS "waitlisted",
  EXISTS(SELECT 1 FROM conversations) AS "priorInboundConversation"
  FROM w`;
  if (rows.length !== 1) throw Error("workspace missing");
  return rows[0];
}
