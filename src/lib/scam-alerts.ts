export interface ScamScenario {
  slug: string;
  title: string;
  badge: string;
  severity: 'critic' | 'ridicat' | 'mediu';
  channels: string[];
  summary: string;
  howItWorks: string;
  realExampleQuote: string;
  realExampleSource: string;
  redFlags: string[];
  whatToDo: string[];
  matchKeywords: string[]; // used to link live reported DB numbers dynamically
}

export const SCAM_SCENARIOS: ScamScenario[] = [
  {
    slug: 'metoda-politistul-procura',
    title: 'Metoda „Polițistul / Procură bancară falsă”',
    badge: 'Risc critic',
    severity: 'critic',
    channels: ['Apel telefonic', 'WhatsApp'],
    summary:
      'Apelantul pretinde că este inspector de poliție sau ofițer BNR și susține că cineva ar fi încercat să scoată un credit pe numele tău cu o procură falsă.',
    howItWorks:
      'Escrocii creează panică și îți cer să „cooperezi confidențial” într-o anchetă: fie să scoți banii din cont și să îi depui într-un „cont sigur” / ATM crypto, fie să instalezi o aplicație de acces la distanță (AnyDesk) pe telefon.',
    realExampleQuote:
      '„Bună ziua, inspector [Nume] de la Poliția Capitalei / BNR. Cineva s-a prezentat la bancă cu o procură falsă pe numele dvs. pentru un credit de 45.000 lei. Nu spuneți nimănui, ancheta este confidențială — trebuie să transferați economiile într-un cont securizat BNR.”',
    realExampleSource: 'Tipar real semnalat de DNSC & Poliția Română (2025–2026)',
    redFlags: [
      'Îți interzic să spui familiei sau angajaților băncii motivul retragerii („e anchetă secretă”).',
      'Trimit legitimații false de Poliție sau documente cu antet BNR pe WhatsApp.',
      'Îți cer date de card, coduri SMS/OTP sau transfer către un „cont de siguranță”.',
    ],
    whatToDo: [
      'Închide imediat apelul — Poliția Română și BNR nu cer NICIODATĂ transferuri de bani sau instalarea de aplicații prin telefon.',
      'Verifică numărul pe CineMaSunat și raportează-l ca „Țeapă” pentru a-i proteja pe ceilalți.',
      'Dacă ai oferit date bancare, blochează cardul din aplicația băncii și sună imediat la bancă + 1911 (DNSC).',
    ],
    matchKeywords: ['polițist', 'politist', 'inspector', 'procură', 'procura', 'poliție', 'politie'],
  },
  {
    slug: 'fals-banca-investitii',
    title: 'Falsă Bancă (BT / BT Pay / Revolut / ING) & Investiții Crypto',
    badge: 'Risc critic',
    severity: 'critic',
    channels: ['Apel telefonic', 'SMS', 'Reclame social media'],
    summary:
      'Apelanți care pretind că sună din partea băncii tale (BT, BCR, ING, Revolut) despre o „tranzacție suspectă”, un „credit aprobat” sau o „oportunitate de investiții BT Pay / Hidroelectrica”.',
    howItWorks:
      'Sub pretextul anulării unei plăți false sau al retragerii unui presupus profit din investiții, îți cer codul 3D Secure primit prin SMS, poze cu cardul/buletinul sau instalarea AnyDesk / TeamViewer.',
    realExampleQuote:
      '„Bună ziua, de la departamentul antifraudă BT / BCR / Revolut. Am detectat o plată suspectă de 3.400 lei pe contul dvs. Pentru a o anula imediat, dictați-mi codul de 6 cifre primit acum pe SMS sau mutați soldul în contul securizat.”',
    realExampleSource: 'Scenariu activ de vishing & spoofing semnalat de DNSC',
    redFlags: [
      'Folosesc spoofing (uneori numărul pare românesc sau chiar asemănător cu al băncii).',
      'Cer coduri primite prin SMS sau aprobarea unei notificări în aplicația bancară.',
      'Promit câștiguri rapide din acțiuni „Hidroelectrica / Romgaz / BT Pay”.',
    ],
    whatToDo: [
      'Nu confirma niciodată notificări bancare și nu dicta coduri SMS primite pe telefon.',
      'Închide și apelează tu numărul oficial de pe spatele cardului (sau din directorul nostru de numere oficiale).',
      'Sesizează imediat banca și DNSC (1911) dacă ai introdus date pe un site fals.',
    ],
    matchKeywords: ['bt pay', 'revolut', 'bancă', 'banca', 'investiții', 'investitii', 'cnp', 'fals ifn', 'fake ifn'],
  },
  {
    slug: 'fals-anaf-antifrauda',
    title: 'Fals ANAF / Direcția de Antifraudă Fiscală',
    badge: 'Risc critic',
    severity: 'critic',
    channels: ['Apel telefonic', 'SMS', 'Email'],
    summary:
      'Apeluri sau mesaje de intimidare în care apelantul pretinde că sună de la ANAF / Antifraudă pentru o presupusă datorie urgentă, poprire sau control.',
    howItWorks:
      'Profită de teama de amenzi și cer „verificarea datelor personale” (CNP, IBAN, cont SPV) sau plata imediată pe un link fals care imită portalul instituției (ANAF, Ghișeul.ro sau TPARK).',
    realExampleQuote:
      '„ANAF RO / Ghișeul.ro: Aveți dreptul la o rambursare de taxe de 1.240 RON (sau aveți o amendă de viteză / parcare neachitată). Accesați link-ul în 24h și introduceți CNP și datele cardului pentru procesare.”',
    realExampleSource: 'Campanie smishing/vishing semnalată de DNSC (ANAF / Ghișeul.ro / TPARK)',
    redFlags: [
      'Apel de pe un număr mobil obișnuit (07xx) pretinzând că este de la Antifraudă.',
      'Amenințări cu blocarea imediată a conturilor „în 30 de minute” dacă nu plătești online.',
      'Solicitare de date bancare sau parole SPV prin telefon.',
    ],
    whatToDo: [
      'Nu divulga CNP, date bancare sau credențiale SPV.',
      'Verifică situația fiscală exclusiv în contul tău oficial SPV (Spațiul Privat Virtual) sau la call-center ANAF (031 403 9160).',
    ],
    matchKeywords: ['anaf', 'antifraudă', 'antifrauda', 'fiscală', 'fiscala'],
  },
  {
    slug: 'fals-curier-colet-blocat',
    title: 'SMS / Apel fals Curier (Poșta Română, FAN Courier, Sameday)',
    badge: 'Foarte activ',
    severity: 'ridicat',
    channels: ['SMS', 'Apel telefonic', 'RCS'],
    summary:
      'Mesaje de tip „Coletul tău nu a putut fi livrat din cauza adresei incomplete. Actualizează adresa aici și plătește taxa de 9–12 lei”.',
    howItWorks:
      'Link-ul duce către o clonă identică a site-ului Poștei Române, FAN Courier (FANBOX) sau Sameday, găzduită pe un domeniu dubios. Când introduci cardul și codul OTP pentru „taxa mică”, atacatorii preiau live codul și autorizează plăți mari.',
    realExampleQuote:
      '„FANBOX / Poșta Română: Aveți un colet la numărul dvs. care nu a putut fi livrat din cauza adresei incomplete. Alegeți un locker și achitați taxa de reprogramare de 11,50 lei pe link-ul atașat.”',
    realExampleSource: 'Campanie activă de smishing raportată de DNSC (FANBOX / DHL / Poșta Română)',
    redFlags: [
      'Domeniul din link NU este domeniul oficial al curierului.',
      'Mesajul vine de la un număr mobil necunoscut sau cu prefix străin (+44, +31, +62).',
      'Nu există niciun cod AWB valid sau îți cere codul CVV/SMS pentru o „taxă simbolică”.',
    ],
    whatToDo: [
      'Verifică textul sau link-ul în Verificatorul nostru de SMS/Link-uri (/verifica-sms) înainte să dai click.',
      'Nu introduce datele cardului — curierii reali încasează rambursul la livrare sau pe platforme oficiale cunoscute.',
    ],
    matchKeywords: ['colet', 'curier', 'livrări', 'livrari', 'phishing', 'robocall'],
  },
  {
    slug: 'fals-operator-telecom',
    title: 'Fals Vodafone / Orange („Telefon gratuit / Reînnoire abonament”)',
    badge: 'Activ',
    severity: 'ridicat',
    channels: ['Apel telefonic'],
    summary:
      'Apelantul se prezintă drept consultant Vodafone sau Orange, cunoaște parțial datele tale și insistă cu un „telefon gratuit” sau reducere mare la abonament.',
    howItWorks:
      'Încearcă să obțină date personale sau codul SMS pentru „prelungirea contractului / semnătură electronică”. În varianta avansată „Dublu Apel” (semnalată de DNSC), la câteva minute sună un al doilea escroc pretinzând că este de la DNSC cu „cod de angajat și parolă a convorbirii” ca să îți ceară datele bancare și poza buletinului!',
    realExampleQuote:
      'Apel 1: „De la Vodafone/Orange, vă oferim telefon gratuit la reînnoire, dictați codul SMS.” → Apel 2: „De la DNSC, tocmai ați fost victima unei fraude! Notați numărul meu de legitimație și trimiteți poza CI + soldul bancar pentru securizare.”',
    realExampleSource: 'Avertizare oficială DNSC – Scenariul „Dublu Apel” (Operator + Fals DNSC)',
    redFlags: [
      'Insistență neobișnuită și grabă („oferta expiră acum în apel”).',
      'Emailuri de confirmare trimise de pe adrese dubioase, nu de pe domeniul oficial al operatorului.',
      'Solicitarea codurilor primite prin SMS sau a pozei cu buletinul pe WhatsApp.',
    ],
    whatToDo: [
      'Închide și sună direct la serviciul oficial clienți (300 Orange / *222 Vodafone / 031 400 4414 Digi) pentru a verifica dacă există cu adevărat o ofertă pe contul tău.',
    ],
    matchKeywords: ['vodafone', 'orange', 'abonament', 'telefon gratuit', 'telesales'],
  },
  {
    slug: 'fals-furnizor-energie',
    title: 'Telemarketing agresiv în numele furnizorilor de energie (E.ON / PPC)',
    badge: 'Frecvent',
    severity: 'mediu',
    channels: ['Apel telefonic'],
    summary:
      'Apeluri insistente de la call-center-uri care pretind că sună din partea E.ON sau PPC (fost Enel) pentru „mentenanță obligatorie la centrală” sau „schimbare urgentă de contract”.',
    howItWorks:
      'Folosesc formulări alarmiste ca să pară o obligație legală și te determină să accepți verbal un abonament lunar suplimentar (25–50 lei/lună) sau schimbarea furnizorului, chiar dacă nu ești clientul lor.',
    realExampleQuote:
      '„Sunăm din partea E.ON / PPC: aveți nevoie urgentă de pachetul obligatoriu de mentenanță și asigurare pentru centrala termică la doar 26 lei/lună. Confirmați verbal acordul acum în apel!”',
    realExampleSource: 'Raportări repetate ale comunității din România (numere VoIP 037x)',
    redFlags: [
      'Ton insistent sau agresiv când refuzi ori pui întrebări despre firma exactă care sună.',
      'Pretind că serviciul de mentenanță este „obligatoriu prin lege”.',
      'Nu pot preciza codul tău real de client sau adresa locului de consum.',
    ],
    whatToDo: [
      'Nu da acordul verbal („Da, accept”) dacă nu ai primit contractul scris pe email și nu l-ai verificat.',
      'Poți depune sesizare GDPR (ANSPDCP) dacă primești apeluri comerciale repetate fără consimțământ.',
    ],
    matchKeywords: ['e.on', 'ppc', 'enel', 'centrala', 'energie', 'telemarketing'],
  },
  {
    slug: 'whatsapp-voteaza-copilul',
    title: 'Metoda WhatsApp „Votează-mi copilul în concurs” (Preluare cont)',
    badge: 'Viral în România',
    severity: 'critic',
    channels: ['WhatsApp'],
    summary:
      'Primești un mesaj chiar de la un prieten (al cărui cont a fost deja spart): „Bună! Te rog votează-o pe nepoata/fiica mea la concursul de dans/desen, mai are nevoie de 2 voturi!”.',
    howItWorks:
      'Link-ul deschide o pagină falsă care îți cere numărul de telefon și apoi îți arată un cod de 8 caractere pe care te pune să îl introduci în WhatsApp („Conectează un dispozitiv”). În secunda aceea, atacatorul îți preia contul și cere bani împrumut (1.500–3.000 lei) tuturor contactelor tale.',
    realExampleQuote:
      '„Bună! Vă rog să o votați pe Adeline în acest sondaj de dans, este fiica prietenei mele și are nevoie de o bursă!” → (după preluarea contului): „Poți să-mi împrumuți 1.800 lei pe Revolut/card, ți-i dau mâine?”',
    realExampleSource: 'Campanie virală WhatsApp documentată de DNSC & băncile din România',
    redFlags: [
      'Pagina de „vot” îți cere numărul de telefon și un cod de asociere WhatsApp.',
      'Ulterior, prietenul „cere urgent 2.000 lei împrumut pe Revolut/IBAN până mâine”.',
    ],
    whatToDo: [
      'Nu introduce NICIODATĂ coduri de conectare WhatsApp venite de pe site-uri externe.',
      'Dacă ai făcut-o deja: intră imediat în WhatsApp → Setări → Dispozitive conectate și deconectează dispozitivul necunoscut, apoi activează Verificarea în doi pași (PIN).',
    ],
    matchKeywords: ['whatsapp', 'mesaje insistente'],
  },
  {
    slug: 'apeluri-wangiri-strainatate',
    title: 'Apeluri scurte din străinătate („Ping Call / Wangiri”)',
    badge: 'Atenție costuri',
    severity: 'mediu',
    channels: ['Apel telefonic'],
    summary:
      'Telefonul sună o singură dată de pe un număr necunoscut din străinătate (+216, +234, +252, +375, +44, +31) și se închide imediat, ca să te facă să suni înapoi din curiozitate.',
    howItWorks:
      'Dacă suni înapoi pe rețeaua GSM, apelul este rutat către numere internaționale cu suprataxă. Pe WhatsApp, prefixe precum +62 (Indonezia), +91 (India), +44 (UK) sau +31 (Olanda) sunt folosite pentru „joburi remote cu like-uri pe YouTube/TikTok” (task scam).',
    realExampleQuote:
      'Apel pierdut 1 secundă de pe +216 20... (Tunisia) SAU mesaj WhatsApp de pe +62 8...: „Bună, suntem de la HR, oferim 300–800 RON/zi lucrând de acasă, dând like la clipuri YouTube/TikTok.”',
    realExampleSource: 'Semnalări frecvente în România (Wangiri GSM & Task Scam WhatsApp)',
    redFlags: [
      'Apel extrem de scurt (1–2 secunde) de la o țară din afara UE unde nu ai rude sau afaceri.',
      'Mai multe apeluri pierdute de la numere diferite cu același prefix internațional.',
    ],
    whatToDo: [
      'Nu apela niciodată înapoi numere necunoscute din străinătate.',
      'Verifică țara și riscul Wangiri în Verificatorul nostru de Prefixe Internaționale (/prefixe-internationale).',
    ],
    matchKeywords: ['flash', 'silențios', 'silentios', 'sună și se închide'],
  },
];
