-- Read-only aggregate for approved private reporting. These are views, not unique people, sessions, leads or conversions.
-- Google Search AI Overviews/AI Mode is NOT measured here. Google referrers never imply Google's AI features.
-- Missing/hidden referrers, consent coverage, spoofed client inputs and unlisted source domains limit the baseline.
-- 0 = no matching recorded views in this window; null = 1..4 pooled matches intentionally withheld.
-- Only adjust windows/id if approved; do not export raw query/path/IDs, further slice small cells, or attempt linkage.
with windows(key,start_at,end_at) as (values ('november','2026-11-03T00:00:00Z'::timestamptz,'2026-12-01T00:00:00Z'::timestamptz),('previous','2026-10-06T00:00:00Z'::timestamptz,'2026-11-03T00:00:00Z'::timestamptz)), counts as (
 select w.key,count(e.at) as views,count(*) filter(where e.referrer is not null) as with_referrer,
 count(*) filter(where e.referrer in ('chatgpt.com','chat.openai.com','claude.ai','perplexity.ai','copilot.microsoft.com','gemini.google.com','poe.com','grok.com','chat.deepseek.com','meta.ai')) as explicit_assistant,
 count(*) filter(where e.referrer in ('google.com','google.co.uk','google.com.ng','google.co.in','google.ca','google.de','google.fr','google.com.au')) as google_sample
 from windows w left join public.analytics_events e on e.at>=w.start_at and e.at<w.end_at and e.kind='view' group by w.key
)
select key,views,with_referrer,
case when explicit_assistant=0 or explicit_assistant>=5 then explicit_assistant end as explicit_referrer_views,
explicit_assistant between 1 and 4 as assistant_small_cell_suppressed,
case when google_sample=0 or google_sample>=5 then google_sample end as known_google_referrer_sample
from counts order by key;
