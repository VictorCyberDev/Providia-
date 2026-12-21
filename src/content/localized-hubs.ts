export type ProvidiaLocale = "fr" | "es" | "pt";
export type LocalizedHubKind = "topic" | "taxonomy";
export interface LocalizedHub {
  locale: ProvidiaLocale;
  section: "bourses" | "becas" | "bolsas";
  slug: string;
  englishSlug: string;
  kind: LocalizedHubKind;
  title: string;
  description: string;
  intro: string[];
  faqs: Array<{ q: string; a: string }>;
}

const commonFr = [
  { q: "Les bourses sont-elles ouvertes à toutes les nationalités ?", a: "Pas nécessairement. Certains programmes acceptent les candidatures du monde entier ; d’autres imposent des conditions de nationalité, de résidence ou de région. Consultez les critères officiels de chaque programme." },
  { q: "Une bourse entièrement financée couvre-t-elle tous les frais ?", a: "Pas toujours. Vérifiez séparément les frais de scolarité, l’allocation de subsistance, le logement, le transport, l’assurance et les frais de visa." },
  { q: "Où déposer ma candidature ?", a: "La candidature se fait auprès de l’organisme officiel. Providia aide à découvrir les possibilités, comparer les critères et préparer un dossier ; la décision appartient au financeur." },
];
const commonEs = [
  { q: "¿Todas las becas aceptan cualquier nacionalidad?", a: "No necesariamente. Algunos programas aceptan solicitudes de todo el mundo; otros limitan la nacionalidad, la residencia o la región. Consulta siempre los requisitos oficiales de cada programa." },
  { q: "¿Una beca totalmente financiada cubre todos los gastos?", a: "No siempre. Comprueba por separado matrícula, manutención, alojamiento, transporte, seguro y visado." },
  { q: "¿Dónde se presenta la solicitud?", a: "La solicitud se presenta ante la entidad oficial. Providia ayuda a descubrir oportunidades, comparar requisitos y preparar la candidatura; la decisión corresponde al financiador." },
];
const commonPt = [
  { q: "Todas as bolsas aceitam qualquer nacionalidade?", a: "Não necessariamente. Alguns programas aceitam candidaturas de todo o mundo; outros limitam nacionalidade, residência ou região. Consulte sempre os critérios oficiais." },
  { q: "Uma bolsa totalmente financiada cobre todas as despesas?", a: "Nem sempre. Verifique separadamente propinas, subsídio de manutenção, alojamento, viagem, seguro e visto." },
  { q: "Onde devo enviar a candidatura?", a: "A candidatura é enviada à entidade oficial. A Providia ajuda a descobrir oportunidades, comparar critérios e preparar a candidatura; a decisão pertence ao financiador." },
];

