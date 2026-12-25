import { languages } from "./languages.js";

const translatedMeta = {
  // --- Languages with BOTH Phonemic and Phonetic ---
  Latin:
    "Online Latin to IPA phonemic/phonetic transcription generator and macronizer. Automatically add macrons and generate phonetic transcription.",
  German:
    "Online-Übersetzer und Generator für deutsche IPA-Transkription. Konvertiert Text in phonetische Lautschrift (phonemisch/phonetisch).",
  Portuguese:
    "Português para IPA: Gerador e conversor online de transcrição fonética. Transforme texto em português em transcrição fonémica/fonética.",
  Spanish:
    "Español a IPA: Traductor y generador de transcripción fonética en línea. Convierte texto en español a transcripción fonémica/fonética.",
  Armenian:
    "Հայերենի IPA տառադարձության առցանց գեներատոր։ Փոխակերպեք հայերեն տեքստը ֆոնեմիկ/ֆոնետիկ տառադարձության։",

  // --- Languages with ONLY Phonemic ---
  French:
    "Français vers API/IPA : Générateur en ligne de transcription phonétique. Convertisseur de texte français en transcription phonémique.",
  Polish:
    "Polski na IPA: Online konwerter i generator transkrypcji fonetycznej. Przekształć tekst na zapis fonemiczny.",
  Belorussian:
    "Фанетычная транскрыпцыя беларускай мовы онлайн. Анлайн-генератар для пераўтварэння тэксту ў фанемічную транскрыпцыю IPA.",
  Bulgarian:
    "Фонетична транскрипция онлайн. Онлайн генератор за преобразуване на български текст във фонемична транскрипция по IPA.",
  Lithuanian:
    "Lietuvių į IPA: Internetinis fonetinės transkripcijos konverteris ir generatorius. Paverskite tekstą į foneminę transkripciją.",
  Czech:
    "Online generátor a převodník pro fonetický přepis z češtiny do IPA. Převeďte český text na fonemickou transkripci.",
  Greek:
    "Ελληνικά σε IPA: Online μετατροπέας και γεννήτρια φωνητικής μεταγραφής. Μετατρέψτε ελληνικό κείμενο σε φωνημική μεταγραφή.",
  Icelandic:
    "Íslenska yfir í IPA: Hljóðritunarbreytir og rafall á netinu. Breyttu texta í hljóðfræðilega umritun.",
  Irish:
    "Gaeilge go IPA: Gineadóir agus tiontaire tras-scríbhneoireachta foghraíochta ar líne. Tiontaigh téacs Gaeilge go tras-scríbhinn fhóinéimeach.",
  Turkish:
    "Türkçe IPA: Çevrimiçi sesbirim transkripsiyon oluşturucusu ve dönüştürücüsü. Türkçe metni IPA sesbirim yazısına çevirin.",

  // --- Languages with ONLY Phonetic ---
  Russian:
    "Русский в IPA: Онлайн-генератор и конвертер для фонетической транскрипции. Преобразуйте русский текст в фонетическую запись.",
  Ukrainian:
    "Українська на IPA: Онлайн-генератор і конвертер для фонетичної транскрипції. Перетворюйте текст на фонетичну транскрипцію.",
};

