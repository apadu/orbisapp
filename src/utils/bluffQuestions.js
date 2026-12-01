/**
 * The questions of "The Bluffer": geography facts with an answer that's hard to guess, so that the
 * players' made-up answers sound just as true. Each entry: [kind, en, ro, es], kind 'n' for a whole
 * number, 'w' for a short name. The question's number (qid) is its position in this list.
 *
 * The ANSWERS are not here: they live only on the server (table bluff_answers, filled from
 * supabase/private/bluff_answers.sql, kept out of the public repo), which checks the answers and
 * reveals the truth only at the end of a round — so nobody can find it in the page's code.
 * Only facts that don't change from year to year (no populations, no rankings that move).
 */
import { lang } from '../i18n'

const Q = [
  ['n', 'How many countries does the Danube flow through?', 'Prin câte țări curge Dunărea?', '¿Por cuántos países pasa el Danubio?'],
  ['n', 'How many countries does the Rhine flow through or along?', 'Prin sau pe lângă câte țări curge Rinul?', '¿Por cuántos países pasa o bordea el Rin?'],
  ['n', 'How many countries does the Mekong flow through?', 'Prin câte țări curge Mekongul?', '¿Por cuántos países pasa el Mekong?'],
  ['n', 'How many countries does the Amazon River flow through?', 'Prin câte țări curge fluviul Amazon?', '¿Por cuántos países pasa el río Amazonas?'],
  ['n', 'How many countries does the Equator pass through?', 'Prin câte țări trece Ecuatorul?', '¿Por cuántos países pasa el ecuador?'],
  ['n', 'How many countries does the Prime Meridian (0° longitude) pass through?', 'Prin câte țări trece meridianul zero (Greenwich)?', '¿Por cuántos países pasa el meridiano de Greenwich?'],
  ['n', 'How many countries do the Andes run through?', 'Prin câte țări trec Munții Anzi?', '¿Por cuántos países pasan los Andes?'],
  ['n', 'How many countries do the Alps stretch across?', 'Pe teritoriul a câte țări se întind Alpii?', '¿Por cuántos países se extienden los Alpes?'],
  ['n', 'How many countries share a land border with Russia?', 'Cu câte țări are Rusia graniță pe uscat?', '¿Con cuántos países tiene Rusia frontera terrestre?'],
  ['n', 'How many countries share a land border with China?', 'Cu câte țări are China graniță pe uscat?', '¿Con cuántos países tiene China frontera terrestre?'],
  ['n', 'How many countries share a border with Brazil?', 'Cu câte țări se învecinează Brazilia?', '¿Con cuántos países limita Brasil?'],
  ['n', 'How many countries share a border with Germany?', 'Cu câte țări se învecinează Germania?', '¿Con cuántos países limita Alemania?'],
  ['n', 'How many countries share a border with Austria?', 'Cu câte țări se învecinează Austria?', '¿Con cuántos países limita Austria?'],
  ['n', 'How many countries share a border with Serbia?', 'Cu câte țări se învecinează Serbia?', '¿Con cuántos países limita Serbia?'],
  ['n', 'How many countries share a border with Turkey?', 'Cu câte țări se învecinează Turcia?', '¿Con cuántos países limita Turquía?'],
  ['n', 'How many countries share a border with mainland France?', 'Cu câte țări se învecinează Franța continentală?', '¿Con cuántos países limita la Francia continental?'],
  ['n', 'How many countries share a border with Saudi Arabia?', 'Cu câte țări se învecinează Arabia Saudită?', '¿Con cuántos países limita Arabia Saudita?'],
  ['n', 'How many countries share a border with Kazakhstan?', 'Cu câte țări se învecinează Kazahstanul?', '¿Con cuántos países limita Kazajistán?'],
  ['n', 'How many countries have a coast on the Black Sea?', 'Câte țări au ieșire la Marea Neagră?', '¿Cuántos países tienen costa en el mar Negro?'],
  ['n', 'How many countries have a coast on the Caspian Sea?', 'Câte țări au țărm la Marea Caspică?', '¿Cuántos países tienen costa en el mar Caspio?'],
  ['n', 'How many countries have a coast on the Baltic Sea?', 'Câte țări au ieșire la Marea Baltică?', '¿Cuántos países tienen costa en el mar Báltico?'],
  ['n', 'How many countries share Lake Victoria?', 'Câte țări își împart lacul Victoria?', '¿Cuántos países comparten el lago Victoria?'],
  ['n', 'How many countries share Lake Tanganyika?', 'Câte țări își împart lacul Tanganyika?', '¿Cuántos países comparten el lago Tanganica?'],
  ['n', 'How many countries in the world are "doubly landlocked" (surrounded only by landlocked countries)?', 'Câte țări din lume sunt „dublu închise” (înconjurate numai de țări fără ieșire la mare)?', '¿Cuántos países del mundo están "doblemente sin litoral" (rodeados solo de países sin mar)?'],
  ['n', 'How many US states border Canada?', 'Câte state americane se învecinează cu Canada?', '¿Cuántos estados de EE. UU. limitan con Canadá?'],
  ['n', 'How many countries have "Guinea" in their name?', 'Câte țări au „Guineea” în nume?', '¿Cuántos países tienen "Guinea" en su nombre?'],
  ['n', 'How many countries have a name ending in "-stan"?', 'Câte țări au numele terminat în „-stan”?', '¿Cuántos países tienen un nombre que termina en "-stán"?'],
  ['n', 'How many countries have Portuguese as an official language?', 'În câte țări portugheza este limbă oficială?', '¿En cuántos países es el portugués lengua oficial?'],
  ['n', 'How many countries are there in Africa?', 'Câte țări sunt în Africa?', '¿Cuántos países hay en África?'],
  ['n', 'How many independent countries are there in South America?', 'Câte țări independente sunt în America de Sud?', '¿Cuántos países independientes hay en América del Sur?'],
  ['n', 'How many member states does the United Nations have?', 'Câte state membre are ONU?', '¿Cuántos Estados miembros tiene la ONU?'],
  ['n', 'How many countries are in the European Union?', 'Câte țări sunt în Uniunea Europeană?', '¿Cuántos países hay en la Unión Europea?'],
  ['n', 'How many emirates make up the United Arab Emirates?', 'Din câte emirate sunt formate Emiratele Arabe Unite?', '¿Cuántos emiratos forman los Emiratos Árabes Unidos?'],
  ['n', 'How many cantons does Switzerland have?', 'Câte cantoane are Elveția?', '¿Cuántos cantones tiene Suiza?'],
  ['n', 'How many prefectures does Japan have?', 'Câte prefecturi are Japonia?', '¿Cuántas prefecturas tiene Japón?'],
  ['n', 'How many states does India have?', 'Câte state are India?', '¿Cuántos estados tiene la India?'],
  ['n', 'How many states does Brazil have (not counting the Federal District)?', 'Câte state are Brazilia (fără Districtul Federal)?', '¿Cuántos estados tiene Brasil (sin contar el Distrito Federal)?'],
  ['n', 'How many regions does Italy have?', 'Câte regiuni are Italia?', '¿Cuántas regiones tiene Italia?'],
  ['n', 'How many autonomous communities does Spain have?', 'Câte comunități autonome are Spania?', '¿Cuántas comunidades autónomas tiene España?'],
  ['n', 'How many counties does Romania have (not counting Bucharest)?', 'Câte județe are România (fără București)?', '¿Cuántos distritos (județe) tiene Rumanía, sin contar Bucarest?'],
  ['n', 'How many voivodeships (provinces) does Poland have?', 'Câte voievodate are Polonia?', '¿Cuántos voivodatos tiene Polonia?'],
  ['n', 'How many federal states does Germany have?', 'Câte landuri are Germania?', '¿Cuántos estados federados tiene Alemania?'],
  ['n', 'How many provinces does Canada have?', 'Câte provincii are Canada?', '¿Cuántas provincias tiene Canadá?'],
  ['n', 'How many states does Australia have?', 'Câte state are Australia?', '¿Cuántos estados tiene Australia?'],
  ['n', 'How many official languages does Switzerland have?', 'Câte limbi oficiale are Elveția?', '¿Cuántas lenguas oficiales tiene Suiza?'],
  ['n', 'How many time zones does France have, counting its overseas territories?', 'Câte fusuri orare are Franța, cu tot cu teritoriile de peste mări?', '¿Cuántos husos horarios tiene Francia, contando sus territorios de ultramar?'],
  ['n', 'How many time zones does Russia have?', 'Câte fusuri orare are Rusia?', '¿Cuántos husos horarios tiene Rusia?'],
  ['n', 'How many time zones does China officially use?', 'Câte fusuri orare folosește oficial China?', '¿Cuántos husos horarios usa oficialmente China?'],
  ['n', 'How tall is Mount Everest, in metres?', 'Cât de înalt este Everestul, în metri?', '¿Cuánto mide el Everest, en metros?'],
  ['n', 'How tall is Mount Kilimanjaro, in metres?', 'Cât de înalt este Kilimanjaro, în metri?', '¿Cuánto mide el Kilimanjaro, en metros?'],
  ['n', 'How tall is Aconcagua, the highest mountain in the Americas, in metres?', 'Cât de înalt este Aconcagua, cel mai înalt munte din cele două Americi, în metri?', '¿Cuánto mide el Aconcagua, la montaña más alta de América, en metros?'],
  ['n', 'How tall is Denali, the highest mountain in North America, in metres?', 'Cât de înalt este Denali, cel mai înalt munte din America de Nord, în metri?', '¿Cuánto mide el Denali, la montaña más alta de América del Norte, en metros?'],
  ['n', 'How tall is Mount Elbrus, in metres?', 'Cât de înalt este Elbrus, în metri?', '¿Cuánto mide el Elbrus, en metros?'],
  ['n', 'How tall is Mount Fuji, in metres?', 'Cât de înalt este muntele Fuji, în metri?', '¿Cuánto mide el monte Fuji, en metros?'],
  ['n', 'How tall is Moldoveanu, the highest peak in Romania, in metres?', 'Cât de înalt este vârful Moldoveanu, în metri?', '¿Cuánto mide el Moldoveanu, el pico más alto de Rumanía, en metros?'],
  ['n', 'How tall is Angel Falls, the highest waterfall in the world, in metres?', 'Cât de înaltă este cascada Angel, cea mai înaltă din lume, în metri?', '¿Cuánto mide el Salto Ángel, la cascada más alta del mundo, en metros?'],
  ['n', 'How deep is Lake Baikal at its deepest point, in metres?', 'Cât de adânc este lacul Baikal în cel mai adânc punct, în metri?', '¿Qué profundidad tiene el lago Baikal en su punto más hondo, en metros?'],
  ['n', 'How many stars are on the flag of Brazil?', 'Câte stele are steagul Braziliei?', '¿Cuántas estrellas tiene la bandera de Brasil?'],
  ['n', 'How many stars are on the flag of Australia?', 'Câte stele are steagul Australiei?', '¿Cuántas estrellas tiene la bandera de Australia?'],
  ['n', 'How many stars are on the flag of New Zealand?', 'Câte stele are steagul Noii Zeelande?', '¿Cuántas estrellas tiene la bandera de Nueva Zelanda?'],
  ['n', 'How many stars are on the flag of Venezuela?', 'Câte stele are steagul Venezuelei?', '¿Cuántas estrellas tiene la bandera de Venezuela?'],
  ['n', 'How many stars are on the flag of the European Union?', 'Câte stele are steagul Uniunii Europene?', '¿Cuántas estrellas tiene la bandera de la Unión Europea?'],
  ['n', 'How many stripes are on the flag of Greece?', 'Câte dungi are steagul Greciei?', '¿Cuántas franjas tiene la bandera de Grecia?'],
  ['n', 'How many red and white stripes are on the flag of Malaysia?', 'Câte dungi roșii și albe are steagul Malaeziei?', '¿Cuántas franjas rojas y blancas tiene la bandera de Malasia?'],
  ['n', 'How many colours are on the flag of South Africa?', 'Câte culori are steagul Africii de Sud?', '¿Cuántos colores tiene la bandera de Sudáfrica?'],
  ['n', 'In what year did Brasília become the capital of Brazil?', 'În ce an a devenit Brasília capitala Braziliei?', '¿En qué año se convirtió Brasilia en la capital de Brasil?'],
  ['n', 'In what year did Kazakhstan move its capital to Astana?', 'În ce an și-a mutat Kazahstanul capitala la Astana?', '¿En qué año trasladó Kazajistán su capital a Astaná?'],
  ['n', 'In what year did Abuja replace Lagos as the capital of Nigeria?', 'În ce an a înlocuit Abuja orașul Lagos drept capitală a Nigeriei?', '¿En qué año sustituyó Abuya a Lagos como capital de Nigeria?'],
  ['n', 'In what year did the Suez Canal open?', 'În ce an s-a deschis Canalul Suez?', '¿En qué año se inauguró el canal de Suez?'],
  ['n', 'In what year did the Panama Canal open?', 'În ce an s-a deschis Canalul Panama?', '¿En qué año se inauguró el canal de Panamá?'],
  ['n', 'How many islands make up the Philippines (official count)?', 'Din câte insule sunt formate Filipinele (numărătoarea oficială)?', '¿Cuántas islas forman Filipinas (según el recuento oficial)?'],
  ['n', 'How many lakes make up the Great Lakes of North America?', 'Câte lacuri formează Marile Lacuri din America de Nord?', '¿Cuántos lagos forman los Grandes Lagos de América del Norte?'],
  ['n', 'How many countries does Lake Constance (Bodensee) border?', 'Cu câte țări se învecinează lacul Constanța (Bodensee)?', '¿Con cuántos países limita el lago de Constanza?'],
  ['w', 'Greenland is an autonomous territory of which country?', 'Groenlanda este teritoriu autonom al cărei țări?', '¿De qué país es territorio autónomo Groenlandia?'],
  ['w', 'Easter Island belongs to which country?', 'Insula Paștelui aparține cărei țări?', '¿A qué país pertenece la isla de Pascua?'],
  ['w', 'The island of Socotra, with its "dragon blood" trees, belongs to which country?', 'Insula Socotra, cu arborii ei „sânge de dragon”, aparține cărei țări?', '¿A qué país pertenece la isla de Socotra, la de los árboles "sangre de dragón"?'],
  ['w', 'The Galápagos Islands belong to which country?', 'Insulele Galápagos aparțin cărei țări?', '¿A qué país pertenecen las islas Galápagos?'],
  ['w', 'Svalbard, home to the "doomsday" seed vault, belongs to which country?', 'Svalbard, unde se află seiful global de semințe, aparține cărei țări?', '¿A qué país pertenece Svalbard, donde está la bóveda global de semillas?'],
  ['w', 'The Azores belong to which country?', 'Insulele Azore aparțin cărei țări?', '¿A qué país pertenecen las Azores?'],
  ['w', 'Zanzibar is part of which country?', 'Zanzibar face parte din ce țară?', '¿De qué país forma parte Zanzíbar?'],
  ['w', 'New Caledonia, in the Pacific, belongs to which country?', 'Noua Caledonie, din Pacific, aparține cărei țări?', '¿A qué país pertenece Nueva Caledonia, en el Pacífico?'],
  ['w', 'Corsica is part of which country?', 'Corsica face parte din ce țară?', '¿De qué país forma parte Córcega?'],
  ['w', 'The Faroe Islands belong to which country?', 'Insulele Feroe aparțin cărei țări?', '¿A qué país pertenecen las islas Feroe?'],
  ['w', 'The island of Sakhalin belongs to which country?', 'Insula Sahalin aparține cărei țări?', '¿A qué país pertenece la isla de Sajalín?'],
  ['w', 'Which country has the most pyramids in the world?', 'Ce țară are cele mai multe piramide din lume?', '¿Qué país tiene más pirámides en el mundo?'],
  ['w', 'In which country is the city of Timbuktu?', 'În ce țară se află orașul Timbuktu?', '¿En qué país está la ciudad de Tombuctú?'],
  ['w', 'In which country is the ancient city of Petra?', 'În ce țară se află orașul antic Petra?', '¿En qué país está la antigua ciudad de Petra?'],
  ['w', 'In which country is Angkor Wat?', 'În ce țară se află Angkor Wat?', '¿En qué país está Angkor Wat?'],
  ['w', 'In which country is Lake Bled, with a church on an island?', 'În ce țară se află lacul Bled, cu o biserică pe o insulă?', '¿En qué país está el lago Bled, con una iglesia en una isla?'],
  ['w', 'In which country are the Chocolate Hills?', 'În ce țară se află Dealurile de Ciocolată (Chocolate Hills)?', '¿En qué país están las Colinas de Chocolate?'],
  ['w', 'In which country is the Salar de Uyuni, the largest salt flat on Earth?', 'În ce țară se află Salar de Uyuni, cel mai mare deșert de sare de pe Pământ?', '¿En qué país está el salar de Uyuni, el mayor salar del planeta?'],
  ['w', 'In which country is Ha Long Bay?', 'În ce țară se află Golful Ha Long?', '¿En qué país está la bahía de Ha Long?'],
  ['w', 'In which country is Angel Falls?', 'În ce țară se află cascada Angel?', '¿En qué país está el Salto Ángel?'],
  ['w', 'In which country is Mount Kilimanjaro?', 'În ce țară se află muntele Kilimanjaro?', '¿En qué país está el Kilimanjaro?'],
  ['w', 'The Atacama, one of the driest deserts on Earth, is mostly in which country?', 'Deșertul Atacama, unul dintre cele mai uscate de pe Pământ, se află mai ales în ce țară?', '¿En qué país está la mayor parte del desierto de Atacama, uno de los más secos del planeta?'],
  ['w', 'Lesotho is completely surrounded by which country?', 'Lesotho este înconjurat complet de ce țară?', '¿Qué país rodea por completo a Lesoto?'],
  ['w', 'Which country shares Lake Titicaca with Bolivia?', 'Ce țară își împarte lacul Titicaca cu Bolivia?', '¿Qué país comparte el lago Titicaca con Bolivia?'],
  ['w', 'Which country has the most islands in the world?', 'Ce țară are cele mai multe insule din lume?', '¿Qué país tiene más islas en el mundo?'],
  ['w', 'Which country has the most time zones?', 'Ce țară are cele mai multe fusuri orare?', '¿Qué país tiene más husos horarios?'],
  ['w', 'Which country has the longest coastline?', 'Ce țară are cea mai lungă linie de coastă?', '¿Qué país tiene la costa más larga?'],
  ['w', 'Which country has the most lakes?', 'Ce țară are cele mai multe lacuri?', '¿Qué país tiene más lagos?'],
  ['w', 'What is the largest landlocked country?', 'Care este cea mai mare țară fără ieșire la mare?', '¿Cuál es el país sin litoral más grande?'],
  ['w', 'What is the largest country in Africa by area?', 'Care este cea mai mare țară din Africa, ca suprafață?', '¿Cuál es el país más grande de África por superficie?'],
  ['w', 'What is the smallest country in South America?', 'Care este cea mai mică țară din America de Sud?', '¿Cuál es el país más pequeño de América del Sur?'],
  ['w', 'What is the smallest country on mainland Africa?', 'Care este cea mai mică țară de pe continentul african (fără insule)?', '¿Cuál es el país más pequeño del continente africano (sin islas)?'],
  ['w', 'What is the largest country lying entirely in Europe?', 'Care este cea mai mare țară aflată în întregime în Europa?', '¿Cuál es el país más grande situado por completo en Europa?'],
  ['w', 'What is the longest river in Europe?', 'Care este cel mai lung fluviu din Europa?', '¿Cuál es el río más largo de Europa?'],
  ['w', 'What is the southernmost capital city of a country?', 'Care este cea mai sudică capitală a unei țări?', '¿Cuál es la capital de país más austral?'],
  ['w', 'What is the northernmost capital city of a country?', 'Care este cea mai nordică capitală a unei țări?', '¿Cuál es la capital de país más septentrional?'],
  ['w', 'Which is the only country with coasts on both the Atlantic and the Indian Ocean?', 'Care este singura țară cu țărm atât la Atlantic, cât și la Oceanul Indian?', '¿Cuál es el único país con costa en el Atlántico y en el océano Índico?'],
  ['w', 'Which country is called "the Land of the Thunder Dragon"?', 'Ce țară este numită „Țara Dragonului Tunetului”?', '¿Qué país es llamado "la Tierra del Dragón del Trueno"?'],
  ['w', 'Which country is called "the land of a thousand lakes"?', 'Ce țară este numită „țara celor o mie de lacuri”?', '¿Qué país es llamado "el país de los mil lagos"?'],
  ['w', 'Which is the only country whose flag is not a rectangle?', 'Care este singura țară al cărei steag nu este dreptunghiular?', '¿Cuál es el único país cuya bandera no es rectangular?'],
  ['w', 'Which country has a cedar tree on its flag?', 'Ce țară are un cedru pe steag?', '¿Qué país tiene un cedro en su bandera?'],
  ['w', 'Which country has a rifle on its flag?', 'Ce țară are o pușcă pe steag?', '¿Qué país tiene un fusil en su bandera?'],
  ['w', "Which country's flag shows an eagle eating a snake?", 'Steagul cărei țări arată un vultur care mănâncă un șarpe?', '¿La bandera de qué país muestra un águila comiéndose una serpiente?'],
  ['w', 'What is the capital of Australia?', 'Care este capitala Australiei?', '¿Cuál es la capital de Australia?'],
  ['w', 'What is the capital of Canada?', 'Care este capitala Canadei?', '¿Cuál es la capital de Canadá?'],
  ['w', 'What is the capital of Turkey?', 'Care este capitala Turciei?', '¿Cuál es la capital de Turquía?'],
  ['w', 'What is the capital of Myanmar?', 'Care este capitala Myanmarului?', '¿Cuál es la capital de Myanmar?'],
  ['w', 'What is the capital of Morocco?', 'Care este capitala Marocului?', '¿Cuál es la capital de Marruecos?'],
  ['w', "Which city is the seat of Switzerland's government?", 'Ce oraș este sediul guvernului Elveției?', '¿Qué ciudad es la sede del gobierno de Suiza?'],
  ['w', 'What is the official capital of Tanzania?', 'Care este capitala oficială a Tanzaniei?', '¿Cuál es la capital oficial de Tanzania?'],
  ['w', "What is the official capital of Côte d'Ivoire?", 'Care este capitala oficială a Coastei de Fildeș?', '¿Cuál es la capital oficial de Costa de Marfil?'],
  ['w', 'What is the capital of Belize?', 'Care este capitala statului Belize?', '¿Cuál es la capital de Belice?'],
  ['w', 'What is the capital of Bhutan?', 'Care este capitala Bhutanului?', '¿Cuál es la capital de Bután?'],
  ['w', 'What is the capital of Pakistan?', 'Care este capitala Pakistanului?', '¿Cuál es la capital de Pakistán?'],
  ['w', 'What is the capital of Montenegro?', 'Care este capitala Muntenegrului?', '¿Cuál es la capital de Montenegro?'],
  ['w', 'What is the capital of Mongolia?', 'Care este capitala Mongoliei?', '¿Cuál es la capital de Mongolia?'],
]

const LI = lang === 'ro' ? 1 : lang === 'es' ? 2 : 0

export const BLUFF_COUNT = Q.length

/** Question qid in the site language: { kind: 'n'|'w', q } */
export function bluffQuestion(qid) {
  const row = Q[qid]
  if (!row) return null
  const [kind, ...qs] = row
  return { kind, q: qs[LI] ?? qs[0] }
}

/** The number in a typed answer ("8 849", "8.849", "8,849 m" → 8849), or null */
export function readNumber(s) {
  const d = String(s ?? '').replace(/[\s.,'’]/g, '').match(/-?\d+/)
  return d ? Number(d[0]) : null
}
