/**
 * Public search acquisition research. Data scope is institution identity, not university
 * endorsement or ownership of official stationery. Only editorially featured school pages
 * are indexable; others are functional landing pages held out of search until unique review.
 * The 350-school source of truth remains src/data/institutions-global.ts.
 */
export interface CountryReferenceGuide {
  code: string; slug: string; name: string; applicantContext: string;
  refereeAdvice: string; documentAdvice: string; nuance: string;
}
export const COUNTRY_REFERENCE_GUIDES: CountryReferenceGuide[] = [
  {code:"IN",slug:"india",name:"India",applicantContext:"For applicants leaving an IIT, central university or another Indian institution, the scholarship's own referee rules—not the issuing university's name—decide what is required.",refereeAdvice:"Ask a professor, thesis adviser or supervisor who can describe your actual contributions. Send your relevant project, grades and target programme so they can choose concrete examples.",documentAdvice:"Distinguish academic transcripts, degree certificates, an academic reference and a recommendation form. They serve different functions and may be uploaded through separate portals.",nuance:"Indian institutions and foreign scholarship schemes often use different terminology. Confirm whether your application requires a referee-uploaded letter or an online questionnaire."},
  {code:"US",slug:"united-states",name:"United States",applicantContext:"Many US fellowships distinguish faculty recommendations, campus evaluations and institutional affiliation letters. They should not be treated as interchangeable.",refereeAdvice:"Provide a recommender with your research statement, writing sample and real evidence of independent work. Ask early enough to accommodate electronic portal invites.",documentAdvice:"For Fulbright U.S. Student Study/Research applications, institutional letterhead and a signed recommender-uploaded letter may be requested. ETA applicants instead use online recommendation forms.",nuance:"Check the exact track and award cycle: study/research and English Teaching Assistantship have different reference formats."},
  {code:"GB",slug:"united-kingdom",name:"United Kingdom",applicantContext:"UK scholarships may ask for academic references, professional references or both, depending on the award and programme.",refereeAdvice:"Give your referee the named course, motivation and recent academic/professional examples. Make it easy for them to describe the capacity in which they know you.",documentAdvice:"Chevening states its references do not need official letterhead. Do not assume the same rule applies to every UK award or university.",nuance:"Confirm whether the referee uploads directly or you upload a document after being invited to an interview."},
  {code:"PK",slug:"pakistan",name:"Pakistan",applicantContext:"Applicants at Pakistani universities may face separate institutional verification and external scholarship recommendation requirements.",refereeAdvice:"Choose a lecturer or research supervisor familiar with your coursework, thesis, laboratory work or leadership—not merely someone with a prestigious title.",documentAdvice:"Collect your academic record and statement of purpose separately, and ask the scholarship operator whether an attested document or faculty-authored letter is needed.",nuance:"If your school issues sealed letters, check whether the target platform accepts them or requires direct electronic referee submission."},
  {code:"CA",slug:"canada",name:"Canada",applicantContext:"Canadian graduate admissions and funding schemes commonly ask referees to respond through their own university application systems.",refereeAdvice:"Supply a short description of your research, writing or leadership contribution and the selection criteria your referee should address.",documentAdvice:"An emailed recommendation link, a confidential assessment form and an independently uploaded PDF are different workflows; use the one stated by the destination programme.",nuance:"Do not assume a generic signed PDF will replace a portal invitation or referee-only evaluation."},
  {code:"CN",slug:"china",name:"China",applicantContext:"For Chinese university applicants, distinguish recommendation letters for admissions from scholarship-specific materials.",refereeAdvice:"Choose an academic who can speak to your proposed field and provide the required language or translated material if specified.",documentAdvice:"Document language, academic title and whether two letters are required can vary by university, degree and scholarship call.",nuance:"Use the target programme's current instructions for document language and upload mechanics rather than relying on a generic form."},
  {code:"DE",slug:"germany",name:"Germany",applicantContext:"German funding calls can use formal referee forms instead of free-form recommendation letters.",refereeAdvice:"Ask an academic supervisor to discuss methodology, research preparation and the work the scholarship would enable.",documentAdvice:"Some DAAD programmes require a specific recommendation form and PDF upload. Check the individual call before asking your referee to prepare a generic letter.",nuance:"The requirement for language, signature and transmission method is programme-specific, not universal to Germany."},
  {code:"AU",slug:"australia",name:"Australia",applicantContext:"Australian university scholarship and research-degree applications may evaluate academic referees and professional supervisors differently.",refereeAdvice:"Send the intended research proposal and provide evidence of research methods, collaboration and independently delivered outcomes.",documentAdvice:"Check whether the scholarship sends an electronic report form or accepts a signed letter. The institution you attended and the institution awarding the scholarship can have different rules.",nuance:"Confirm the Australian institution's current name after recent university mergers and reorganisations before asking for a reference."},
  {code:"GH",slug:"ghana",name:"Ghana",applicantContext:"Ghanaian students seeking overseas scholarships may need an academic referee who can explain performance beyond a transcript.",refereeAdvice:"Offer your lecturer concrete coursework, final-year project, service or leadership evidence, with enough time for an independent assessment.",documentAdvice:"Ask whether the overseas award expects an institutional signature, official stationery, secure upload or simply named referee contact details.",nuance:"A reference to your Ghanaian university in Providia is an identity match only, not a source of official branded stationery."},
  {code:"ZA",slug:"south-africa",name:"South Africa",applicantContext:"South African applicants should distinguish research supervisor endorsements, professional references and scholarship evaluator forms.",refereeAdvice:"Share a concise academic portfolio, the proposed research and a deadline; your referee should be free to write their own judgment.",documentAdvice:"Institution brands may change over time. Check the current legal issuing organisation and scholarship submission requirement before referring to a historic college name.",nuance:"A professional referee's endorsement does not require Providia to supply university logos or imitate formal stationery."},
];
export interface SchoolSeoRecord {code:string;slug:string;name:string;website:string;rorId:string;verification:string;featured:boolean;priority:number}
export const SEO_SCHOOLS: SchoolSeoRecord[] = [
  {
    "code": "IN",
    "slug": "indian-institute-of-technology-bombay",
    "name": "Indian Institute of Technology Bombay",
    "website": "http://www.iitb.ac.in/",
    "rorId": "https://ror.org/02qyf5152",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "IN",
    "slug": "indian-institute-of-technology-delhi",
    "name": "Indian Institute of Technology Delhi",
    "website": "https://home.iitd.ac.in",
    "rorId": "https://ror.org/049tgcd06",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "IN",
    "slug": "indian-institute-of-technology-madras",
    "name": "Indian Institute of Technology Madras",
    "website": "https://www.iitm.ac.in/",
    "rorId": "https://ror.org/03v0r5n49",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "IN",
    "slug": "indian-institute-of-technology-kanpur",
    "name": "Indian Institute of Technology Kanpur",
    "website": "https://www.iitk.ac.in",
    "rorId": "https://ror.org/05pjsgx75",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "IN",
    "slug": "indian-institute-of-technology-kharagpur",
    "name": "Indian Institute of Technology Kharagpur",
    "website": "http://www.iitkgp.ac.in/",
    "rorId": "https://ror.org/03w5sq511",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "US",
    "slug": "harvard-university",
    "name": "Harvard University",
    "website": "https://www.harvard.edu",
    "rorId": "https://ror.org/03vek6s52",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "US",
    "slug": "stanford-university",
    "name": "Stanford University",
    "website": "https://www.stanford.edu",
    "rorId": "https://ror.org/00f54p054",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "US",
    "slug": "massachusetts-institute-of-technology",
    "name": "Massachusetts Institute of Technology",
    "website": "https://web.mit.edu",
    "rorId": "https://ror.org/042nb2s44",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "US",
    "slug": "university-of-california-berkeley",
    "name": "University of California Berkeley",
    "website": "https://www.berkeley.edu",
    "rorId": "https://ror.org/01an7q238",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "US",
    "slug": "university-of-california-los-angeles",
    "name": "University of California Los Angeles",
    "website": "https://www.ucla.edu",
    "rorId": "https://ror.org/046rm7j60",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "GB",
    "slug": "university-of-oxford",
    "name": "University of Oxford",
    "website": "https://www.ox.ac.uk",
    "rorId": "https://ror.org/052gg0110",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "GB",
    "slug": "university-of-cambridge",
    "name": "University of Cambridge",
    "website": "https://www.cam.ac.uk",
    "rorId": "https://ror.org/013meh722",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "GB",
    "slug": "imperial-college-london",
    "name": "Imperial College London",
    "website": "https://www.imperial.ac.uk",
    "rorId": "https://ror.org/041kmwe10",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "GB",
    "slug": "university-college-london",
    "name": "University College London",
    "website": "http://www.ucl.ac.uk/",
    "rorId": "https://ror.org/02jx3x895",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "GB",
    "slug": "king-s-college-london",
    "name": "King's College London",
    "website": "https://www.kcl.ac.uk/",
    "rorId": "https://ror.org/0220mzb33",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "PK",
    "slug": "quaid-i-azam-university",
    "name": "Quaid-i-Azam University",
    "website": "http://www.qau.edu.pk/",
    "rorId": "https://ror.org/04s9hft57",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "PK",
    "slug": "national-university-of-sciences-and-technology",
    "name": "National University of Sciences and Technology",
    "website": "https://nust.edu.pk",
    "rorId": "https://ror.org/03w2j5y17",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "PK",
    "slug": "lahore-university-of-management-sciences",
    "name": "Lahore University of Management Sciences",
    "website": "https://www.lums.edu.pk",
    "rorId": "https://ror.org/05b5x4a35",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "PK",
    "slug": "university-of-the-punjab",
    "name": "University of the Punjab",
    "website": "https://www.pu.edu.pk",
    "rorId": "https://ror.org/011maz450",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "PK",
    "slug": "university-of-karachi",
    "name": "University of Karachi",
    "website": "https://www.uok.edu.pk",
    "rorId": "https://ror.org/05bbbc791",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "CA",
    "slug": "university-of-toronto",
    "name": "University of Toronto",
    "website": "https://www.utoronto.ca",
    "rorId": "https://ror.org/03dbr7087",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "CA",
    "slug": "university-of-british-columbia",
    "name": "University of British Columbia",
    "website": "https://www.ubc.ca/",
    "rorId": "https://ror.org/03rmrcq20",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "CA",
    "slug": "mcgill-university",
    "name": "McGill University",
    "website": "https://www.mcgill.ca",
    "rorId": "https://ror.org/01pxwe438",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "CA",
    "slug": "university-of-alberta",
    "name": "University of Alberta",
    "website": "https://www.ualberta.ca",
    "rorId": "https://ror.org/0160cpw27",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "CA",
    "slug": "university-of-waterloo",
    "name": "University of Waterloo",
    "website": "https://uwaterloo.ca/",
    "rorId": "https://ror.org/01aff2v68",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "CN",
    "slug": "tsinghua-university",
    "name": "Tsinghua University",
    "website": "https://www.tsinghua.edu.cn",
    "rorId": "https://ror.org/03cve4549",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "CN",
    "slug": "peking-university",
    "name": "Peking University",
    "website": "https://www.pku.edu.cn",
    "rorId": "https://ror.org/02v51f717",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "CN",
    "slug": "fudan-university",
    "name": "Fudan University",
    "website": "https://fudan.edu.cn",
    "rorId": "https://ror.org/013q1eq08",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "CN",
    "slug": "shanghai-jiao-tong-university",
    "name": "Shanghai Jiao Tong University",
    "website": "https://www.sjtu.edu.cn",
    "rorId": "https://ror.org/0220qvk04",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "CN",
    "slug": "zhejiang-university",
    "name": "Zhejiang University",
    "website": "https://www.zju.edu.cn",
    "rorId": "https://ror.org/00a2xv884",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "DE",
    "slug": "technical-university-of-munich",
    "name": "Technical University of Munich",
    "website": "https://www.tum.de",
    "rorId": "https://ror.org/02kkvpp62",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "DE",
    "slug": "ludwig-maximilian-university-of-munich",
    "name": "Ludwig Maximilian University of Munich",
    "website": "https://www.lmu.de",
    "rorId": "https://ror.org/05591te55",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "DE",
    "slug": "heidelberg-university",
    "name": "Heidelberg University",
    "website": "https://www.uni-heidelberg.de",
    "rorId": "https://ror.org/038t36y30",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "DE",
    "slug": "humboldt-university-of-berlin",
    "name": "Humboldt University of Berlin",
    "website": "https://www.hu-berlin.de/?set_language=en&cl=en",
    "rorId": "https://ror.org/01hcx6992",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "DE",
    "slug": "free-university-of-berlin",
    "name": "Free University of Berlin",
    "website": "https://www.fu-berlin.de",
    "rorId": "https://ror.org/046ak2485",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "AU",
    "slug": "university-of-melbourne",
    "name": "University of Melbourne",
    "website": "https://www.unimelb.edu.au",
    "rorId": "https://ror.org/01ej9dk98",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "AU",
    "slug": "university-of-sydney",
    "name": "University of Sydney",
    "website": "https://www.sydney.edu.au",
    "rorId": "https://ror.org/0384j8v12",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "AU",
    "slug": "university-of-new-south-wales",
    "name": "University of New South Wales",
    "website": "https://www.unsw.edu.au/",
    "rorId": "https://ror.org/03r8z3t63",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "AU",
    "slug": "australian-national-university",
    "name": "Australian National University",
    "website": "https://www.anu.edu.au",
    "rorId": "https://ror.org/019wvm592",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "AU",
    "slug": "monash-university",
    "name": "Monash University",
    "website": "https://www.monash.edu",
    "rorId": "https://ror.org/02bfwt286",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "GH",
    "slug": "university-of-ghana",
    "name": "University of Ghana",
    "website": "https://www.ug.edu.gh/",
    "rorId": "https://ror.org/01r22mr83",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "GH",
    "slug": "kwame-nkrumah-university-of-science-and-technology",
    "name": "Kwame Nkrumah University of Science and Technology",
    "website": "https://www.knust.edu.gh/",
    "rorId": "https://ror.org/00cb23x68",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "GH",
    "slug": "university-of-cape-coast",
    "name": "University of Cape Coast",
    "website": "https://ucc.edu.gh/",
    "rorId": "https://ror.org/0492nfe34",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "GH",
    "slug": "university-for-development-studies",
    "name": "University for Development Studies",
    "website": "https://www.uds.edu.gh",
    "rorId": "https://ror.org/052nhnq73",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "GH",
    "slug": "university-of-education-winneba",
    "name": "University of Education Winneba",
    "website": "https://www.uew.edu.gh/",
    "rorId": "https://ror.org/00y1ekh28",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  },
  {
    "code": "ZA",
    "slug": "university-of-cape-town",
    "name": "University of Cape Town",
    "website": "https://uct.ac.za",
    "rorId": "https://ror.org/03p74gp79",
    "verification": "registry-exact",
    "featured": true,
    "priority": 1
  },
  {
    "code": "ZA",
    "slug": "university-of-the-witwatersrand",
    "name": "University of the Witwatersrand",
    "website": "https://www.wits.ac.za",
    "rorId": "https://ror.org/03rp50x72",
    "verification": "registry-exact",
    "featured": false,
    "priority": 2
  },
  {
    "code": "ZA",
    "slug": "stellenbosch-university",
    "name": "Stellenbosch University",
    "website": "https://www.sun.ac.za",
    "rorId": "https://ror.org/05bk57929",
    "verification": "registry-exact",
    "featured": false,
    "priority": 3
  },
  {
    "code": "ZA",
    "slug": "university-of-pretoria",
    "name": "University of Pretoria",
    "website": "https://www.up.ac.za",
    "rorId": "https://ror.org/00g0p6g84",
    "verification": "registry-exact",
    "featured": false,
    "priority": 4
  },
  {
    "code": "ZA",
    "slug": "university-of-johannesburg",
    "name": "University of Johannesburg",
    "website": "https://www.uj.ac.za/",
    "rorId": "https://ror.org/04z6c2n17",
    "verification": "registry-exact",
    "featured": false,
    "priority": 5
  }
];
export const schoolPath=(school:SchoolSeoRecord)=>`/universities/${school.code.toLowerCase()}/${school.slug}/recommendation-letter`;
export const countryPath=(country:CountryReferenceGuide)=>`/recommendation-letters/${country.slug}`;
export const countryFor=(slug:string)=>COUNTRY_REFERENCE_GUIDES.find(c=>c.slug===slug);
export const schoolFor=(code:string,slug:string)=>SEO_SCHOOLS.find(s=>s.code.toLowerCase()===code&&s.slug===slug);
export const featuredSchools=()=>SEO_SCHOOLS.filter(s=>s.featured&&s.verification==="registry-exact");
export interface ScholarshipReferenceGuide {slug:string;name:string;subtitle:string;officialUrl:string;requirement:string;format:string;authorAdvice:string;applicantSteps:string[];disclaimer:string}
export const SCHOLARSHIP_REFERENCE_GUIDES:ScholarshipReferenceGuide[]=[
{slug:"chevening",name:"Chevening",subtitle:"Two nominated referees; no official stationery requirement in the published FAQ.",officialUrl:"https://www.chevening.org/resource-hub/guidance/references/",requirement:"Chevening requires two references at the applicable application stage. It publishes a list of content and referee details required for references.",format:"Chevening says official letterhead is not necessary. Referees may still be contacted for verification.",authorAdvice:"Ask referees who know you well in professional or academic settings to describe how long and in what capacity they know you, with specific evidence.",applicantSteps:["Check the current applicant timeline and nomination process.","Give each referee your study plans and accurate achievements.","Review Chevening's current reference guidance for required information.","Use the official application system and deadline rather than an unsolicited upload link."],disclaimer:"Chevening's own instructions take priority; the reference stage and deadline can change."},
{slug:"fulbright-us-student-study-research",name:"Fulbright U.S. Student Study/Research",subtitle:"Referee-authored letters, signed on institutional letterhead.",officialUrl:"https://us.fulbrightonline.org/applicants/application-components/academic",requirement:"The U.S. Student Study/Research track asks registered recommenders to provide recommendations via its application system.",format:"Fulbright's published academic instructions say recommendation letters should be on institutional letterhead and signed by their authors.",authorAdvice:"Give your recommenders a project/research proposal, your background, and specific examples of preparation for the intended work.",applicantSteps:["Confirm this is the Study/Research track, not ETA.","Register recommenders in the official system.","Ask the recommender to use their own authorized stationery and signature.","Let the recommender submit directly via the official portal."],disclaimer:"This guide concerns the U.S. Student Program academic track, not all Foreign Student Program commissions."},
{slug:"fulbright-us-student-eta",name:"Fulbright U.S. Student ETA",subtitle:"An online recommendation form—not a traditional uploaded recommendation letter.",officialUrl:"https://us.fulbrightonline.org/applicants/application-components/eta",requirement:"Fulbright English Teaching Assistantship applicants register recommenders to complete the ETA Recommendation Form.",format:"The ETA track instructs recommenders not to upload a conventional letter in place of the online form.",authorAdvice:"Share examples of teaching, communication, adaptability and community experience that your recommenders personally observed.",applicantSteps:["Confirm your award is an English Teaching Assistantship.","Register each recommender in the Fulbright portal.","Share the statement of purpose and examples of teaching potential.","Let the recommender complete the confidential ETA form; do not complete it for them."],disclaimer:"Country-specific ETA awards can have extra conditions; review the current award page."},
{slug:"daad",name:"DAAD scholarships",subtitle:"Many calls have a dedicated academic recommendation form.",officialUrl:"https://www2.daad.de/deutschland/stipendium/datenbank/en/21148-scholarship-database/?detail=50026200",requirement:"DAAD reference requirements differ by funding programme. Some specify a form completed by a university teacher.",format:"The linked DAAD Master's study scholarship guidance describes downloading a recommendation form and uploading it through the application portal.",authorAdvice:"Ask your academic referee to discuss your study preparation, achievements and prospects in the subject of your intended award.",applicantSteps:["Locate the exact DAAD scholarship call for your nationality and degree.","Open the call's Documents section and obtain its current form.","Give the original form to your referee for independent completion.","Upload or transmit the completed form using the call's stated procedure."],disclaimer:"There is no universal DAAD recommendation template. Form and transmission details vary by call."},
{slug:"erasmus-mundus",name:"Erasmus Mundus Joint Masters",subtitle:"Admission and reference requirements are set by each master's consortium.",officialUrl:"https://erasmus-plus.ec.europa.eu/opportunities/individuals/students/erasmus-mundus-joint-masters",requirement:"Applicants apply to individual Erasmus Mundus Joint Masters programmes, which publish their own admission requirements.",format:"Do not assume a single letterhead rule, number of references or upload method applies across all Erasmus Mundus consortia.",authorAdvice:"Share your selected joint master's curriculum and why the referee can assess your fit for it.",applicantSteps:["Choose the actual joint master's programme from the official catalogue.","Visit the programme consortium's admissions page.","Check its reference quantity, format and submission instructions.","Prepare a referee evidence brief tailored to that programme."],disclaimer:"The Erasmus+ overview does not impose a universal personal recommendation format for every consortium."},
];
export const referenceGuideFor=(slug:string)=>SCHOLARSHIP_REFERENCE_GUIDES.find(x=>x.slug===slug);