const sampleTexts = {
  Latin: `Abecedarium Phoneticum Internationale, saepe notum ob litteras primas nominis Anglici IPA (International Phonetic Alphabet), sive Francogallici API (Alphabet phonétique international), est abecedarium phoneticum, a linguistis Francicis et Britannicis anno 1888 excogitatum, cuius ratio creandi est sonos omnium linguarum eodem orthographiae systemate explicare.`,
  German: `Das Internationale Phonetische Alphabet (kurz IPA) ist ein phonetisches Alphabet und somit eine Sammlung von Zeichen, mit deren Hilfe die Laute aller menschlichen Sprachen nahezu genau beschrieben und notiert werden können. Es wurde von der International Phonetic Association (kurz IPA) entwickelt, kam in seinem ersten Entwurf 1888 heraus und ist die heute am weitesten verbreitete Lautschrift.`,
  Polish: `Transkrypcja fonetyczna (zwana również transkrypcją wąską lub alofoniczną) – system pisowni lub system konwersji pisma oparty na zasadzie ścisłej odpowiedniości głosek i liter - jednej głosce odpowiada tu zawsze jeden znak (czasem z diakrytyką), a jednemu znakowi jedna głoska. W węższym rozumieniu jest to sposób zapisu wymowy danego języka za pomocą ustalonego wzorca zrozumiałego także dla osób nieznających obowiązujących w piśmie tego języka zasad ortografii`,
  French: `Une transcription phonétique est une méthode de transcription plus ou moins formalisée des sons d'une ou de plusieurs langues.
Cette transcription rend normalement une approximation de la prononciation standard de la langue. Les variantes dialectales et individuelles sont difficiles à rendre dans la transcription.`,
  Greek: `Φωνητική καταγραφή (ή φωνητική σημείωση) είναι η οπτική αντιπροσώπευση των ήχων (ή των φώνων) της ομιλίας. Ο πιο κοινός τύπος φωνητικής καταγραφής χρησιμοποιεί ένα φωνητικό αλφάβητο π.χ. το Διεθνές Φωνητικό Αλφάβητο.`,
  Armenian: `Միջազգային հնչյունական այբուբենը  գրանշանների հնչյունային համակարգ է՝ տառադարձությունների գրառության համար, ստեղծված լեզվաբանների կողմից։ Այն նախատեսված է ստանդարտ, ճշգրիտ և միանշանակ ձևով աշխարհի բոլոր լեզուների հնչյունների գրառության համար։`,
  Czech: `Mezinárodní fonetická abeceda  je znakový systém navržený jazykovědci k fonetickému zápisu a popisu hlasových projevů lidí mluvících rozdílnými jazyky. Úkolem mezinárodní fonetické abecedy je věrně, výstižně a široce zachytit mluvený projev lidí různých jazykových skupin, tak aby byl fonémicky a foneticky správný.`,
  Russian: `Фонетическая транскрипция — графическая запись звучания слова и один из видов транскрипции.
Фонетическая транскрипция преследует цели точной графической записи произношения. Каждый отдельный звук (и в некоторых языках его варианты) должен быть отдельно зафиксирован в записи. Фонетическая транскрипция пишется в квадратных скобках. Упрощённая фонетическая транскрипция используется в школьном фонетическом разборе слова. Одна из первых систем унифицированной фонетической транскрипции, именуемая «Стандартным алфавитом», принадлежит Карлу Рихарду Лепсиусу, однако уже в начале XX столетия она считалась устарелой`,
  Ukrainian: `Фонетична транскрипція може бути використана для транскрипції фонем мови, або вона може піти далі та вказати їх точну фонетичну реалізацію. У всіх системах транскрипції розрізняють широку транскрипцію та вузьку транскрипцію. Широка транскрипція вказує лише на найбільш помітні фонетичні особливості мовлення, тоді як вузька транскрипція надає більше даних про фонетичні характеристики алофонів у мовленні.`,
  Portuguese: `Uma transcrição fonética é um método mais ou menos formalizado de transcrever os sons de uma ou várias línguas.
Esta transcrição normalmente se aproxima de maneira padrão de pronunciar determinada língua. As variantes dialetais e individuais são dificilmente representadas na transcrição. As variantes de uma mesmo fonema (alofonia) são quase nunca representados. Alfabetos especiais como o alfabeto fonético internacional foram criados para realizar transcrições.`,
  Spanish: `La transcripción fonética (o notación fonética) es un sistema de símbolos gráficos para representar los sonidos del habla humana. Típicamente se usa como convención para superar las peculiaridades alfabéticas usadas en cada lengua escrita y también para representar lenguas sin tradición escrita.`,
  Belorussian: `Фанетычная транскрыпцыя беларускай мовы адлюстроўвае асаблівасці беларускага вуснага маўлення. Яна ажыццяўляецца паводле спецыяльнай сістэмы запісу. Кожная літара ў транскрыпцыі абазначае толькі адзін гук (а не спалучэнне гукаў) і заключаецца ў квадратныя дужкі [ ]. Беларуская транскрыпцыя грунтуецца на базе літар беларускага алфавіта. Але паколькі ў беларускай мове гукаў больш, чым літар, то для абазначэння некаторых гукаў выкарыстоўваюцца асобныя літары з іншых графічных сістэм (лацінскай, грэчаскай), а таксама спецыяльныя дыякрытычныя значкі.`,
  Bulgarian: `Международната фонетична азбука (МФА) (на английски: International Phonetic Alphabet, IPA) е система за фонетична транскрипция създадена за употреба от езиковедите. Тя е предназначена да представи стандартизирано, точно и еднозначно всеки звуков елемент в човешкия език, разпознат като фонема`,
  Lithuanian: `Tarptautinė fonetinė abėcėlė arba TFA – abėcėlinė fonetinio žymėjimo sistema, paremta lotynų abėcėle. Ją sukūrė Tarptautinė fonetikos asociacija, siekdama sunorminti įvairių kalbų garsų užrašymą. Tarptautinę fonetinę abėcėlę naudoja leksikografai, žmonės, kurie moko(si) užsienio kalbų, lingvistai, kalbos ir kalbėsenos patologai, dainininkai, aktoriai, dirbtinių kalbų kūrėjai bei vertėjai.`,
  Icelandic: `Með alþjóðlega hljóðstafrófinu er leitast við að lýsa áþreifanlegum eiginleikum mælts máls, þá hljóðönum, hljómfalli og niðurgreiningu í orð og atkvæði. Því eru þó takmörk sett þegar kemur að smæstu smáatriðum, en reynt hefur verið að auka á notagildi þess með viðbótartáknum.
Þau grunntákn sem stuðst er við í alþjóðlega hljóðstafrófinu eru stafir og sérmerki. Hægt er að hljóðrita af mismikilli nákvæmni og stöðugt er unnið að því að bæta nákvæmni stafrófsins. Alþjóðlega hljóðfræðifélagið bætir við, fjarlægir og breytir táknum eftir þörf. Núorðið eru stafirnir alls 107, sérmerkin 52 og hljómfallstákn fjögur í stafrófinu.`,
  Irish: `Is córas nodaireachta é an Aibítir Fhoghraíochta Idirnáisiúnta a chruthaigh teangeolaithe chun fuaimeanna na gcanúintí go léir a scríobh síos go cruinn. Baintear úsáid as chun foghraíocht na Gaeilge a léiriú, agus na trí phríomhchanúint san áireamh: Connachta, an Mhumhain agus Ulaidh. Tá difríochtaí móra idir na canúintí ó thaobh na ngutaí agus na gconsan caol agus leathan de.`,
  Turkish: `Uluslararası Fonetik Alfabe (kısaca IPA), dilbilimcilerin tüm dillerin seslerini tek bir sistemle yazmak için oluşturduğu bir alfabedir. 1888'de Uluslararası Fonetik Birliği tarafından yayımlanan ilk taslağı, dillerin belli belirsiz seslerinin bile neredeyse doğru bir biçimde gösterilmesine olanak tanır.`,

};

function updateMeta(selectedLanguage) {
  if (selectedLanguage) {
    document.title = `Online ${selectedLanguage} IPA transcription`;
    const lang = languages[selectedLanguage];
    if (lang) {
      let availableStyles = " Dialects: " + lang.styles.join(", ").trim() + ".";
      if (lang.styles[0] === "Default") {
        availableStyles = "";
      }
      const availableForms = lang.forms
        .map((form) => form.toLowerCase())
        .join("/");
      document.head.children.description.content = `Online ${selectedLanguage} to IPA ${availableForms} transcription generator.${availableStyles} ${translatedMeta[selectedLanguage]}`;
    }
    document.querySelector("#text_to_transcribe").value =
      sampleTexts[selectedLanguage];
  }
}

try {
  const urlParams = new URLSearchParams(window.location.search);
  const selectedLanguage = urlParams.get("lang");
  updateMeta(selectedLanguage);
} catch (err) {
  console.log(err);
}
export { updateMeta };