export const LOCALIZED_HUBS: LocalizedHub[] = [
  { locale:"fr", section:"bourses", slug:"etudiants-internationaux", englishSlug:"international-students", kind:"topic", title:"Bourses pour étudiants internationaux", description:"Découvrez des bourses internationales et des financements d’études selon la nationalité, le pays d’accueil, le niveau et les conditions officielles.", intro:["Explorez les bourses destinées aux candidats internationaux. « International » ne signifie pas automatiquement « ouvert à toutes les nationalités » : chaque programme peut imposer des conditions de citoyenneté, de résidence ou de région.","Comparez le pays d’accueil, le niveau d’études, le domaine, les éléments financés et la date limite. Chaque fiche renvoie vers la source officielle du programme."], faqs:commonFr },
  { locale:"fr", section:"bourses", slug:"toutes-nationalites", englishSlug:"open-to-all-nationalities", kind:"topic", title:"Bourses ouvertes à toutes les nationalités", description:"Consultez les programmes dont les critères publiés autorisent les candidatures de toutes les nationalités, sous réserve des autres conditions.", intro:["Cette sélection est réservée aux programmes dont les critères officiels indiquent que toutes les nationalités peuvent candidater.","L’ouverture à toutes les nationalités ne supprime pas les conditions de niveau, d’âge, de résidence, d’expérience ou de domaine. Vérifiez chaque appel officiel avant de préparer votre dossier."], faqs:commonFr },
  { locale:"fr", section:"bourses", slug:"entierement-financees", englishSlug:"fully-funded", kind:"topic", title:"Bourses entièrement financées", description:"Comparez les bourses dont les conditions publiées prévoient une prise en charge complète, avec le détail des frais, allocations et autres avantages.", intro:["Une bourse entièrement financée peut couvrir les frais de scolarité et une allocation de subsistance ; certains programmes ajoutent le voyage, l’assurance ou le logement.","Providia distingue les éléments de financement lorsqu’ils sont précisés par l’organisme. Vérifiez les exclusions et les dépenses personnelles dans l’appel officiel."], faqs:commonFr },
  { locale:"fr", section:"bourses", slug:"financement-doctorat", englishSlug:"phd-funding", kind:"topic", title:"Financement de doctorat et bourses de PhD", description:"Trouvez des bourses doctorales, contrats de thèse, allocations et fellowships de recherche avec leurs conditions et sources officielles.", intro:["Explorez les financements pour les candidats au doctorat et les chercheurs : bourses de thèse, contrats doctoraux, allocations et fellowships.","Comparez le financement, le sujet de recherche, l’établissement d’accueil, les exigences du directeur de thèse et les règles de nationalité. Un contrat doctoral n’est pas toujours une bourse."], faqs:commonFr },
  { locale:"fr", section:"bourses", slug:"bourses-et-fellowships", englishSlug:"fellowships", kind:"taxonomy", title:"Fellowships et programmes de recherche", description:"Découvrez des fellowships, programmes de recherche et bourses de développement professionnel ouverts aux candidats admissibles.", intro:["Les fellowships peuvent financer une recherche, une résidence professionnelle, une formation spécialisée ou une expérience de leadership.","Les critères varient selon le stade de carrière, le domaine, le pays d’accueil, la durée et la nationalité. Consultez la source officielle avant de candidater."], faqs:commonFr },
  { locale:"fr", section:"bourses", slug:"subventions-recherche", englishSlug:"grants", kind:"taxonomy", title:"Subventions et financements de recherche", description:"Repérez des subventions de recherche, financements de projets et aides destinées aux chercheurs et équipes admissibles.", intro:["Cette rubrique rassemble des subventions et financements de recherche. Certains appels s’adressent à des chercheurs individuels ; d’autres exigent une université, un laboratoire ou une organisation comme porteur.","Vérifiez le pays éligible, le domaine, le stade de carrière, le montant, les dépenses autorisées et les conditions institutionnelles."], faqs:commonFr },
  { locale:"fr", section:"bourses", slug:"etudes-a-letranger", englishSlug:"study-abroad", kind:"topic", title:"Bourses pour étudier à l’étranger", description:"Comparez les bourses d’études à l’étranger selon le pays d’accueil, la nationalité, le niveau et les conditions officielles.", intro:["Explorez les financements pour les études transfrontalières dans différentes destinations. Certains programmes sont ouverts mondialement ; d’autres ciblent des nationalités ou régions précises.","Choisissez votre nationalité et votre destination dans le répertoire principal pour affiner les résultats. Les critères de chaque fiche restent déterminants."], faqs:commonFr },

  { locale:"es", section:"becas", slug:"estudiantes-internacionales", englishSlug:"international-students", kind:"topic", title:"Becas para estudiantes internacionales", description:"Encuentra becas internacionales y financiación de estudios según nacionalidad, país de destino, nivel académico y requisitos oficiales.", intro:["Explora becas destinadas a solicitantes internacionales. «Internacional» no significa necesariamente «abierta a todas las nacionalidades»: cada programa puede limitar ciudadanía, residencia o región.","Compara el país de destino, nivel, área de estudio, componentes de financiación y fecha límite. Cada ficha enlaza con la fuente oficial."], faqs:commonEs },
  { locale:"es", section:"becas", slug:"todas-las-nacionalidades", englishSlug:"open-to-all-nationalities", kind:"topic", title:"Becas abiertas a todas las nacionalidades", description:"Consulta programas cuyos requisitos publicados permiten solicitudes de cualquier nacionalidad, siempre que se cumplan las demás condiciones.", intro:["Esta selección incluye únicamente programas cuyos criterios oficiales indican que pueden solicitar personas de cualquier nacionalidad.","La apertura por nacionalidad no elimina los requisitos académicos, de edad, residencia, experiencia o área. Revisa la convocatoria oficial antes de preparar la solicitud."], faqs:commonEs },
  { locale:"es", section:"becas", slug:"totalmente-financiadas", englishSlug:"fully-funded", kind:"topic", title:"Becas totalmente financiadas", description:"Compara becas con cobertura completa según sus condiciones publicadas: matrícula, manutención, viajes, seguro y otros beneficios.", intro:["Una beca totalmente financiada puede cubrir la matrícula y una asignación de manutención; algunos programas también incluyen viaje, seguro o alojamiento.","Providia separa los componentes cuando la entidad los publica. Comprueba exclusiones y gastos personales en la convocatoria oficial."], faqs:commonEs },
  { locale:"es", section:"becas", slug:"financiacion-doctoral", englishSlug:"phd-funding", kind:"topic", title:"Financiación para doctorado y becas PhD", description:"Descubre becas doctorales, contratos de investigación, estipendios y programas de fellowship con requisitos y fuentes oficiales.", intro:["Explora financiación para futuros doctorandos e investigadores: becas de doctorado, contratos, estipendios y fellowships de investigación.","Compara financiación, tema, institución anfitriona, requisitos del supervisor y restricciones de nacionalidad. Un puesto doctoral financiado no siempre es una beca."], faqs:commonEs },
  { locale:"es", section:"becas", slug:"becas-y-fellowships", englishSlug:"fellowships", kind:"taxonomy", title:"Fellowships y programas de investigación", description:"Encuentra fellowships, programas de investigación y oportunidades de desarrollo profesional según sus requisitos oficiales.", intro:["Los fellowships pueden financiar investigación, estancias profesionales, formación especializada o programas de liderazgo.","Los requisitos dependen de la etapa profesional, el área, el país anfitrión, la duración y la nacionalidad. Consulta la fuente oficial antes de solicitar."], faqs:commonEs },
  { locale:"es", section:"becas", slug:"subvenciones-investigacion", englishSlug:"grants", kind:"taxonomy", title:"Subvenciones y financiación para investigación", description:"Explora subvenciones de investigación, financiación de proyectos y ayudas para investigadores y equipos que cumplan los requisitos.", intro:["Esta sección reúne subvenciones y financiación de investigación. Algunas convocatorias aceptan investigadores individuales; otras requieren una universidad, laboratorio u organización solicitante.","Comprueba país, disciplina, etapa profesional, importe, gastos permitidos y requisitos institucionales."], faqs:commonEs },
  { locale:"es", section:"becas", slug:"estudiar-en-el-extranjero", englishSlug:"study-abroad", kind:"topic", title:"Becas para estudiar en el extranjero", description:"Compara becas para estudiar fuera de tu país según destino, nacionalidad, nivel académico y requisitos oficiales.", intro:["Explora financiación para estudios internacionales en distintos destinos. Algunos programas aceptan solicitudes de todo el mundo; otros se limitan a determinadas nacionalidades o regiones.","Selecciona tu nacionalidad y destino en el directorio principal para acotar los resultados. Los requisitos de cada convocatoria son los que determinan la elegibilidad."], faqs:commonEs },

  { locale:"pt", section:"bolsas", slug:"estudantes-internacionais", englishSlug:"international-students", kind:"topic", title:"Bolsas para estudantes internacionais", description:"Encontre bolsas internacionais e financiamento de estudos por nacionalidade, país de destino, nível académico e requisitos oficiais.", intro:["Explore bolsas destinadas a candidatos internacionais. «Internacional» não significa necessariamente «aberta a todas as nacionalidades»: cada programa pode limitar cidadania, residência ou região.","Compare o destino, nível de estudo, área, componentes do financiamento e prazo. Cada página liga à fonte oficial do programa."], faqs:commonPt },
  { locale:"pt", section:"bolsas", slug:"todas-as-nacionalidades", englishSlug:"open-to-all-nationalities", kind:"topic", title:"Bolsas abertas a todas as nacionalidades", description:"Consulte programas cujas regras publicadas permitem candidaturas de qualquer nacionalidade, sujeitas aos restantes critérios.", intro:["Esta seleção inclui apenas programas cujas regras oficiais indicam que pessoas de qualquer nacionalidade podem candidatar-se.","A abertura por nacionalidade não elimina requisitos académicos, de idade, residência, experiência ou área. Confirme sempre o edital oficial."], faqs:commonPt },
  { locale:"pt", section:"bolsas", slug:"totalmente-financiadas", englishSlug:"fully-funded", kind:"topic", title:"Bolsas totalmente financiadas", description:"Compare bolsas com cobertura integral segundo as condições publicadas: propinas, manutenção, viagem, seguro e outros benefícios.", intro:["Uma bolsa totalmente financiada pode cobrir propinas e subsídio de manutenção; alguns programas também incluem viagem, seguro ou alojamento.","A Providia separa os componentes quando a entidade os informa. Verifique exclusões e despesas pessoais no edital oficial."], faqs:commonPt },
  { locale:"pt", section:"bolsas", slug:"financiamento-doutoral", englishSlug:"phd-funding", kind:"topic", title:"Financiamento para doutorado e bolsas de PhD", description:"Descubra bolsas de doutorado, posições de investigação financiadas, subsídios e fellowships com requisitos e fontes oficiais.", intro:["Explore financiamento para futuros doutorandos e investigadores: bolsas de doutorado, posições financiadas, subsídios e fellowships de investigação.","Compare o financiamento, tema, instituição anfitriã, requisitos do orientador e restrições de nacionalidade. Uma posição de doutorado financiada nem sempre é uma bolsa."], faqs:commonPt },
  { locale:"pt", section:"bolsas", slug:"bolsas-e-fellowships", englishSlug:"fellowships", kind:"taxonomy", title:"Fellowships e programas de investigação", description:"Encontre fellowships, programas de investigação e oportunidades de desenvolvimento profissional com requisitos oficiais.", intro:["Fellowships podem financiar investigação, residências profissionais, formação especializada ou programas de liderança.","Os critérios variam conforme a etapa profissional, área, país anfitrião, duração e nacionalidade. Consulte a fonte oficial antes de candidatar-se."], faqs:commonPt },
  { locale:"pt", section:"bolsas", slug:"auxilios-pesquisa", englishSlug:"grants", kind:"taxonomy", title:"Subsídios e financiamento para pesquisa", description:"Explore subsídios de pesquisa, financiamento de projetos e apoios para investigadores e equipas elegíveis.", intro:["Esta secção reúne subsídios e financiamento de pesquisa. Alguns editais aceitam investigadores individuais; outros exigem uma universidade, laboratório ou organização como proponente.","Verifique país, área, etapa profissional, valor, despesas permitidas e requisitos institucionais."], faqs:commonPt },
  { locale:"pt", section:"bolsas", slug:"estudar-no-exterior", englishSlug:"study-abroad", kind:"topic", title:"Bolsas para estudar no exterior", description:"Compare bolsas para estudar noutros países por destino, nacionalidade, nível académico e requisitos oficiais.", intro:["Explore financiamento para estudos internacionais em diferentes destinos. Alguns programas aceitam candidaturas de todo o mundo; outros limitam-se a nacionalidades ou regiões específicas.","Escolha a sua nacionalidade e o destino no diretório principal para filtrar oportunidades. Os critérios de cada edital determinam a elegibilidade."], faqs:commonPt },
];

