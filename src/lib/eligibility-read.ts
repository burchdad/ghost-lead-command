export type Identity = {email:string; phone:string; domain:string; company:string};
export const flags = ["suppressed","knownCompany","knownContact","knownLead","priorOutreach","priorReply","queuedOrSequenced","waitlisted","priorInboundConversation"] as const;
export type Flags = Record<typeof flags[number], boolean>;

export function identity(raw: unknown): Identity | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  if (Object.keys(o).some(k => !["email","phone","domain","company"].includes(k))) return null;
  for (const v of Object.values(o)) if (typeof v !== "string" || v.length > 254 || /[\x00-\x1f\x7f]/.test(v)) return null;
  const email = String(o.email || "").trim().toLowerCase();
  const phone = String(o.phone || "").replace(/[^0-9]/g,"");
  const domain = String(o.domain || "").trim().toLowerCase().replace(/^www\./,"");
  const company = String(o.company || "").trim().toLowerCase().replace(/\s+/g," ");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  if (o.phone && (!/^[+()0-9 .-]+$/.test(String(o.phone)) || phone.length < 7 || phone.length > 15)) return null;
  if (domain && !/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(domain)) return null;
  if (!email && !phone && !domain && !company) return null;
  return {email, phone, domain, company};
}
export function result(values: Flags) {
  if (!flags.every(k => typeof values[k] === "boolean")) throw Error("invalid source result");
  return {status: flags.some(k => values[k]) ? "match_in_lead_command" : "no_match_in_lead_command",
    flags: Object.fromEntries(flags.map(k => [k,values[k]])),outreachAuthorized:false};
}
