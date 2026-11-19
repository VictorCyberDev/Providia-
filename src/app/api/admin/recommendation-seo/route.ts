import { adminOnly, daysAgo, noStore } from "@/lib/admin-server";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
type EventRow={at:string;kind:string;path:string;name:string|null;session_id:string|null;referrer:string|null;signed_in:boolean|null};
const acquisition=(p:string)=>p==="/recommendation-letters"||p.startsWith("/recommendation-letters/")||p.startsWith("/scholarship-references/")||p.startsWith("/universities/")||p==="/tools/scholarship-recommendation-letter";
const organic=(s:string|null)=>Boolean(s&&/^(?:www\.)?(?:google\.[a-z.]+|bing\.com|duckduckgo\.com|search\.yahoo\.com|brave\.com)$/.test(s));
/** Authenticated, bounded first-party path + session funnel. No user IDs, email, cookies or visitor tokens leave the server. */
export async function GET(request:Request){
  const gate=await adminOnly(request);if("error" in gate)return gate.error;
  const requested=Number(new URL(request.url).searchParams.get("days"));
  const days=[7,30,90].includes(requested)?requested:30;
  const records:EventRow[]=[];let truncated=false;
  for(let offset=0;offset<10000;offset+=1000){
    const {data,error}=await gate.db.from("analytics_events").select("at,kind,path,name,session_id,referrer,signed_in").gte("at",daysAgo(days)).order("at",{ascending:false}).range(offset,offset+999);
    if(error)return Response.json({error:"analytics_unavailable"},{status:503,headers:noStore});
    const batch=(data??[]) as EventRow[];records.push(...batch);
    if(batch.length<1000)break;
    if(offset===9000)truncated=true;
  }
  // Scan recent events first, then restore chronological order for first-touch attribution.
  records.reverse();
  const sessions=new Map<string,EventRow[]>();
  for(const e of records){if(!e.session_id)continue;const arr=sessions.get(e.session_id)??[];arr.push(e);sessions.set(e.session_id,arr);}
  const perPath=new Map<string,{sessions:number;signupClicks:number;tools:number}>();
  const totals={sessions:0,organicReferrerSessions:0,toolSessions:0,signupClickSessions:0,signupPageSessions:0,signedInObservedSessions:0};
  for(const logs of sessions.values()){
    const land=logs.find(x=>x.kind==="view");
    if(!land || !acquisition(land.path))continue;totals.sessions++;
    const path=land.path;const val=perPath.get(path)??{sessions:0,signupClicks:0,tools:0};val.sessions++;
    const hasTool=logs.some(x=>x.kind==="event"&&x.name==="seo_reference_copy");
    const hasClick=logs.some(x=>x.kind==="event"&&/seo_(reference|guide)_signup_click/.test(x.name??""));
    if(hasTool){val.tools++;totals.toolSessions++;}
    if(hasClick){val.signupClicks++;totals.signupClickSessions++;}
    if(logs.some(x=>x.kind==="view"&&x.path.startsWith("/signup"))){totals.signupPageSessions++;}
    if(logs.some(x=>x.signed_in===true)){totals.signedInObservedSessions++;}
    if(organic(logs.find(x=>x.referrer)?.referrer??null)){totals.organicReferrerSessions++;}
    perPath.set(path,val);
  }
  const pages=[...perPath].map(([path,v])=>({path,...v})).filter(v=>v.sessions>=5).sort((a,b)=>b.sessions-a.sessions).slice(0,50);
  return Response.json({days,totals,pages,cap:10000,truncated,measuredAt:new Date().toISOString(),note:"Session-level directional metrics only; signed-in activity is not a confirmed new registration. Pages with fewer than five measured sessions are suppressed. Search impressions and rankings require Search Console."},{headers:noStore});
}
