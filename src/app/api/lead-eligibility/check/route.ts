import {hasEligibilityCredential} from "@/lib/eligibility-access";
import {identity,result} from "@/lib/eligibility-read";
import {checkLeadCommand} from "@/lib/eligibility-read-db";
import {sourceDiagnostic} from "@/lib/eligibility-diagnostic";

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
  } catch (error) {console.warn("Lead Command eligibility source diagnostic:", sourceDiagnostic(error));return hold(503);}
}
