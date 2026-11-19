/** Neutral global university identity directory. Not an official-letterhead asset collection.
 * Regulator/registry matching never implies university-issued stationery or partnership.
 */
export type InstitutionVerification = "registry-exact" | "registry-candidate" | "official-site-identified" | "research-pending";
export interface GlobalInstitution { id: string; institution: string; country: string; website: string; rorId: string; verification: InstitutionVerification }
export const GLOBAL_INSTITUTIONS: GlobalInstitution[] = [
  {
    "id": "https://ror.org/028g18b61",
    "institution": "Adelaide University",
    "country": "AU",
    "website": "https://adelaide.edu.au",
    "rorId": "https://ror.org/028g18b61",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04cxm4j25",
    "institution": "Australian Catholic University",
    "country": "AU",
    "website": "https://www.acu.edu.au/",
    "rorId": "https://ror.org/04cxm4j25",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/019wvm592",
    "institution": "Australian National University",
    "country": "AU",
    "website": "https://www.anu.edu.au",
    "rorId": "https://ror.org/019wvm592",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/006jxzx88",
    "institution": "Bond University",
    "country": "AU",
    "website": "https://bond.edu.au/",
    "rorId": "https://ror.org/006jxzx88",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/023q4bk22",
    "institution": "Central Queensland University",
    "country": "AU",
    "website": "https://www.cqu.edu.au/",
    "rorId": "https://ror.org/023q4bk22",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/048zcaj52",
    "institution": "Charles Darwin University",
    "country": "AU",
    "website": "https://www.cdu.edu.au/",
    "rorId": "https://ror.org/048zcaj52",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02n415q13",
    "institution": "Curtin University",
    "country": "AU",
    "website": "https://www.curtin.edu.au",
    "rorId": "https://ror.org/02n415q13",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02czsnj07",
    "institution": "Deakin University",
    "country": "AU",
    "website": "https://www.deakin.edu.au",
    "rorId": "https://ror.org/02czsnj07",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05jhnwe22",
    "institution": "Edith Cowan University",
    "country": "AU",
    "website": "http://www.ecu.edu.au/",
    "rorId": "https://ror.org/05jhnwe22",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05qbzwv83",
    "institution": "Federation University Australia",
    "country": "AU",
    "website": "https://www.federation.edu.au",
    "rorId": "https://ror.org/05qbzwv83",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/01kpzv902",
    "institution": "Flinders University",
    "country": "AU",
    "website": "https://www.flinders.edu.au",
    "rorId": "https://ror.org/01kpzv902",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02sc3r913",
    "institution": "Griffith University",
    "country": "AU",
    "website": "https://www.griffith.edu.au",
    "rorId": "https://ror.org/02sc3r913",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04gsp2c11",
    "institution": "James Cook University",
    "country": "AU",
    "website": "http://www.jcu.edu.au/",
    "rorId": "https://ror.org/04gsp2c11",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01rxfrp27",
    "institution": "La Trobe University",
    "country": "AU",
    "website": "http://www.latrobe.edu.au/",
    "rorId": "https://ror.org/01rxfrp27",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01sf06y89",
    "institution": "Macquarie University",
    "country": "AU",
    "website": "https://www.mq.edu.au",
    "rorId": "https://ror.org/01sf06y89",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02bfwt286",
    "institution": "Monash University",
    "country": "AU",
    "website": "https://www.monash.edu",
    "rorId": "https://ror.org/02bfwt286",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03pnv4752",
    "institution": "Queensland University of Technology",
    "country": "AU",
    "website": "https://www.qut.edu.au/",
    "rorId": "https://ror.org/03pnv4752",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04ttjf776",
    "institution": "RMIT University",
    "country": "AU",
    "website": "https://www.rmit.edu.au/",
    "rorId": "https://ror.org/04ttjf776",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/001xkv632",
    "institution": "Southern Cross University",
    "country": "AU",
    "website": "https://www.scu.edu.au/",
    "rorId": "https://ror.org/001xkv632",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/031rekg67",
    "institution": "Swinburne University of Technology",
    "country": "AU",
    "website": "https://www.swinburne.edu.au/",
    "rorId": "https://ror.org/031rekg67",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04s1nv328",
    "institution": "University of Canberra",
    "country": "AU",
    "website": "https://www.canberra.edu.au",
    "rorId": "https://ror.org/04s1nv328",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01ej9dk98",
    "institution": "University of Melbourne",
    "country": "AU",
    "website": "https://www.unimelb.edu.au",
    "rorId": "https://ror.org/01ej9dk98",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04r659a56",
    "institution": "University of New England",
    "country": "AU",
    "website": "https://www.une.edu.au",
    "rorId": "https://ror.org/04r659a56",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03r8z3t63",
    "institution": "University of New South Wales",
    "country": "AU",
    "website": "https://www.unsw.edu.au/",
    "rorId": "https://ror.org/03r8z3t63",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00eae9z71",
    "institution": "University of Newcastle",
    "country": "AU",
    "website": "https://www.newcastle.edu.au",
    "rorId": "https://ror.org/00eae9z71",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/00rqy9422",
    "institution": "University of Queensland",
    "country": "AU",
    "website": "https://www.uq.edu.au",
    "rorId": "https://ror.org/00rqy9422",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04sjbnx57",
    "institution": "University of Southern Queensland",
    "country": "AU",
    "website": "https://www.unisq.edu.au",
    "rorId": "https://ror.org/04sjbnx57",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0384j8v12",
    "institution": "University of Sydney",
    "country": "AU",
    "website": "https://www.sydney.edu.au",
    "rorId": "https://ror.org/0384j8v12",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01nfmeh72",
    "institution": "University of Tasmania",
    "country": "AU",
    "website": "https://www.utas.edu.au",
    "rorId": "https://ror.org/01nfmeh72",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03f0f6041",
    "institution": "University of Technology Sydney",
    "country": "AU",
    "website": "https://www.uts.edu.au",
    "rorId": "https://ror.org/03f0f6041",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/016gb9e15",
    "institution": "University of the Sunshine Coast",
    "country": "AU",
    "website": "https://www.unisc.edu.au",
    "rorId": "https://ror.org/016gb9e15",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/047272k79",
    "institution": "University of Western Australia",
    "country": "AU",
    "website": "https://www.uwa.edu.au",
    "rorId": "https://ror.org/047272k79",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00jtmb277",
    "institution": "University of Wollongong",
    "country": "AU",
    "website": "https://www.uow.edu.au",
    "rorId": "https://ror.org/00jtmb277",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04j757h98",
    "institution": "Victoria University",
    "country": "AU",
    "website": "https://www.vu.edu.au",
    "rorId": "https://ror.org/04j757h98",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03t52dk35",
    "institution": "Western Sydney University",
    "country": "AU",
    "website": "https://www.westernsydney.edu.au/",
    "rorId": "https://ror.org/03t52dk35",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/056am2717",
    "institution": "Brock University",
    "country": "CA",
    "website": "https://brocku.ca",
    "rorId": "https://ror.org/056am2717",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02qtvee93",
    "institution": "Carleton University",
    "country": "CA",
    "website": "https://carleton.ca",
    "rorId": "https://ror.org/02qtvee93",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0420zvk78",
    "institution": "Concordia University",
    "country": "CA",
    "website": "https://www.concordia.ca/",
    "rorId": "https://ror.org/0420zvk78",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01e6qks80",
    "institution": "Dalhousie University",
    "country": "CA",
    "website": "https://www.dal.ca",
    "rorId": "https://ror.org/01e6qks80",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01pxwe438",
    "institution": "McGill University",
    "country": "CA",
    "website": "https://www.mcgill.ca",
    "rorId": "https://ror.org/01pxwe438",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02fa3aq29",
    "institution": "McMaster University",
    "country": "CA",
    "website": "https://www.mcmaster.ca",
    "rorId": "https://ror.org/02fa3aq29",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04haebc03",
    "institution": "Memorial University of Newfoundland",
    "country": "CA",
    "website": "https://mun.ca",
    "rorId": "https://ror.org/04haebc03",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/016zre027",
    "institution": "Ontario Tech University",
    "country": "CA",
    "website": "https://ontariotechu.ca",
    "rorId": "https://ror.org/016zre027",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05f8d4e86",
    "institution": "Polytechnique Montreal",
    "country": "CA",
    "website": "https://polymtl.ca",
    "rorId": "https://ror.org/05f8d4e86",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/02y72wh86",
    "institution": "Queen's University",
    "country": "CA",
    "website": "https://www.queensu.ca/",
    "rorId": "https://ror.org/02y72wh86",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0213rcc28",
    "institution": "Simon Fraser University",
    "country": "CA",
    "website": "https://www.sfu.ca",
    "rorId": "https://ror.org/0213rcc28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05g13zd79",
    "institution": "Toronto Metropolitan University",
    "country": "CA",
    "website": "https://www.torontomu.ca",
    "rorId": "https://ror.org/05g13zd79",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03ygmq230",
    "institution": "Trent University",
    "country": "CA",
    "website": "https://www.trentu.ca",
    "rorId": "https://ror.org/03ygmq230",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0160cpw27",
    "institution": "University of Alberta",
    "country": "CA",
    "website": "https://www.ualberta.ca",
    "rorId": "https://ror.org/0160cpw27",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03rmrcq20",
    "institution": "University of British Columbia",
    "country": "CA",
    "website": "https://www.ubc.ca/",
    "rorId": "https://ror.org/03rmrcq20",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03yjb2x39",
    "institution": "University of Calgary",
    "country": "CA",
    "website": "https://www.ucalgary.ca",
    "rorId": "https://ror.org/03yjb2x39",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01r7awg59",
    "institution": "University of Guelph",
    "country": "CA",
    "website": "https://www.uoguelph.ca",
    "rorId": "https://ror.org/01r7awg59",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/044j76961",
    "institution": "University of Lethbridge",
    "country": "CA",
    "website": "https://www.ulethbridge.ca",
    "rorId": "https://ror.org/044j76961",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02gfys938",
    "institution": "University of Manitoba",
    "country": "CA",
    "website": "https://umanitoba.ca",
    "rorId": "https://ror.org/02gfys938",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0161xgx34",
    "institution": "University of Montreal",
    "country": "CA",
    "website": "https://www.umontreal.ca",
    "rorId": "https://ror.org/0161xgx34",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05nkf0n29",
    "institution": "University of New Brunswick",
    "country": "CA",
    "website": "https://unb.ca",
    "rorId": "https://ror.org/05nkf0n29",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/025wzwv46",
    "institution": "University of Northern British Columbia",
    "country": "CA",
    "website": "https://www.unbc.ca",
    "rorId": "https://ror.org/025wzwv46",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03c4mmv16",
    "institution": "University of Ottawa",
    "country": "CA",
    "website": "https://www.uottawa.ca",
    "rorId": "https://ror.org/03c4mmv16",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02xh9x144",
    "institution": "University of Prince Edward Island",
    "country": "CA",
    "website": "https://www.upei.ca/",
    "rorId": "https://ror.org/02xh9x144",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/002rjbv21",
    "institution": "University of Quebec at Montreal",
    "country": "CA",
    "website": "https://uqam.ca",
    "rorId": "https://ror.org/002rjbv21",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03dzc0485",
    "institution": "University of Regina",
    "country": "CA",
    "website": "https://www.uregina.ca",
    "rorId": "https://ror.org/03dzc0485",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/010x8gc63",
    "institution": "University of Saskatchewan",
    "country": "CA",
    "website": "https://www.usask.ca/",
    "rorId": "https://ror.org/010x8gc63",
    "verification": "registry-exact"
  },
  {
    "id": "ca-university-of-sherbrooke",
    "institution": "University of Sherbrooke",
    "country": "CA",
    "website": "https://www.usherbrooke.ca/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/03dbr7087",
    "institution": "University of Toronto",
    "country": "CA",
    "website": "https://www.utoronto.ca",
    "rorId": "https://ror.org/03dbr7087",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04s5mat29",
    "institution": "University of Victoria",
    "country": "CA",
    "website": "https://www.uvic.ca",
    "rorId": "https://ror.org/04s5mat29",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01aff2v68",
    "institution": "University of Waterloo",
    "country": "CA",
    "website": "https://uwaterloo.ca/",
    "rorId": "https://ror.org/01aff2v68",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01gw3d370",
    "institution": "University of Windsor",
    "country": "CA",
    "website": "https://www.uwindsor.ca",
    "rorId": "https://ror.org/01gw3d370",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02grkyz14",
    "institution": "Western University",
    "country": "CA",
    "website": "https://uwo.ca",
    "rorId": "https://ror.org/02grkyz14",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00fn7gb05",
    "institution": "Wilfrid Laurier University",
    "country": "CA",
    "website": "https://wlu.ca",
    "rorId": "https://ror.org/00fn7gb05",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05fq50484",
    "institution": "York University",
    "country": "CA",
    "website": "https://www.yorku.ca",
    "rorId": "https://ror.org/05fq50484",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00wk2mp56",
    "institution": "Beihang University",
    "country": "CN",
    "website": "https://buaa.edu.cn",
    "rorId": "https://ror.org/00wk2mp56",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01skt4w74",
    "institution": "Beijing Institute of Technology",
    "country": "CN",
    "website": "https://bit.edu.cn",
    "rorId": "https://ror.org/01skt4w74",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/022k4wk35",
    "institution": "Beijing Normal University",
    "country": "CN",
    "website": "https://www.bnu.edu.cn",
    "rorId": "https://ror.org/022k4wk35",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00f1zfq44",
    "institution": "Central South University",
    "country": "CN",
    "website": "https://www.csu.edu.cn",
    "rorId": "https://ror.org/00f1zfq44",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04v3ywz14",
    "institution": "China Agricultural University",
    "country": "CN",
    "website": "https://en.cau.edu.cn/",
    "rorId": "https://ror.org/04v3ywz14",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/023rhb549",
    "institution": "Chongqing University",
    "country": "CN",
    "website": "https://www.cqu.edu.cn",
    "rorId": "https://ror.org/023rhb549",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/023hj5876",
    "institution": "Dalian University of Technology",
    "country": "CN",
    "website": "https://www.dlut.edu.cn",
    "rorId": "https://ror.org/023hj5876",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02n96ep67",
    "institution": "East China Normal University",
    "country": "CN",
    "website": "https://www.ecnu.edu.cn",
    "rorId": "https://ror.org/02n96ep67",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/013q1eq08",
    "institution": "Fudan University",
    "country": "CN",
    "website": "https://fudan.edu.cn",
    "rorId": "https://ror.org/013q1eq08",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01yqg2h08",
    "institution": "Harbin Institute of Technology",
    "country": "CN",
    "website": "https://www.hit.edu.cn",
    "rorId": "https://ror.org/01yqg2h08",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00p991c53",
    "institution": "Huazhong University of Science and Technology",
    "country": "CN",
    "website": "http://english.hust.edu.cn/",
    "rorId": "https://ror.org/00p991c53",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05htk5m33",
    "institution": "Hunan University",
    "country": "CN",
    "website": "https://www.hnu.edu.cn",
    "rorId": "https://ror.org/05htk5m33",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00js3aw79",
    "institution": "Jilin University",
    "country": "CN",
    "website": "https://www.jlu.edu.cn/",
    "rorId": "https://ror.org/00js3aw79",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01mkqqe32",
    "institution": "Lanzhou University",
    "country": "CN",
    "website": "https://www.lzu.edu.cn",
    "rorId": "https://ror.org/01mkqqe32",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01rxvg760",
    "institution": "Nanjing University",
    "country": "CN",
    "website": "http://www.nju.edu.cn/english/",
    "rorId": "https://ror.org/01rxvg760",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01y1kjr75",
    "institution": "Nankai University",
    "country": "CN",
    "website": "https://nankai.edu.cn",
    "rorId": "https://ror.org/01y1kjr75",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01y0j0j86",
    "institution": "Northwestern Polytechnical University",
    "country": "CN",
    "website": "https://www.nwpu.edu.cn",
    "rorId": "https://ror.org/01y0j0j86",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04rdtx186",
    "institution": "Ocean University of China",
    "country": "CN",
    "website": "https://www.ouc.edu.cn",
    "rorId": "https://ror.org/04rdtx186",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02v51f717",
    "institution": "Peking University",
    "country": "CN",
    "website": "https://www.pku.edu.cn",
    "rorId": "https://ror.org/02v51f717",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/041pakw92",
    "institution": "Renmin University of China",
    "country": "CN",
    "website": "https://www.ruc.edu.cn",
    "rorId": "https://ror.org/041pakw92",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0207yh398",
    "institution": "Shandong University",
    "country": "CN",
    "website": "https://www.sdu.edu.cn",
    "rorId": "https://ror.org/0207yh398",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0220qvk04",
    "institution": "Shanghai Jiao Tong University",
    "country": "CN",
    "website": "https://www.sjtu.edu.cn",
    "rorId": "https://ror.org/0220qvk04",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/011ashp19",
    "institution": "Sichuan University",
    "country": "CN",
    "website": "https://scu.edu.cn",
    "rorId": "https://ror.org/011ashp19",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0530pts50",
    "institution": "South China University of Technology",
    "country": "CN",
    "website": "http://www.scut.edu.cn",
    "rorId": "https://ror.org/0530pts50",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04ct4d772",
    "institution": "Southeast University",
    "country": "CN",
    "website": "https://www.seu.edu.cn",
    "rorId": "https://ror.org/04ct4d772",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0064kty71",
    "institution": "Sun Yat-sen University",
    "country": "CN",
    "website": "https://www.sysu.edu.cn",
    "rorId": "https://ror.org/0064kty71",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/012tb2g32",
    "institution": "Tianjin University",
    "country": "CN",
    "website": "https://www.tju.edu.cn/",
    "rorId": "https://ror.org/012tb2g32",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03rc6as71",
    "institution": "Tongji University",
    "country": "CN",
    "website": "https://www.tongji.edu.cn",
    "rorId": "https://ror.org/03rc6as71",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03cve4549",
    "institution": "Tsinghua University",
    "country": "CN",
    "website": "https://www.tsinghua.edu.cn",
    "rorId": "https://ror.org/03cve4549",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04qr3zq92",
    "institution": "University of Electronic Science and Technology of China",
    "country": "CN",
    "website": "https://www.uestc.edu.cn",
    "rorId": "https://ror.org/04qr3zq92",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04c4dkn09",
    "institution": "University of Science and Technology of China",
    "country": "CN",
    "website": "https://ustc.edu.cn",
    "rorId": "https://ror.org/04c4dkn09",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/033vjfk17",
    "institution": "Wuhan University",
    "country": "CN",
    "website": "https://www.whu.edu.cn",
    "rorId": "https://ror.org/033vjfk17",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/017zhmm22",
    "institution": "Xi'an Jiaotong University",
    "country": "CN",
    "website": "https://www.xjtu.edu.cn",
    "rorId": "https://ror.org/017zhmm22",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00mcjh785",
    "institution": "Xiamen University",
    "country": "CN",
    "website": "https://www.xmu.edu.cn",
    "rorId": "https://ror.org/00mcjh785",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00a2xv884",
    "institution": "Zhejiang University",
    "country": "CN",
    "website": "https://www.zju.edu.cn",
    "rorId": "https://ror.org/00a2xv884",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05n911h24",
    "institution": "Darmstadt University of Technology",
    "country": "DE",
    "website": "https://www.tu-darmstadt.de",
    "rorId": "https://ror.org/05n911h24",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/046ak2485",
    "institution": "Free University of Berlin",
    "country": "DE",
    "website": "https://www.fu-berlin.de",
    "rorId": "https://ror.org/046ak2485",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04cvxnb49",
    "institution": "Goethe University Frankfurt",
    "country": "DE",
    "website": "https://www.uni-frankfurt.de",
    "rorId": "https://ror.org/04cvxnb49",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/038t36y30",
    "institution": "Heidelberg University",
    "country": "DE",
    "website": "https://www.uni-heidelberg.de",
    "rorId": "https://ror.org/038t36y30",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01hcx6992",
    "institution": "Humboldt University of Berlin",
    "country": "DE",
    "website": "https://www.hu-berlin.de/?set_language=en&cl=en",
    "rorId": "https://ror.org/01hcx6992",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04t3en479",
    "institution": "Karlsruhe Institute of Technology",
    "country": "DE",
    "website": "https://www.kit.edu",
    "rorId": "https://ror.org/04t3en479",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05591te55",
    "institution": "Ludwig Maximilian University of Munich",
    "country": "DE",
    "website": "https://www.lmu.de",
    "rorId": "https://ror.org/05591te55",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04tsk2644",
    "institution": "Ruhr University Bochum",
    "country": "DE",
    "website": "https://www.ruhr-uni-bochum.de",
    "rorId": "https://ror.org/04tsk2644",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04xfq0f34",
    "institution": "RWTH Aachen University",
    "country": "DE",
    "website": "https://www.rwth-aachen.de/",
    "rorId": "https://ror.org/04xfq0f34",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03v4gjf40",
    "institution": "Technical University of Berlin",
    "country": "DE",
    "website": "https://www.tu.berlin",
    "rorId": "https://ror.org/03v4gjf40",
    "verification": "registry-exact"
  },
  {
    "id": "de-technical-university-of-dresden",
    "institution": "Technical University of Dresden",
    "country": "DE",
    "website": "https://tu-dresden.de/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/02kkvpp62",
    "institution": "Technical University of Munich",
    "country": "DE",
    "website": "https://www.tum.de",
    "rorId": "https://ror.org/02kkvpp62",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0234wmv40",
    "institution": "University of Bayreuth",
    "country": "DE",
    "website": "https://www.uni-bayreuth.de",
    "rorId": "https://ror.org/0234wmv40",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/041nas322",
    "institution": "University of Bonn",
    "country": "DE",
    "website": "https://www.uni-bonn.de",
    "rorId": "https://ror.org/041nas322",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04ers2y35",
    "institution": "University of Bremen",
    "country": "DE",
    "website": "https://www.uni-bremen.de/",
    "rorId": "https://ror.org/04ers2y35",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00rcxh774",
    "institution": "University of Cologne",
    "country": "DE",
    "website": "https://uni-koeln.de/",
    "rorId": "https://ror.org/00rcxh774",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04mz5ra38",
    "institution": "University of Duisburg Essen",
    "country": "DE",
    "website": "https://www.uni-due.de",
    "rorId": "https://ror.org/04mz5ra38",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00f7hpc57",
    "institution": "University of Erlangen Nuremberg",
    "country": "DE",
    "website": "https://www.fau.de/",
    "rorId": "https://ror.org/00f7hpc57",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0245cg223",
    "institution": "University of Freiburg",
    "country": "DE",
    "website": "https://www.uni-freiburg.de",
    "rorId": "https://ror.org/0245cg223",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01y9bpm73",
    "institution": "University of Gottingen",
    "country": "DE",
    "website": "http://www.uni-goettingen.de/en/1.html",
    "rorId": "https://ror.org/01y9bpm73",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/00g30e956",
    "institution": "University of Hamburg",
    "country": "DE",
    "website": "https://www.uni-hamburg.de/",
    "rorId": "https://ror.org/00g30e956",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00b1c9541",
    "institution": "University of Hohenheim",
    "country": "DE",
    "website": "https://www.uni-hohenheim.de",
    "rorId": "https://ror.org/00b1c9541",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05qpz1x62",
    "institution": "University of Jena",
    "country": "DE",
    "website": "https://www.uni-jena.de/en",
    "rorId": "https://ror.org/05qpz1x62",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/04v76ef78",
    "institution": "University of Kiel",
    "country": "DE",
    "website": "https://www.uni-kiel.de",
    "rorId": "https://ror.org/04v76ef78",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/0546hnb39",
    "institution": "University of Konstanz",
    "country": "DE",
    "website": "https://www.uni-konstanz.de",
    "rorId": "https://ror.org/0546hnb39",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03s7gtk40",
    "institution": "University of Leipzig",
    "country": "DE",
    "website": "https://www.uni-leipzig.de/",
    "rorId": "https://ror.org/03s7gtk40",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/031bsb921",
    "institution": "University of Mannheim",
    "country": "DE",
    "website": "https://www.uni-mannheim.de/en/",
    "rorId": "https://ror.org/031bsb921",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00pd74e08",
    "institution": "University of Munster",
    "country": "DE",
    "website": "https://www.uni-muenster.de/",
    "rorId": "https://ror.org/00pd74e08",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/03bnmw459",
    "institution": "University of Potsdam",
    "country": "DE",
    "website": "https://www.uni-potsdam.de/en/",
    "rorId": "https://ror.org/03bnmw459",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01eezs655",
    "institution": "University of Regensburg",
    "country": "DE",
    "website": "https://www.uni-regensburg.de",
    "rorId": "https://ror.org/01eezs655",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03zdwsf69",
    "institution": "University of Rostock",
    "country": "DE",
    "website": "https://www.uni-rostock.de/",
    "rorId": "https://ror.org/03zdwsf69",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04vnq7t77",
    "institution": "University of Stuttgart",
    "country": "DE",
    "website": "https://www.uni-stuttgart.de/",
    "rorId": "https://ror.org/04vnq7t77",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03a1kwz48",
    "institution": "University of Tubingen",
    "country": "DE",
    "website": "https://uni-tuebingen.de/",
    "rorId": "https://ror.org/03a1kwz48",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/032000t02",
    "institution": "University of Ulm",
    "country": "DE",
    "website": "https://www.uni-ulm.de",
    "rorId": "https://ror.org/032000t02",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00fbnyb24",
    "institution": "University of Wurzburg",
    "country": "DE",
    "website": "https://www.uni-wuerzburg.de/",
    "rorId": "https://ror.org/00fbnyb24",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/03kk7td41",
    "institution": "Cardiff University",
    "country": "GB",
    "website": "http://www.cardiff.ac.uk/",
    "rorId": "https://ror.org/03kk7td41",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01v29qb04",
    "institution": "Durham University",
    "country": "GB",
    "website": "https://www.dur.ac.uk/",
    "rorId": "https://ror.org/01v29qb04",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/041kmwe10",
    "institution": "Imperial College London",
    "country": "GB",
    "website": "https://www.imperial.ac.uk",
    "rorId": "https://ror.org/041kmwe10",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0220mzb33",
    "institution": "King's College London",
    "country": "GB",
    "website": "https://www.kcl.ac.uk/",
    "rorId": "https://ror.org/0220mzb33",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04f2nsd36",
    "institution": "Lancaster University",
    "country": "GB",
    "website": "https://www.lancaster.ac.uk",
    "rorId": "https://ror.org/04f2nsd36",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0090zs177",
    "institution": "London School of Economics and Political Science",
    "country": "GB",
    "website": "https://www.lse.ac.uk/",
    "rorId": "https://ror.org/0090zs177",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01kj2bm70",
    "institution": "Newcastle University",
    "country": "GB",
    "website": "https://www.ncl.ac.uk",
    "rorId": "https://ror.org/01kj2bm70",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/026zzn846",
    "institution": "Queen Mary University of London",
    "country": "GB",
    "website": "https://www.qmul.ac.uk/",
    "rorId": "https://ror.org/026zzn846",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00hswnk62",
    "institution": "Queen's University Belfast",
    "country": "GB",
    "website": "https://www.qub.ac.uk",
    "rorId": "https://ror.org/00hswnk62",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02jx3x895",
    "institution": "University College London",
    "country": "GB",
    "website": "http://www.ucl.ac.uk/",
    "rorId": "https://ror.org/02jx3x895",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/016476m91",
    "institution": "University of Aberdeen",
    "country": "GB",
    "website": "https://www.abdn.ac.uk",
    "rorId": "https://ror.org/016476m91",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/002h8g185",
    "institution": "University of Bath",
    "country": "GB",
    "website": "https://www.bath.ac.uk/",
    "rorId": "https://ror.org/002h8g185",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03angcq70",
    "institution": "University of Birmingham",
    "country": "GB",
    "website": "http://www.birmingham.ac.uk/index.aspx",
    "rorId": "https://ror.org/03angcq70",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0524sp257",
    "institution": "University of Bristol",
    "country": "GB",
    "website": "https://www.bristol.ac.uk/",
    "rorId": "https://ror.org/0524sp257",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/013meh722",
    "institution": "University of Cambridge",
    "country": "GB",
    "website": "https://www.cam.ac.uk",
    "rorId": "https://ror.org/013meh722",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03h2bxq36",
    "institution": "University of Dundee",
    "country": "GB",
    "website": "https://www.dundee.ac.uk",
    "rorId": "https://ror.org/03h2bxq36",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/026k5mg93",
    "institution": "University of East Anglia",
    "country": "GB",
    "website": "https://www.uea.ac.uk/",
    "rorId": "https://ror.org/026k5mg93",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01nrxwf90",
    "institution": "University of Edinburgh",
    "country": "GB",
    "website": "https://www.ed.ac.uk",
    "rorId": "https://ror.org/01nrxwf90",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03yghzc09",
    "institution": "University of Exeter",
    "country": "GB",
    "website": "https://www.exeter.ac.uk",
    "rorId": "https://ror.org/03yghzc09",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00vtgdb53",
    "institution": "University of Glasgow",
    "country": "GB",
    "website": "https://www.gla.ac.uk/",
    "rorId": "https://ror.org/00vtgdb53",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/024mrxd33",
    "institution": "University of Leeds",
    "country": "GB",
    "website": "https://www.leeds.ac.uk",
    "rorId": "https://ror.org/024mrxd33",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04h699437",
    "institution": "University of Leicester",
    "country": "GB",
    "website": "https://le.ac.uk",
    "rorId": "https://ror.org/04h699437",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04xs57h96",
    "institution": "University of Liverpool",
    "country": "GB",
    "website": "https://www.liverpool.ac.uk/",
    "rorId": "https://ror.org/04xs57h96",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/027m9bs27",
    "institution": "University of Manchester",
    "country": "GB",
    "website": "https://www.manchester.ac.uk/",
    "rorId": "https://ror.org/027m9bs27",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01ee9ar58",
    "institution": "University of Nottingham",
    "country": "GB",
    "website": "https://www.nottingham.ac.uk/",
    "rorId": "https://ror.org/01ee9ar58",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/052gg0110",
    "institution": "University of Oxford",
    "country": "GB",
    "website": "https://www.ox.ac.uk",
    "rorId": "https://ror.org/052gg0110",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05v62cm79",
    "institution": "University of Reading",
    "country": "GB",
    "website": "https://www.reading.ac.uk",
    "rorId": "https://ror.org/05v62cm79",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05krs5044",
    "institution": "University of Sheffield",
    "country": "GB",
    "website": "https://www.sheffield.ac.uk",
    "rorId": "https://ror.org/05krs5044",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01ryk1543",
    "institution": "University of Southampton",
    "country": "GB",
    "website": "https://www.southampton.ac.uk/",
    "rorId": "https://ror.org/01ryk1543",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02wn5qz54",
    "institution": "University of St Andrews",
    "country": "GB",
    "website": "https://www.st-andrews.ac.uk/",
    "rorId": "https://ror.org/02wn5qz54",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00n3w3b69",
    "institution": "University of Strathclyde",
    "country": "GB",
    "website": "https://www.strath.ac.uk",
    "rorId": "https://ror.org/00n3w3b69",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00ks66431",
    "institution": "University of Surrey",
    "country": "GB",
    "website": "https://www.surrey.ac.uk",
    "rorId": "https://ror.org/00ks66431",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00ayhx656",
    "institution": "University of Sussex",
    "country": "GB",
    "website": "https://www.sussex.ac.uk",
    "rorId": "https://ror.org/00ayhx656",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01a77tt86",
    "institution": "University of Warwick",
    "country": "GB",
    "website": "https://warwick.ac.uk/",
    "rorId": "https://ror.org/01a77tt86",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04m01e293",
    "institution": "University of York",
    "country": "GB",
    "website": "https://www.york.ac.uk",
    "rorId": "https://ror.org/04m01e293",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03488tg31",
    "institution": "Academic City University",
    "country": "GH",
    "website": "https://acity.edu.gh/",
    "rorId": "https://ror.org/03488tg31",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/016j6rk60",
    "institution": "Accra Technical University",
    "country": "GH",
    "website": "http://www.atu.edu.gh/",
    "rorId": "https://ror.org/016j6rk60",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/028kehd60",
    "institution": "Ashesi University",
    "country": "GH",
    "website": "https://www.ashesi.edu.gh/",
    "rorId": "https://ror.org/028kehd60",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03cv2n667",
    "institution": "BlueCrest University College",
    "country": "GH",
    "website": "https://bluecrest.edu.gh/",
    "rorId": "https://ror.org/03cv2n667",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/003p8mm90",
    "institution": "Bolgatanga Technical University",
    "country": "GH",
    "website": "https://www.bolgatu.edu.gh",
    "rorId": "https://ror.org/003p8mm90",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00kpq4k75",
    "institution": "C. K. Tedam University of Technology and Applied Sciences",
    "country": "GH",
    "website": "https://utas.edu.gh",
    "rorId": "https://ror.org/00kpq4k75",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/002mzw222",
    "institution": "Cape Coast Technical University",
    "country": "GH",
    "website": "http://cpoly.edu.gh/cctu.edu.gh/",
    "rorId": "https://ror.org/002mzw222",
    "verification": "registry-exact"
  },
  {
    "id": "gh-central-university-ghana",
    "institution": "Central University Ghana",
    "country": "GH",
    "website": "https://central.edu.gh/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/05hvkkr89",
    "institution": "Ghana Communication Technology University",
    "country": "GH",
    "website": "https://site.gctu.edu.gh",
    "rorId": "https://ror.org/05hvkkr89",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04yexcn51",
    "institution": "Ghana Institute of Management and Public Administration",
    "country": "GH",
    "website": "https://nweb.gimpa.edu.gh/",
    "rorId": "https://ror.org/04yexcn51",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00j7bab93",
    "institution": "Ho Technical University",
    "country": "GH",
    "website": "https://htu.edu.gh",
    "rorId": "https://ror.org/00j7bab93",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05vexvt14",
    "institution": "Koforidua Technical University",
    "country": "GH",
    "website": "https://ktu.edu.gh",
    "rorId": "https://ror.org/05vexvt14",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00qgpp207",
    "institution": "Kumasi Technical University",
    "country": "GH",
    "website": "https://kstu.edu.gh",
    "rorId": "https://ror.org/00qgpp207",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00cb23x68",
    "institution": "Kwame Nkrumah University of Science and Technology",
    "country": "GH",
    "website": "https://www.knust.edu.gh/",
    "rorId": "https://ror.org/00cb23x68",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05a9sj961",
    "institution": "Methodist University Ghana",
    "country": "GH",
    "website": "http://www.mucg.edu.gh",
    "rorId": "https://ror.org/05a9sj961",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/04160ha27",
    "institution": "Pentecost University",
    "country": "GH",
    "website": "https://pentvars.edu.gh/",
    "rorId": "https://ror.org/04160ha27",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/02369cb65",
    "institution": "Presbyterian University Ghana",
    "country": "GH",
    "website": "https://www.presbyuniversity.edu.gh/site/",
    "rorId": "https://ror.org/02369cb65",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02tgqv590",
    "institution": "Regent University College of Science and Technology",
    "country": "GH",
    "website": "http://www.regent.edu.gh",
    "rorId": "https://ror.org/02tgqv590",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01rx64j22",
    "institution": "Simon Diedong Dombo University of Business and Integrated Development Studies",
    "country": "GH",
    "website": "https://ubids.edu.gh",
    "rorId": "https://ror.org/01rx64j22",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05sc3yb31",
    "institution": "Sunyani Technical University",
    "country": "GH",
    "website": "https://stu.edu.gh/",
    "rorId": "https://ror.org/05sc3yb31",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03kbmhj98",
    "institution": "Takoradi Technical University",
    "country": "GH",
    "website": "https://www.ttu.edu.gh/",
    "rorId": "https://ror.org/03kbmhj98",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00xxrr382",
    "institution": "Tamale Technical University",
    "country": "GH",
    "website": "https://tatu.edu.gh",
    "rorId": "https://ror.org/00xxrr382",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/052nhnq73",
    "institution": "University for Development Studies",
    "country": "GH",
    "website": "https://www.uds.edu.gh",
    "rorId": "https://ror.org/052nhnq73",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0492nfe34",
    "institution": "University of Cape Coast",
    "country": "GH",
    "website": "https://ucc.edu.gh/",
    "rorId": "https://ror.org/0492nfe34",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00y1ekh28",
    "institution": "University of Education Winneba",
    "country": "GH",
    "website": "https://www.uew.edu.gh/",
    "rorId": "https://ror.org/00y1ekh28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05r9rzb75",
    "institution": "University of Energy and Natural Resources",
    "country": "GH",
    "website": "https://www.uenr.edu.gh/",
    "rorId": "https://ror.org/05r9rzb75",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04tvaz881",
    "institution": "University of Environment and Sustainable Development",
    "country": "GH",
    "website": "https://www.uesd.edu.gh",
    "rorId": "https://ror.org/04tvaz881",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01r22mr83",
    "institution": "University of Ghana",
    "country": "GH",
    "website": "https://www.ug.edu.gh/",
    "rorId": "https://ror.org/01r22mr83",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/054tfvs49",
    "institution": "University of Health and Allied Sciences",
    "country": "GH",
    "website": "https://www.uhas.edu.gh/",
    "rorId": "https://ror.org/054tfvs49",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01wf12v72",
    "institution": "University of Media Arts and Communication",
    "country": "GH",
    "website": "https://unimac.edu.gh",
    "rorId": "https://ror.org/01wf12v72",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00br9cf93",
    "institution": "University of Mines and Technology",
    "country": "GH",
    "website": "https://www.umat.edu.gh/",
    "rorId": "https://ror.org/00br9cf93",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01w05wy86",
    "institution": "University of Professional Studies Accra",
    "country": "GH",
    "website": "http://www.upsa.edu.gh/",
    "rorId": "https://ror.org/01w05wy86",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/031d6ey43",
    "institution": "University of Skills Training and Entrepreneurial Development",
    "country": "GH",
    "website": "https://usted.edu.gh",
    "rorId": "https://ror.org/031d6ey43",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04daenq52",
    "institution": "Valley View University",
    "country": "GH",
    "website": "https://vvu.edu.gh/",
    "rorId": "https://ror.org/04daenq52",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03xe86v46",
    "institution": "Wisconsin International University College Ghana",
    "country": "GH",
    "website": "https://wiuc-ghana.edu.gh/",
    "rorId": "https://ror.org/03xe86v46",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/03kw9gc02",
    "institution": "Aligarh Muslim University",
    "country": "IN",
    "website": "https://www.amu.ac.in/",
    "rorId": "https://ror.org/03kw9gc02",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03am10p12",
    "institution": "Amrita Vishwa Vidyapeetham",
    "country": "IN",
    "website": "https://www.amrita.edu/",
    "rorId": "https://ror.org/03am10p12",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01qhf1r47",
    "institution": "Anna University",
    "country": "IN",
    "website": "https://www.annauniv.edu/",
    "rorId": "https://ror.org/01qhf1r47",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/04cdn2797",
    "institution": "Banaras Hindu University",
    "country": "IN",
    "website": "https://www.bhu.ac.in/",
    "rorId": "https://ror.org/04cdn2797",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/001p3jz28",
    "institution": "Birla Institute of Technology and Science Pilani",
    "country": "IN",
    "website": "http://www.bits-pilani.ac.in/",
    "rorId": "https://ror.org/001p3jz28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/022tv9y30",
    "institution": "Christ University",
    "country": "IN",
    "website": "https://www.christuniversity.in",
    "rorId": "https://ror.org/022tv9y30",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01ztcvt22",
    "institution": "Delhi Technological University",
    "country": "IN",
    "website": "https://www.dtu.ac.in",
    "rorId": "https://ror.org/01ztcvt22",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04dese585",
    "institution": "Indian Institute of Science",
    "country": "IN",
    "website": "https://www.iisc.ac.in/",
    "rorId": "https://ror.org/04dese585",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/01kh5gc44",
    "institution": "Indian Institute of Technology (BHU) Varanasi",
    "country": "IN",
    "website": "https://www.iitbhu.ac.in",
    "rorId": "https://ror.org/01kh5gc44",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/02qyf5152",
    "institution": "Indian Institute of Technology Bombay",
    "country": "IN",
    "website": "http://www.iitb.ac.in/",
    "rorId": "https://ror.org/02qyf5152",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/049tgcd06",
    "institution": "Indian Institute of Technology Delhi",
    "country": "IN",
    "website": "https://home.iitd.ac.in",
    "rorId": "https://ror.org/049tgcd06",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0022nd079",
    "institution": "Indian Institute of Technology Guwahati",
    "country": "IN",
    "website": "https://iitg.ac.in",
    "rorId": "https://ror.org/0022nd079",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01j4v3x97",
    "institution": "Indian Institute of Technology Hyderabad",
    "country": "IN",
    "website": "https://iith.ac.in",
    "rorId": "https://ror.org/01j4v3x97",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05pjsgx75",
    "institution": "Indian Institute of Technology Kanpur",
    "country": "IN",
    "website": "https://www.iitk.ac.in",
    "rorId": "https://ror.org/05pjsgx75",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03w5sq511",
    "institution": "Indian Institute of Technology Kharagpur",
    "country": "IN",
    "website": "http://www.iitkgp.ac.in/",
    "rorId": "https://ror.org/03w5sq511",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03v0r5n49",
    "institution": "Indian Institute of Technology Madras",
    "country": "IN",
    "website": "https://www.iitm.ac.in/",
    "rorId": "https://ror.org/03v0r5n49",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00582g326",
    "institution": "Indian Institute of Technology Roorkee",
    "country": "IN",
    "website": "https://www.iitr.ac.in/",
    "rorId": "https://ror.org/00582g326",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02af4h012",
    "institution": "Jadavpur University",
    "country": "IN",
    "website": "https://jadavpuruniversity.in/",
    "rorId": "https://ror.org/02af4h012",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00pnhhv55",
    "institution": "Jamia Millia Islamia",
    "country": "IN",
    "website": "https://www.jmi.ac.in",
    "rorId": "https://ror.org/00pnhhv55",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0567v8t28",
    "institution": "Jawaharlal Nehru University",
    "country": "IN",
    "website": "https://www.jnu.ac.in",
    "rorId": "https://ror.org/0567v8t28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02xzytt36",
    "institution": "Manipal Academy of Higher Education",
    "country": "IN",
    "website": "https://www.manipal.edu/",
    "rorId": "https://ror.org/02xzytt36",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/047x65e68",
    "institution": "National Institute of Technology Tiruchirappalli",
    "country": "IN",
    "website": "https://nitt.edu",
    "rorId": "https://ror.org/047x65e68",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04p2sbk06",
    "institution": "Panjab University",
    "country": "IN",
    "website": "https://puchd.ac.in/",
    "rorId": "https://ror.org/04p2sbk06",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/044g6d731",
    "institution": "Savitribai Phule Pune University",
    "country": "IN",
    "website": "https://www.unipune.ac.in/",
    "rorId": "https://ror.org/044g6d731",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03vrx7m55",
    "institution": "University of Allahabad",
    "country": "IN",
    "website": "https://allduniv.ac.in",
    "rorId": "https://ror.org/03vrx7m55",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01e7v7w47",
    "institution": "University of Calcutta",
    "country": "IN",
    "website": "http://www.caluniv.ac.in/",
    "rorId": "https://ror.org/01e7v7w47",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04gzb2213",
    "institution": "University of Delhi",
    "country": "IN",
    "website": "http://www.du.ac.in",
    "rorId": "https://ror.org/04gzb2213",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04a7rxb17",
    "institution": "University of Hyderabad",
    "country": "IN",
    "website": "https://uohyd.ac.in",
    "rorId": "https://ror.org/04a7rxb17",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05tqa9940",
    "institution": "University of Kerala",
    "country": "IN",
    "website": "https://keralauniversity.ac.in",
    "rorId": "https://ror.org/05tqa9940",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03bdeag60",
    "institution": "University of Lucknow",
    "country": "IN",
    "website": "https://www.lkouniv.ac.in",
    "rorId": "https://ror.org/03bdeag60",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04jmt9361",
    "institution": "University of Madras",
    "country": "IN",
    "website": "http://www.unom.ac.in/",
    "rorId": "https://ror.org/04jmt9361",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/032hdk172",
    "institution": "University of Mumbai",
    "country": "IN",
    "website": "http://www.mu.ac.in/",
    "rorId": "https://ror.org/032hdk172",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/012bxv356",
    "institution": "University of Mysore",
    "country": "IN",
    "website": "http://www.uni-mysore.ac.in/",
    "rorId": "https://ror.org/012bxv356",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05arfhc56",
    "institution": "University of Rajasthan",
    "country": "IN",
    "website": "https://www.uniraj.ac.in/",
    "rorId": "https://ror.org/05arfhc56",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00qzypv28",
    "institution": "Vellore Institute of Technology",
    "country": "IN",
    "website": "https://vit.ac.in",
    "rorId": "https://ror.org/00qzypv28",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/03b9y4e65",
    "institution": "Abdul Wali Khan University Mardan",
    "country": "PK",
    "website": "http://www.awkum.edu.pk/",
    "rorId": "https://ror.org/03b9y4e65",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03gd0dm95",
    "institution": "Aga Khan University",
    "country": "PK",
    "website": "https://www.aku.edu/",
    "rorId": "https://ror.org/03gd0dm95",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03yfe9v83",
    "institution": "Air University",
    "country": "PK",
    "website": "https://www.au.edu.pk/",
    "rorId": "https://ror.org/03yfe9v83",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05x817c41",
    "institution": "Bahauddin Zakariya University",
    "country": "PK",
    "website": "https://bzu.edu.pk/",
    "rorId": "https://ror.org/05x817c41",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02v8d7770",
    "institution": "Bahria University",
    "country": "PK",
    "website": "http://www.bahria.edu.pk/",
    "rorId": "https://ror.org/02v8d7770",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00nqqvk19",
    "institution": "COMSATS University Islamabad",
    "country": "PK",
    "website": "https://www.comsats.edu.pk/",
    "rorId": "https://ror.org/00nqqvk19",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/040gec961",
    "institution": "Government College University Lahore",
    "country": "PK",
    "website": "http://www.gcu.edu.pk/",
    "rorId": "https://ror.org/040gec961",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03egfpm06",
    "institution": "Institute of Business Administration Karachi",
    "country": "PK",
    "website": "https://www.iba.edu.pk/",
    "rorId": "https://ror.org/03egfpm06",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/047w75g40",
    "institution": "International Islamic University Islamabad",
    "country": "PK",
    "website": "https://www.iiu.edu.pk/",
    "rorId": "https://ror.org/047w75g40",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05b5x4a35",
    "institution": "Lahore University of Management Sciences",
    "country": "PK",
    "website": "https://www.lums.edu.pk",
    "rorId": "https://ror.org/05b5x4a35",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0575ttm03",
    "institution": "Mehran University of Engineering and Technology",
    "country": "PK",
    "website": "https://www.muet.edu.pk",
    "rorId": "https://ror.org/0575ttm03",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/003eyb898",
    "institution": "National University of Computer and Emerging Sciences",
    "country": "PK",
    "website": "http://www.nu.edu.pk",
    "rorId": "https://ror.org/003eyb898",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03w2j5y17",
    "institution": "National University of Sciences and Technology",
    "country": "PK",
    "website": "https://nust.edu.pk",
    "rorId": "https://ror.org/03w2j5y17",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05db8zr24",
    "institution": "NED University of Engineering and Technology",
    "country": "PK",
    "website": "http://www.neduet.edu.pk/",
    "rorId": "https://ror.org/05db8zr24",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04d4mbk19",
    "institution": "Pakistan Institute of Engineering and Applied Sciences",
    "country": "PK",
    "website": "https://www.pieas.edu.pk",
    "rorId": "https://ror.org/04d4mbk19",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04s9hft57",
    "institution": "Quaid-i-Azam University",
    "country": "PK",
    "website": "http://www.qau.edu.pk/",
    "rorId": "https://ror.org/04s9hft57",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02kdm5630",
    "institution": "Riphah International University",
    "country": "PK",
    "website": "https://riphah.edu.pk",
    "rorId": "https://ror.org/02kdm5630",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/054d77k59",
    "institution": "University of Agriculture Faisalabad",
    "country": "PK",
    "website": "https://web.uaf.edu.pk/",
    "rorId": "https://ror.org/054d77k59",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04bf33n91",
    "institution": "University of Balochistan",
    "country": "PK",
    "website": "http://www.uob.edu.pk/",
    "rorId": "https://ror.org/04bf33n91",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04g0mqe67",
    "institution": "University of Central Punjab",
    "country": "PK",
    "website": "https://ucp.edu.pk/",
    "rorId": "https://ror.org/04g0mqe67",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02fmg6q11",
    "institution": "University of Education Lahore",
    "country": "PK",
    "website": "https://www.uo.edu.pk",
    "rorId": "https://ror.org/02fmg6q11",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0051w2v06",
    "institution": "University of Engineering and Technology Lahore",
    "country": "PK",
    "website": "https://www.uet.edu.pk/",
    "rorId": "https://ror.org/0051w2v06",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04eps4h65",
    "institution": "University of Faisalabad",
    "country": "PK",
    "website": "https://tuf.edu.pk/",
    "rorId": "https://ror.org/04eps4h65",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01xe5fb92",
    "institution": "University of Gujrat",
    "country": "PK",
    "website": "https://uog.edu.pk/",
    "rorId": "https://ror.org/01xe5fb92",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00gt6pp04",
    "institution": "University of Health Sciences Lahore",
    "country": "PK",
    "website": "http://www.uhs.edu.pk/",
    "rorId": "https://ror.org/00gt6pp04",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05bbbc791",
    "institution": "University of Karachi",
    "country": "PK",
    "website": "https://www.uok.edu.pk",
    "rorId": "https://ror.org/05bbbc791",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/051jrjw38",
    "institution": "University of Lahore",
    "country": "PK",
    "website": "https://www.uol.edu.pk/",
    "rorId": "https://ror.org/051jrjw38",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/012xdha97",
    "institution": "University of Malakand",
    "country": "PK",
    "website": "https://www.uom.edu.pk",
    "rorId": "https://ror.org/012xdha97",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0095xcq10",
    "institution": "University of Management and Technology",
    "country": "PK",
    "website": "https://www.umt.edu.pk/",
    "rorId": "https://ror.org/0095xcq10",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02t2qwf81",
    "institution": "University of Peshawar",
    "country": "PK",
    "website": "https://www.uop.edu.pk/",
    "rorId": "https://ror.org/02t2qwf81",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0086rpr26",
    "institution": "University of Sargodha",
    "country": "PK",
    "website": "https://uos.edu.pk/",
    "rorId": "https://ror.org/0086rpr26",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01d692d57",
    "institution": "University of Sindh",
    "country": "PK",
    "website": "https://www.usindh.edu.pk/",
    "rorId": "https://ror.org/01d692d57",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01q9mqz67",
    "institution": "University of Swat",
    "country": "PK",
    "website": "https://uswat.edu.pk",
    "rorId": "https://ror.org/01q9mqz67",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/011maz450",
    "institution": "University of the Punjab",
    "country": "PK",
    "website": "https://www.pu.edu.pk",
    "rorId": "https://ror.org/011maz450",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00g325k81",
    "institution": "University of Veterinary and Animal Sciences Lahore",
    "country": "PK",
    "website": "https://www.uvas.edu.pk",
    "rorId": "https://ror.org/00g325k81",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05qwgg493",
    "institution": "Boston University",
    "country": "US",
    "website": "https://www.bu.edu",
    "rorId": "https://ror.org/05qwgg493",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05gq02987",
    "institution": "Brown University",
    "country": "US",
    "website": "https://www.brown.edu",
    "rorId": "https://ror.org/05gq02987",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05dxps055",
    "institution": "California Institute of Technology",
    "country": "US",
    "website": "https://www.caltech.edu",
    "rorId": "https://ror.org/05dxps055",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05x2bcf33",
    "institution": "Carnegie Mellon University",
    "country": "US",
    "website": "https://www.cmu.edu",
    "rorId": "https://ror.org/05x2bcf33",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00hj8s172",
    "institution": "Columbia University",
    "country": "US",
    "website": "https://www.columbia.edu",
    "rorId": "https://ror.org/00hj8s172",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05bnh6r87",
    "institution": "Cornell University",
    "country": "US",
    "website": "https://www.cornell.edu",
    "rorId": "https://ror.org/05bnh6r87",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/049s0rh22",
    "institution": "Dartmouth College",
    "country": "US",
    "website": "https://home.dartmouth.edu",
    "rorId": "https://ror.org/049s0rh22",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00py81415",
    "institution": "Duke University",
    "country": "US",
    "website": "https://duke.edu",
    "rorId": "https://ror.org/00py81415",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03czfpz43",
    "institution": "Emory University",
    "country": "US",
    "website": "https://www.emory.edu",
    "rorId": "https://ror.org/03czfpz43",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01zkghx44",
    "institution": "Georgia Institute of Technology",
    "country": "US",
    "website": "https://www.gatech.edu",
    "rorId": "https://ror.org/01zkghx44",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03vek6s52",
    "institution": "Harvard University",
    "country": "US",
    "website": "https://www.harvard.edu",
    "rorId": "https://ror.org/03vek6s52",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00za53h95",
    "institution": "Johns Hopkins University",
    "country": "US",
    "website": "https://www.jhu.edu/",
    "rorId": "https://ror.org/00za53h95",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/042nb2s44",
    "institution": "Massachusetts Institute of Technology",
    "country": "US",
    "website": "https://web.mit.edu",
    "rorId": "https://ror.org/042nb2s44",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0190ak572",
    "institution": "New York University",
    "country": "US",
    "website": "https://www.nyu.edu",
    "rorId": "https://ror.org/0190ak572",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/000e0be47",
    "institution": "Northwestern University",
    "country": "US",
    "website": "https://www.northwestern.edu/",
    "rorId": "https://ror.org/000e0be47",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00rs6vg23",
    "institution": "Ohio State University",
    "country": "US",
    "website": "https://www.osu.edu/",
    "rorId": "https://ror.org/00rs6vg23",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/00hx57361",
    "institution": "Princeton University",
    "country": "US",
    "website": "https://www.princeton.edu",
    "rorId": "https://ror.org/00hx57361",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/008zs3103",
    "institution": "Rice University",
    "country": "US",
    "website": "https://www.rice.edu",
    "rorId": "https://ror.org/008zs3103",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00f54p054",
    "institution": "Stanford University",
    "country": "US",
    "website": "https://www.stanford.edu",
    "rorId": "https://ror.org/00f54p054",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01an7q238",
    "institution": "University of California Berkeley",
    "country": "US",
    "website": "https://www.berkeley.edu",
    "rorId": "https://ror.org/01an7q238",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/046rm7j60",
    "institution": "University of California Los Angeles",
    "country": "US",
    "website": "https://www.ucla.edu",
    "rorId": "https://ror.org/046rm7j60",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0168r3w48",
    "institution": "University of California San Diego",
    "country": "US",
    "website": "https://ucsd.edu",
    "rorId": "https://ror.org/0168r3w48",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/024mw5h28",
    "institution": "University of Chicago",
    "country": "US",
    "website": "https://www.uchicago.edu",
    "rorId": "https://ror.org/024mw5h28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02y3ad647",
    "institution": "University of Florida",
    "country": "US",
    "website": "https://www.ufl.edu",
    "rorId": "https://ror.org/02y3ad647",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/047426m28",
    "institution": "University of Illinois Urbana Champaign",
    "country": "US",
    "website": "https://illinois.edu",
    "rorId": "https://ror.org/047426m28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00jmfr291",
    "institution": "University of Michigan Ann Arbor",
    "country": "US",
    "website": "https://www.umich.edu",
    "rorId": "https://ror.org/00jmfr291",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0130frc33",
    "institution": "University of North Carolina at Chapel Hill",
    "country": "US",
    "website": "https://www.unc.edu",
    "rorId": "https://ror.org/0130frc33",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00b30xv10",
    "institution": "University of Pennsylvania",
    "country": "US",
    "website": "https://www.upenn.edu",
    "rorId": "https://ror.org/00b30xv10",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03taz7m60",
    "institution": "University of Southern California",
    "country": "US",
    "website": "https://usc.edu",
    "rorId": "https://ror.org/03taz7m60",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00hj54h04",
    "institution": "University of Texas at Austin",
    "country": "US",
    "website": "http://www.utexas.edu/",
    "rorId": "https://ror.org/00hj54h04",
    "verification": "registry-candidate"
  },
  {
    "id": "https://ror.org/00cvxb145",
    "institution": "University of Washington",
    "country": "US",
    "website": "https://www.washington.edu",
    "rorId": "https://ror.org/00cvxb145",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01y2jtd41",
    "institution": "University of Wisconsin Madison",
    "country": "US",
    "website": "https://www.wisc.edu/",
    "rorId": "https://ror.org/01y2jtd41",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02vm5rt34",
    "institution": "Vanderbilt University",
    "country": "US",
    "website": "https://www.vanderbilt.edu/",
    "rorId": "https://ror.org/02vm5rt34",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01yc7t268",
    "institution": "Washington University in St Louis",
    "country": "US",
    "website": "http://wustl.edu/",
    "rorId": "https://ror.org/01yc7t268",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03v76x132",
    "institution": "Yale University",
    "country": "US",
    "website": "https://www.yale.edu",
    "rorId": "https://ror.org/03v76x132",
    "verification": "registry-exact"
  },
  {
    "id": "za-afda-the-school-for-the-creative-economy",
    "institution": "AFDA The School for the Creative Economy",
    "country": "ZA",
    "website": "https://afda.co.za/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/056e9h402",
    "institution": "Cape Peninsula University of Technology",
    "country": "ZA",
    "website": "http://www.cput.ac.za/",
    "rorId": "https://ror.org/056e9h402",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/033z08192",
    "institution": "Central University of Technology",
    "country": "ZA",
    "website": "https://www.cut.ac.za",
    "rorId": "https://ror.org/033z08192",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0303y7a51",
    "institution": "Durban University of Technology",
    "country": "ZA",
    "website": "http://www.dut.ac.za/",
    "rorId": "https://ror.org/0303y7a51",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05ke6rn16",
    "institution": "Eduvos",
    "country": "ZA",
    "website": "https://www.eduvos.com",
    "rorId": "https://ror.org/05ke6rn16",
    "verification": "registry-exact"
  },
  {
    "id": "za-emeris-the-iie",
    "institution": "Emeris (The IIE)",
    "country": "ZA",
    "website": "https://www.emeris.ac.za/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/054r97095",
    "institution": "Mangosuthu University of Technology",
    "country": "ZA",
    "website": "https://www.mut.ac.za",
    "rorId": "https://ror.org/054r97095",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05hsgxf19",
    "institution": "Milpark Education",
    "country": "ZA",
    "website": "https://www.milpark.ac.za/",
    "rorId": "https://ror.org/05hsgxf19",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03r1jm528",
    "institution": "Nelson Mandela University",
    "country": "ZA",
    "website": "https://www.mandela.ac.za",
    "rorId": "https://ror.org/03r1jm528",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/010f1sq29",
    "institution": "North-West University",
    "country": "ZA",
    "website": "https://www.nwu.ac.za",
    "rorId": "https://ror.org/010f1sq29",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/005bfja03",
    "institution": "Regenesys Business School",
    "country": "ZA",
    "website": "https://regenesys.net/",
    "rorId": "https://ror.org/005bfja03",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/056jc8s48",
    "institution": "Regent Business School",
    "country": "ZA",
    "website": "https://regent.ac.za/",
    "rorId": "https://ror.org/056jc8s48",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/016sewp10",
    "institution": "Rhodes University",
    "country": "ZA",
    "website": "https://www.ru.ac.za/",
    "rorId": "https://ror.org/016sewp10",
    "verification": "registry-exact"
  },
  {
    "id": "za-richfield-graduate-institute-of-technology",
    "institution": "Richfield Graduate Institute of Technology",
    "country": "ZA",
    "website": "https://www.richfield.ac.za/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/003hsr719",
    "institution": "Sefako Makgatho Health Sciences University",
    "country": "ZA",
    "website": "https://www.smu.ac.za",
    "rorId": "https://ror.org/003hsr719",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/01kn7bc28",
    "institution": "Sol Plaatje University",
    "country": "ZA",
    "website": "https://www.spu.ac.za/",
    "rorId": "https://ror.org/01kn7bc28",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02b2fgs53",
    "institution": "St Augustine College of South Africa",
    "country": "ZA",
    "website": "http://www.staugustine.ac.za/",
    "rorId": "https://ror.org/02b2fgs53",
    "verification": "registry-exact"
  },
  {
    "id": "za-stadio-higher-education",
    "institution": "STADIO Higher Education",
    "country": "ZA",
    "website": "https://stadio.ac.za/",
    "rorId": "",
    "verification": "official-site-identified"
  },
  {
    "id": "https://ror.org/05bk57929",
    "institution": "Stellenbosch University",
    "country": "ZA",
    "website": "https://www.sun.ac.za",
    "rorId": "https://ror.org/05bk57929",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/037mrss42",
    "institution": "Tshwane University of Technology",
    "country": "ZA",
    "website": "https://tut.ac.za",
    "rorId": "https://ror.org/037mrss42",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03p74gp79",
    "institution": "University of Cape Town",
    "country": "ZA",
    "website": "https://uct.ac.za",
    "rorId": "https://ror.org/03p74gp79",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0184vwv17",
    "institution": "University of Fort Hare",
    "country": "ZA",
    "website": "http://ufh.ac.za",
    "rorId": "https://ror.org/0184vwv17",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04z6c2n17",
    "institution": "University of Johannesburg",
    "country": "ZA",
    "website": "https://www.uj.ac.za/",
    "rorId": "https://ror.org/04z6c2n17",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/04qzfn040",
    "institution": "University of KwaZulu-Natal",
    "country": "ZA",
    "website": "https://www.ukzn.ac.za",
    "rorId": "https://ror.org/04qzfn040",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/017p87168",
    "institution": "University of Limpopo",
    "country": "ZA",
    "website": "https://www.ul.ac.za",
    "rorId": "https://ror.org/017p87168",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02vxcq142",
    "institution": "University of Mpumalanga",
    "country": "ZA",
    "website": "https://www.ump.ac.za",
    "rorId": "https://ror.org/02vxcq142",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00g0p6g84",
    "institution": "University of Pretoria",
    "country": "ZA",
    "website": "https://www.up.ac.za",
    "rorId": "https://ror.org/00g0p6g84",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/048cwvf49",
    "institution": "University of South Africa",
    "country": "ZA",
    "website": "https://www.unisa.ac.za/",
    "rorId": "https://ror.org/048cwvf49",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/009xwd568",
    "institution": "University of the Free State",
    "country": "ZA",
    "website": "https://www.ufs.ac.za",
    "rorId": "https://ror.org/009xwd568",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/00h2vm590",
    "institution": "University of the Western Cape",
    "country": "ZA",
    "website": "https://www.uwc.ac.za",
    "rorId": "https://ror.org/00h2vm590",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03rp50x72",
    "institution": "University of the Witwatersrand",
    "country": "ZA",
    "website": "https://www.wits.ac.za",
    "rorId": "https://ror.org/03rp50x72",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/0338xea48",
    "institution": "University of Venda",
    "country": "ZA",
    "website": "https://www.univen.ac.za",
    "rorId": "https://ror.org/0338xea48",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/03v8ter60",
    "institution": "University of Zululand",
    "country": "ZA",
    "website": "http://www.unizulu.ac.za/",
    "rorId": "https://ror.org/03v8ter60",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/05ey7mm31",
    "institution": "Vaal University of Technology",
    "country": "ZA",
    "website": "https://vut.ac.za",
    "rorId": "https://ror.org/05ey7mm31",
    "verification": "registry-exact"
  },
  {
    "id": "https://ror.org/02svzjn28",
    "institution": "Walter Sisulu University",
    "country": "ZA",
    "website": "https://www.wsu.ac.za",
    "rorId": "https://ror.org/02svzjn28",
    "verification": "registry-exact"
  }
];