export function localizedHub(locale: string, section: string, slug: string): LocalizedHub | undefined {
  return LOCALIZED_HUBS.find((hub) => hub.locale === locale && hub.section === section && hub.slug === slug);
}

export function localizedHubForEnglish(englishSlug: string, locale: ProvidiaLocale): LocalizedHub | undefined {
  return LOCALIZED_HUBS.find((hub) => hub.locale === locale && hub.englishSlug === englishSlug);
}

export function localizedAlternates(englishSlug: string, siteUrl: string) {
  const fr = localizedHubForEnglish(englishSlug, "fr");
  const es = localizedHubForEnglish(englishSlug, "es");
  const pt = localizedHubForEnglish(englishSlug, "pt");
  const englishPath = ["fellowships", "grants"].includes(englishSlug) ? "/" + englishSlug : "/scholarships/for/" + englishSlug;
  return {
    en: siteUrl + englishPath,
    "x-default": siteUrl + englishPath,
    ...(fr ? { fr: siteUrl + "/fr/" + fr.section + "/" + fr.slug } : {}),
    ...(es ? { es: siteUrl + "/es/" + es.section + "/" + es.slug } : {}),
    ...(pt ? { pt: siteUrl + "/pt/" + pt.section + "/" + pt.slug } : {}),
  };
}

