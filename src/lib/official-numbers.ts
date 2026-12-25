export type OfficialCategory =
  | 'Urgențe & Instituții'
  | 'Bănci'
  | 'Curieri'
  | 'Telecom'
  | 'Energie & Gaze'
  | 'Sănătate & Transport';

export interface OfficialNumberEntry {
  name: string;
  category: OfficialCategory;
  displayPhone: string;
  canonicalPhone: string; // canonical for /numar/:phone
  shortCode?: string;
  hours: string;
  description: string;
  antiSpoofTip: string;
}

export const OFFICIAL_CATEGORIES: OfficialCategory[] = [
  'Urgențe & Instituții',
  'Bănci',
  'Curieri',
  'Telecom',
  'Energie & Gaze',
  'Sănătate & Transport',
];

export const OFFICIAL_NUMBERS: OfficialNumberEntry[] = [
  // Urgențe & Instituții
  {
    name: 'Serviciul Național Unic de Urgență',
    category: 'Urgențe & Instituții',
    displayPhone: '112',
    canonicalPhone: '112',
    hours: '24/7 (Apel gratuit)',
    description: 'Urgențe medicale, Poliție, Pompieri, SMURD, Jandarmerie.',
    antiSpoofTip: 'Apelul la 112 este exclusiv pentru urgențe reale. Poliția nu cere niciodată transferuri bancare sau coduri SMS prin telefon.',
  },
  {
    name: 'DNSC – Raportare Incidente Cibernetice & Fraude Online',
    category: 'Urgențe & Instituții',
    displayPhone: '1911',
    canonicalPhone: '1911',
    hours: '24/7',
    description: 'Directoratul Național de Securitate Cibernetică — linie națională pentru raportarea fraudelor online, phishing-ului și compromiterii conturilor.',
    antiSpoofTip: 'Sună tu la 1911 dacă ai fost victima unui atac de phishing, a unui link fals sau a preluării contului de WhatsApp.',
  },
  {
    name: 'ANPC – Protecția Consumatorilor (Telefonul Consumatorului)',
    category: 'Urgențe & Instituții',
    displayPhone: '021 9551',
    canonicalPhone: '0219551',
    hours: 'L–V 08:00–16:00',
    description: 'Informații și îndrumare pentru sesizări și reclamații ale consumatorilor din România.',
    antiSpoofTip: 'Reclamațiile oficiale ANPC se depun prin formularul online al instituției, niciodată contra cost prin telefon.',
  },
  {
    name: 'ANAF – Asistență Contribuabili (Call-Center)',
    category: 'Urgențe & Instituții',
    displayPhone: '031 403 9160',
    canonicalPhone: '0314039160',
    hours: 'L–J 08:30–16:30, V 08:30–14:00',
    description: 'Centrul de asistență telefonică al Agenției Naționale de Administrare Fiscală.',
    antiSpoofTip: 'ANAF nu solicită date de card, coduri OTP sau instalarea de aplicații (AnyDesk) prin telefon ori SMS.',
  },
  {
    name: 'Poliția de Frontieră Română – Dispecerat Informare',
    category: 'Urgențe & Instituții',
    displayPhone: '021 9590',
    canonicalPhone: '0219590',
    hours: '24/7 (Non-Stop)',
    description: 'Număr unic oficial de informare și sesizări privind trecerea frontierei și timpii de așteptare în vamă.',
    antiSpoofTip: 'Apelabil din orice rețea națională sau din străinătate; nu solicită plăți sau date de card.',
  },
  {
    name: 'Telefonul Copilului (Linie Europeană Gratuită)',
    category: 'Urgențe & Instituții',
    displayPhone: '116 111',
    canonicalPhone: '116111',
    hours: 'L–D 08:00–20:00 (Gratuit)',
    description: 'Asistență și consiliere gratuită pentru copii și părinți.',
    antiSpoofTip: 'Apel gratuit din toate rețelele naționale de telefonie fixă și mobilă.',
  },

  // Bănci
  {
    name: 'Banca Transilvania (BT) – Contact Center',
    category: 'Bănci',
    displayPhone: '0264 308 028',
    canonicalPhone: '0264308028',
    shortCode: '*8028',
    hours: '24/7',
    description: 'Relații clienți, blocare carduri, suport BT Pay și urgențe bancare.',
    antiSpoofTip: 'Atenție la escrocheriile „investiții BT Pay”: BT nu cere coduri SMS, PIN-ul cardului sau instalarea AnyDesk.',
  },
  {
    name: 'BCR – InfoBCR',
    category: 'Bănci',
    displayPhone: '021 407 4200',
    canonicalPhone: '0214074200',
    shortCode: '*2227',
    hours: '24/7',
    description: 'Suport clienți BCR, blocare carduri și asistență George.',
    antiSpoofTip: 'Dacă primești un apel suspect că „s-a aprobat un credit pe numele tău”, închide și sună tu pe numărul de pe spatele cardului.',
  },
  {
    name: 'ING Bank România – Relații Clienți',
    category: 'Bănci',
    displayPhone: '031 406 2464',
    canonicalPhone: '0314062464',
    shortCode: '*2464',
    hours: '24/7 (urgențe carduri)',
    description: 'Asistență Home’Bank, blocare carduri și raportare fraude.',
    antiSpoofTip: 'ING nu trimite link-uri prin SMS pentru „reactualizarea contului” și nu cere autorizarea de plăți prin telefon.',
  },
  {
    name: 'Raiffeisen Bank România – Call Center',
    category: 'Bănci',
    displayPhone: '021 306 3002',
    canonicalPhone: '0213063002',
    shortCode: '*2000',
    hours: '24/7 (urgențe carduri)',
    description: 'Relații clienți persoane fizice și blocare carduri pierdute/furate.',
    antiSpoofTip: 'Verifică întotdeauna notificările direct din aplicația bancară, nu din link-uri primite prin SMS.',
  },
  {
    name: 'CEC Bank – Relații Clienți',
    category: 'Bănci',
    displayPhone: '0800 800 848',
    canonicalPhone: '0800800848',
    hours: '24/7 (TelVerde gratuit)',
    description: 'Informații conturi, carduri și asistență clienți CEC Bank.',
    antiSpoofTip: 'Nu comunica niciodată codul CVV sau codul 3D Secure primit prin SMS.',
  },
  {
    name: 'BRD – MyBRD Contact',
    category: 'Bănci',
    displayPhone: '021 302 6161',
    canonicalPhone: '0213026161',
    shortCode: '*22622 (*BANCA)',
    hours: '24/7 (urgențe carduri)',
    description: 'Relații clienți BRD Groupe Société Générale, asistență YOU BRD și blocare carduri.',
    antiSpoofTip: 'Există și TelVerde 0800 803 803. Nu comunica niciodată codurile OTP sau datele de pe card prin telefon.',
  },
  {
    name: 'UniCredit Bank România – Info Center',
    category: 'Bănci',
    displayPhone: '021 200 2020',
    canonicalPhone: '0212002020',
    shortCode: '*2020',
    hours: '24/7',
    description: 'Call Center oficial UniCredit Bank pentru informații conturi, Mobile Banking și blocare carduri.',
    antiSpoofTip: 'Banca nu îți va cere niciodată să transferi banii într-un „cont de siguranță” sau să instalezi AnyDesk.',
  },
  {
    name: 'Salt Bank – Care Center',
    category: 'Bănci',
    displayPhone: '0373 811 913',
    canonicalPhone: '0373811913',
    shortCode: '*7258 (*SALT)',
    hours: '24/7',
    description: 'Centrul oficial de relații clienți al băncii digitale Salt Bank.',
    antiSpoofTip: 'Folosește chat-ul din aplicație sau apelează tu numărul oficial dacă primești apeluri suspecte.',
  },

  // Curieri
  {
    name: 'FAN Courier – Relații Clienți',
    category: 'Curieri',
    displayPhone: '021 9336',
    canonicalPhone: '0219336',
    hours: 'L–V 08:00–19:00, S 08:30–14:00',
    description: 'Informații AWB, programare ridicări și suport livrări FAN Courier.',
    antiSpoofTip: 'FAN Courier nu cere plata unor „taxe de adresă greșită” pe site-uri dubioase (.xyz/.top) primite prin SMS.',
  },
  {
    name: 'Sameday Courier – Suport Clienți',
    category: 'Curieri',
    displayPhone: '021 637 0660',
    canonicalPhone: '0216370660',
    hours: 'L–V 09:00–18:00',
    description: 'Asistență livrări la domiciliu și easybox Sameday.',
    antiSpoofTip: 'Verifică statusul coletului doar introducând AWB-ul direct în aplicația sau site-ul oficial Sameday.',
  },
  {
    name: 'Cargus – Contact Center',
    category: 'Curieri',
    displayPhone: '021 9330',
    canonicalPhone: '0219330',
    hours: 'L–V 08:00–18:00',
    description: 'Suport livrări, redirecționări Ship & Go și comenzi Cargus.',
    antiSpoofTip: 'Nu introduce datele cardului pe link-uri scurte primite de la numere mobile necunoscute.',
  },
  {
    name: 'DPD România – Relații Clienți',
    category: 'Curieri',
    displayPhone: '031 824 9090',
    canonicalPhone: '0318249090',
    hours: 'L–V 08:30–17:30',
    description: 'Informații expedieri naționale și internaționale DPD România.',
    antiSpoofTip: 'Curierii reali nu cer niciodată datele cardului tău bancar prin SMS sau WhatsApp.',
  },
  {
    name: 'Poșta Română – InfoClient',
    category: 'Curieri',
    displayPhone: '021 9393',
    canonicalPhone: '0219393',
    hours: 'L–V 08:00–20:00',
    description: 'Informații colete, trimiteri poștale și oficii Poșta Română.',
    antiSpoofTip: 'SMS-urile cu „Coletul tău este blocat în depozit, plătește 12 lei” sunt țepe clasice de phishing!',
  },

  // Telecom
  {
    name: 'Orange România – Serviciul Clienți',
    category: 'Telecom',
    displayPhone: '0374 300 300',
    canonicalPhone: '0374300300',
    shortCode: '300',
    hours: '24/7 (IVR) / program operatori',
    description: 'Suport abonamente, PrePay, internet fix și televiziune Orange.',
    antiSpoofTip: 'Atenție la apelanții falși care promit „telefon gratuit” și cer date personale sau coduri trimise pe SMS.',
  },
  {
    name: 'Vodafone România – Relații Clienți',
    category: 'Telecom',
    displayPhone: '0372 022 222',
    canonicalPhone: '0372022222',
    shortCode: '*222',
    hours: '24/7 (asistent) / program operatori',
    description: 'Asistență clienți mobil, internet și TV Vodafone România.',
    antiSpoofTip: 'Nu accepta reînnoiri de abonament de la numere suspecte fără a verifica oferta în aplicația My Vodafone.',
  },
  {
    name: 'Digi (RCS & RDS) – Relații Clienți',
    category: 'Telecom',
    displayPhone: '031 400 4414',
    canonicalPhone: '0314004414',
    hours: '24/7',
    description: 'Suport tehnic, deranjamente și informații comerciale Digi România.',
    antiSpoofTip: 'Digi nu cere datele cardului bancar prin telefon pentru „reactivarea serviciului”.',
  },

  // Energie & Gaze
  {
    name: 'PPC Energie (fost Enel) – Call Center',
    category: 'Energie & Gaze',
    displayPhone: '021 9977',
    canonicalPhone: '0219977',
    hours: 'L–V 08:00–20:00',
    description: 'Informații facturi, contracte și index autocitit PPC Energie.',
    antiSpoofTip: 'Verifică identitatea agenților de vânzări care sună agresiv cu „schimbare obligatorie de contract”.',
  },
  {
    name: 'E.ON Energie România – Relații Clienți',
    category: 'Energie & Gaze',
    displayPhone: '0265 200 366',
    canonicalPhone: '0265200366',
    hours: 'L–V 08:00–20:00',
    description: 'Suport clienți gaze naturale și energie electrică E.ON.',
    antiSpoofTip: 'Există campanii agresive de telemarketing în numele E.ON pentru „asigurare/mentenanță centrală” — nu ești obligat să accepți prin telefon.',
  },
  {
    name: 'ENGIE România – Call Center Clienți',
    category: 'Energie & Gaze',
    displayPhone: '021 9366',
    canonicalPhone: '0219366',
    hours: 'L–V 08:30–19:00',
    description: 'Asistență clienți gaze, electricitate și servicii tehnice ENGIE.',
    antiSpoofTip: 'Pentru urgențe de gaze (miros de gaz), apelează imediat Dispeceratul Urgențe Gaze Distrigaz: 021 9281.',
  },
  {
    name: 'Electrica Furnizare – TelVerde',
    category: 'Energie & Gaze',
    displayPhone: '0800 800 048',
    canonicalPhone: '0800800048',
    hours: 'L–V 08:00–20:00 (Gratuit)',
    description: 'Informații clienți, index și facturare Electrica Furnizare.',
    antiSpoofTip: 'Facturile oficiale se verifică exclusiv în contul MyElectrica, nu din link-uri suspecte.',
  },
  {
    name: 'Distrigaz Sud Rețele – Urgențe Gaze (Non-Stop)',
    category: 'Energie & Gaze',
    displayPhone: '021 9281',
    canonicalPhone: '0219281',
    shortCode: '0800 877 778 (Gratuit)',
    hours: '24/7 (Non-Stop)',
    description: 'Dispecerat oficial de urgență pentru sesizarea scurgerilor de gaze naturale și avarii rețea.',
    antiSpoofTip: 'Pentru informații comerciale Distrigaz Sud există numărul 021 9376 (L–V 08:30–20:00).',
  },

  // Sănătate & Transport
  {
    name: 'Regina Maria – Rețeaua Privată de Sănătate',
    category: 'Sănătate & Transport',
    displayPhone: '021 9268',
    canonicalPhone: '0219268',
    hours: 'L–V 07:30–21:00, S 08:00–16:00',
    description: 'Contact Center oficial pentru programări clinici, analize medicale și abonamente Regina Maria.',
    antiSpoofTip: 'Plățile și programările se gestionează în aplicația oficială Contul Meu, nu prin link-uri SMS dubioase.',
  },
  {
    name: 'MedLife – Call Center Programări',
    category: 'Sănătate & Transport',
    displayPhone: '021 9646',
    canonicalPhone: '0219646',
    hours: 'L–V 07:30–21:00, S 08:00–16:00',
    description: 'Număr unic național de programări pentru clinicile și spitalele MedLife (din străinătate: 021 408 4000).',
    antiSpoofTip: 'Confirmările legitime de programare nu solicită coduri bancare sau date de card prin SMS.',
  },
  {
    name: 'CFR Călători – Informații Mersul Trenurilor',
    category: 'Sănătate & Transport',
    displayPhone: '021 9521',
    canonicalPhone: '0219521',
    shortCode: '0800 884 444 (TelVerde)',
    hours: 'Zilnic 08:00–20:00',
    description: 'Informații oficiale despre traficul feroviar, mersul trenurilor interne și relații cu publicul CFR Călători.',
    antiSpoofTip: 'Biletele online se cumpără exclusiv de pe site-ul sau aplicația oficială CFR Călători.',
  },
];
