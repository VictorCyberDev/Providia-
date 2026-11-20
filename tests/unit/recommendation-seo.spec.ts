import { expect, test } from "@playwright/test";
import { COUNTRY_REFERENCE_GUIDES, SCHOLARSHIP_REFERENCE_GUIDES, SEO_SCHOOLS, countryPath, featuredSchools, schoolPath, schoolFor } from "../../src/content/recommendation-seo";
import { GLOBAL_INSTITUTIONS } from "../../src/data/institutions-global";
import { buildSitemapSegments } from "../../src/lib/search/sitemaps";
test("10 country hubs, 5 award reference guides and 50 targeted university preparation pages",()=>{
 expect(COUNTRY_REFERENCE_GUIDES).toHaveLength(10);
 expect(SCHOLARSHIP_REFERENCE_GUIDES).toHaveLength(5);
 expect(SEO_SCHOOLS).toHaveLength(50);
 expect(new Set(SEO_SCHOOLS.map(s=>schoolPath(s))).size).toBe(50);
 expect(new Set(COUNTRY_REFERENCE_GUIDES.map(x=>x.slug)).size).toBe(10);
 for(const c of COUNTRY_REFERENCE_GUIDES){
   const records=SEO_SCHOOLS.filter(s=>s.code===c.code);
   expect(records).toHaveLength(5);
   expect(records.filter(s=>s.featured)).toHaveLength(1);
   expect(c.refereeAdvice.length).toBeGreaterThan(90);
   expect(c.nuance.length).toBeGreaterThan(40);
   for(const s of records){
     expect(schoolFor(s.code.toLowerCase(),s.slug)?.name).toBe(s.name);
     expect(GLOBAL_INSTITUTIONS.some(i=>i.institution===s.name&&i.country===s.code)).toBe(true);
     expect(s.website).toMatch(/^https?:\/\//);
     expect(s.rorId).toMatch(/^https:\/\/ror.org\//);
   }
 }
});
test("only 10 featured ROR-exact university pages are requested for indexing",()=>{
 const featured=featuredSchools();
 expect(featured).toHaveLength(10);
 expect(featured.every(x=>x.verification==="registry-exact")).toBe(true);
 expect(SEO_SCHOOLS.filter(x=>!featured.includes(x))).toHaveLength(40);
});
test("scholarship reference guidance distinguishes official forms from letters",()=>{
 const chevening=SCHOLARSHIP_REFERENCE_GUIDES.find(x=>x.slug==="chevening")!;
 const fulbright=SCHOLARSHIP_REFERENCE_GUIDES.find(x=>x.slug==="fulbright-us-student-study-research")!;
 const eta=SCHOLARSHIP_REFERENCE_GUIDES.find(x=>x.slug==="fulbright-us-student-eta")!;
 expect(chevening.format).toMatch(/not necessary/i);
 expect(fulbright.format).toMatch(/institutional letterhead/i);
 expect(eta.format).toMatch(/online form/i);
 for(const g of SCHOLARSHIP_REFERENCE_GUIDES){expect(g.officialUrl).toMatch(/^https:\/\//);expect(g.applicantSteps.length).toBeGreaterThanOrEqual(4);}
});
test("sitemap includes guides and tool but not 40 noindex institutional pages",()=>{
 const urls=buildSitemapSegments("2026-11-19",[]).flatMap(s=>s.entries.map(e=>new URL(e.url).pathname));
 expect(urls).toContain("/recommendation-letters");
 expect(urls).toContain("/tools/scholarship-recommendation-letter");
 for(const c of COUNTRY_REFERENCE_GUIDES)expect(urls).toContain(countryPath(c));
 for(const g of SCHOLARSHIP_REFERENCE_GUIDES)expect(urls).toContain("/scholarship-references/"+g.slug);
 for(const s of SEO_SCHOOLS){if(s.featured)expect(urls).toContain(schoolPath(s));else expect(urls).not.toContain(schoolPath(s));}
 expect(urls.length).toBe(new Set(urls).size);
});
