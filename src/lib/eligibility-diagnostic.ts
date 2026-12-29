// Fixed classes only. Never log error messages, SQL text, inputs, or connection strings.
const prismaCodes = new Set(["P1000","P1001","P1002","P1003","P1010","P1011","P1012","P1013","P1017","P2024","P2021","P2022","P2010","P2034"]);
const sqlStates = new Set(["42P01","42703","42883","42804","22P02","42501","08001","08006","3D000","57014","53300","57P01"]);
export function sourceDiagnostic(error: unknown) {
  if (!error || typeof error !== "object") return "unknown-source-error";
  const e=error as {message?:unknown;code?:unknown;errorCode?:unknown;meta?:{code?:unknown}};
  if (e.message === "workspace missing") return "workspace-missing";
  const code=e.code??e.errorCode;
  const sql=e.meta?.code;
  if (typeof code==="string" && prismaCodes.has(code)) {
    if (typeof sql==="string" && sqlStates.has(sql)) return `${code}/${sql}`;
    return code;
  }
  return "unknown-source-error";
}

// Exact static schema dependencies only; never inspect or emit customer rows.
export const requiredSchema = {
  Workspace:["id","slug"], Company:["id","workspaceId","name","domain","website"],
  Contact:["id","workspaceId","companyId","email","phone"],
  Lead:["id","workspaceId","companyId","contactId","companyName"],
  Reply:["classification","workspaceId","leadId","from"],
  InboundConversation:["id","workspaceId","leadId","contactId","companyId"],
  OutreachQueueItem:["workspaceId","leadId","status","sentAt"],
  SequenceStep:["workspaceId","leadId","status","sentAt"],
  SuppressionRecord:["workspaceId","type","value"],
  InboundMessage:["conversationId","classification"],
  Interaction:["leadId","contactId","direction"],
  WaitlistSubmission:["workspaceId","email"]
} as const;
export function missingSchemaColumns(rows: {table_name:string;column_name:string}[]) {
  const available = new Set(rows.map(row => row.table_name + "." + row.column_name));
  return Object.entries(requiredSchema).flatMap(([table,columns])=>columns.map(column=>table+"."+column)).filter(key=>!available.has(key));
}
