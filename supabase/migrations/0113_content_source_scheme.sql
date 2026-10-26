-- Security review (public surfaces), finding PUB-08: a content source of type 'official_url' is rendered as a link on the public newsroom / Today pages
-- (src/app/(web)/newsroom, src/lib/today/view.ts), but nothing in the database required it to carry a web address. Content versions can be written by the
-- external growth operator (growth_api_create_content_version, where `ref` is an identifier and `url` the https address) and by the compiler
-- (authority_persist_asset, where `ref` IS the address). A source such as ref = 'javascript:...' with no url was stored and then offered to the page as an
-- anchor target. React 19 blocks javascript: URLs at render time and the view layer now drops anything that is not http(s) (view.ts publicWebUrl), but the
-- database should not hold it either. `url` itself is already limited to https by 0066.
--
-- The rule: an official_url source needs a web address somewhere, either in `ref` (http or https, no whitespace, quotes or angle brackets) or in `url`.
-- NOT VALID: new and updated rows are checked, existing rows are not rescanned (the render filter covers those). Run
--   alter table public.growth_content_sources validate constraint growth_content_sources_official_web;
-- after confirming that no stored row violates it.
--
-- Rollback: alter table public.growth_content_sources drop constraint growth_content_sources_official_web;

alter table public.growth_content_sources
  add constraint growth_content_sources_official_web check (source_type <> 'official_url' or url is not null or ref ~ '^https?://[^[:space:]<>"'']+$') not valid;
