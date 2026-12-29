import {hasEligibilityCredential} from "@/lib/eligibility-access";
import {identity,result} from "@/lib/eligibility-read";
import {checkLeadCommand} from "@/lib/eligibility-read-db";
import {sourceDiagnostic,missingSchemaColumns} from "@/lib/eligibility-diagnostic";
import {getPrisma} from "@/lib/prisma";

export const runtime = "nodejs";
const headers = {"Cache-Control":"no-store"};
function hold(status: number) {return Response.json({status:"hold",outreachAuthorized:false},{status,headers});}
export async function POST(request: Request) {
  if (!await hasEligibilityCredential(request)) return hold(401);
  try {
    if (!request.headers.get("content-type")?.startsWith("application/json")) return hold(400);
    const body = await request.text();
    if (body.length > 2048) return hold(400);
    const i = identity(JSON.parse(body));
    if (!i) return hold(400);
    return Response.json(result(await checkLeadCommand(i)),{headers});
  } catch (error) {
    const diagnostic=sourceDiagnostic(error);
    console.warn("Lead Command eligibility source diagnostic:", diagnostic);
    if (diagnostic === "P2010/42P01" || diagnostic === "P2010/42703" || diagnostic === "P2021" || diagnostic === "P2022") {
      try {
        const schema = await getPrisma().$queryRaw<{table_name:string;column_name:string}[]>`
          SELECT table_name,column_name FROM information_schema.columns
          WHERE table_schema=current_schema() AND table_name IN (
            'Workspace','Company','Contact','Lead','Reply','InboundConversation','OutreachQueueItem',
            'SequenceStep','SuppressionRecord','InboundMessage','Interaction','WaitlistSubmission'
          )`;
        console.warn("Lead Command eligibility missing schema dependencies:", missingSchemaColumns(schema).join(",") || "none");
      } catch {console.warn("Lead Command eligibility schema metadata unavailable");}
    }
    return hold(503);
  }
}