export const LOCALIZED_HUB_UI = {
  fr: {
    filterLabel: "Filtrer par niveau",
    levels: { secondary: "Secondaire", undergraduate: "Licence", postgraduate: "Master et doctorat" },
    soonTitle: "Échéances cette semaine",
    laterTitle: "Échéances à venir",
    openTitle: "Opportunités ouvertes",
    emptyTitle: "Aucune opportunité ouverte pour le moment",
    emptyLevelTitle: "Aucune offre de niveau {level} pour {country} pour le moment",
    emptyBody: "Aucun résultat ne correspond aux filtres. Essayez un autre niveau ou consultez toutes les bourses.",
    showAll: "Afficher tous les niveaux",
    browseAll: "Voir toutes les bourses",
    offline: "Vous êtes hors ligne. Les informations peuvent ne pas être à jour.",
    trustText: "Les offres présentant des signes d’arnaque sont exclues.",
    checkLabel: "Vérifier une bourse",
  },
  es: {
    filterLabel: "Filtrar por nivel",
    levels: { secondary: "Secundaria", undergraduate: "Grado", postgraduate: "Posgrado" },
    soonTitle: "Convocatorias que cierran esta semana",
    laterTitle: "Próximas fechas límite",
    openTitle: "Oportunidades abiertas",
    emptyTitle: "No hay oportunidades abiertas en este momento",
    emptyLevelTitle: "No hay oportunidades de nivel {level} para {country} en este momento",
    emptyBody: "Ningún resultado coincide con los filtros. Prueba otro nivel o consulta todas las becas.",
    showAll: "Mostrar todos los niveles",
    browseAll: "Ver todas las becas",
    offline: "Estás sin conexión. La información puede no estar actualizada.",
    trustText: "Se excluyen las convocatorias con señales de posible fraude.",
    checkLabel: "Verificar una beca",
  },
  pt: {
    filterLabel: "Filtrar por nível",
    levels: { secondary: "Ensino secundário", undergraduate: "Graduação", postgraduate: "Pós-graduação" },
    soonTitle: "Prazos que terminam esta semana",
    laterTitle: "Próximos prazos",
    openTitle: "Oportunidades abertas",
    emptyTitle: "Não há oportunidades abertas neste momento",
    emptyLevelTitle: "Não há oportunidades de nível {level} para {country} neste momento",
    emptyBody: "Nenhum resultado corresponde aos filtros. Experimente outro nível ou consulte todas as bolsas.",
    showAll: "Mostrar todos os níveis",
    browseAll: "Ver todas as bolsas",
    offline: "Está sem ligação. As informações podem não estar atualizadas.",
    trustText: "Oportunidades com sinais de fraude são excluídas.",
    checkLabel: "Verificar uma bolsa",
  },
} as const;

export function localizedHubUi(locale: ProvidiaLocale) {
  return LOCALIZED_HUB_UI[locale];
}
