/**
 * Regenerates data/artworks.json — a wall of PAINTINGS (and works on paper),
 * with a brief story for each.
 *
 * Source: Art Institute of Chicago open API (public-domain images, CC0 data,
 * no key). The museum's IIIF server only serves its allowlisted size and
 * blocks hot-linking, so images are fetched separately by
 * scripts/fetch-art-images.mjs and stored in data/art/.
 *
 * Usage: node scripts/gen-artworks.mjs [count]
 */
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const API = 'https://api.artic.edu/api/v1/artworks/search';
const HERE = dirname(fileURLToPath(import.meta.url));
const LIMIT = Number(process.argv[2]) || 560;

const FIELDS = [
  'id', 'title', 'artist_display', 'artist_title', 'date_display', 'year_display',
  'medium_display', 'classification', 'place_of_origin', 'image_id', 'is_public_domain',
  'artwork_type_title', 'department_title', 'thumbnail', 'description', 'short_description',
].join(',');

/* Only flat, pictorial works — no sculpture, ceramics, metalwork, coins,
 * textiles, furniture, arms or architectural pieces. */
const PAINTING_TYPES = new Set(['Painting']);
const PAPER_TYPES = new Set([
  'Print', 'Drawing', 'Drawing and Watercolor', 'Drawing and Prints',
  'Manuscript', 'Photograph', 'Painting',
]);
const GENERIC_ALT = /^a work made of/i;

const ARTISTS = [
  // Italy, Spain, France, Flanders, Netherlands, Germany
  'Leonardo', 'Michelangelo', 'Raphael', 'Titian', 'Tintoretto', 'Veronese', 'Giorgione', 'Caravaggio',
  'Botticelli', 'Filippo Lippi', 'Fra Angelico', 'Domenico Veneziano', 'Piero della Francesca', 'Perugino',
  'Raphael', 'El Greco', 'Velazquez', 'Murillo', 'Zurbaran', 'Goya', 'Sorolla', 'Dali', 'Miró', 'Picasso',
  'Monet', 'Renoir', 'Degas', 'Manet', 'Cezanne', 'Van Gogh', 'Gauguin', 'Toulouse-Lautrec', 'Rodin painting',
  'Morisot', 'Cassatt', 'Seurat', 'Signac', 'Boucher', 'Chardin', 'Fragonard', 'Watteau', 'Vlaminck',
  'Utrillo', 'Modigliani', 'Vuillard', 'Rousseau', 'Matisse', 'Derain', 'Marquet', 'Soutine', 'Vlaminck',
  'Rubens', 'Van Dyck', 'Jordaens', 'Snyders', 'Bruegel', 'Bouts', 'Hugo van der Goes', 'Bosch',
  'Van Eyck', 'Memling', 'Ghirlandaio', 'Botticelli', 'Rosso Fiorentino', 'Pontormo', 'Bronzino',
  'Rembrandt', 'Vermeer', 'Hals', 'Ruysdael', 'Ruisdael', 'Hobbema', 'De Hooch', 'Van der Weyden',
  'Dürer', 'Holbein', 'Cranach', 'Altdorfer', 'Friedrich', 'Klee', 'Kirchner', 'Schmidt-Rottluff',
  'Heckel', 'Marc', 'Nolde', 'Otto Dix', 'Beckmann', 'George Grosz', 'Max Beckmann',
  // Britain, Ireland, Scotland
  'Constable', 'Turner', 'Gainsborough', 'Hogarth', 'Gainsborough', 'Rossetti', 'Millais', 'Holman Hunt',
  'Ford Madox Brown', 'John Everett Millais', 'Burne-Jones', 'William Morris', 'Stanley Spencer',
  'Nina Hamnett', 'Vanessa Bell', 'Duncan Grant', 'Grant', 'Winifred Nicholson', 'Cecil Kelly',
  'S.J. Peploe', 'Samuel John Peploe', 'John Duncan Fergusson', 'Joan Eardley', 'Keith Vaughan',
  // Russia, Poland, Ukraine, Baltics
  'Repin', 'Kramskoi', 'Surikov', 'Vrubel', 'Serov', 'Shishkin', 'Aivazovsky', 'Polenov', 'Vasnetsov',
  'Malevich', 'Kandinsky', 'Chagall', 'Rothko', 'Lissitzky', 'Goncharova', 'Popova', 'Larionov',
  'De Stajli', 'Rodchenko', 'Benois', 'Bakst', 'Somov', 'Korovin', 'Serebriakova', 'Rubinstein',
  'Kuprin', 'Ryabushinsky', 'Filippov', 'Mashkov', 'Konchalovsky', 'Krymov', 'Burliuk', 'Exter', 'Tarkovsky',
  'Witkacy', 'Wojciech Weiss', 'Witold Wojtkiewicz', 'Józef Mehoffer', 'Zdzisław Beksiński',
  'Ivan Marchuk', 'Kazimierz Mikulski', 'Leon Wyczółkowski', 'Witold Wojtkiewicz',
  'Stanisław Wyspiański', 'Władysław Podkowiński', 'Jacek Malczewski', 'Zofia Stryjeńska',
  'Anders Zorn', 'Edvard Munch', 'Akseli Gallen-Kallela', 'Helene Schjerfbeck', 'Ellen Thesleff',
  'Vilhelm Hammershøi', 'Carl Larsson', 'Peder Severin Krøyer', 'Christian Krohg', 'Lars Jorde',
  'Prince Eugen', 'Harald Slott-Møller', 'Anna Ancher', 'Michael Ancher', 'Gerda Wegener',
  'Kay Nielsen', 'Theodor Philipsen', 'Anna Boberg', 'Albert Edelfelt', 'Eero Järnefelt',
  // US, Canada, Mexico, Latin America
  'Homer', 'Whistler', 'Sargent', 'Eakins', 'Cassatt', 'Julian Alden Weir', 'George Bellows',
  'Marsden Hartley', 'Arthur Dove', 'Charles Demuth', 'Stuart Davis', 'Edward Hopper', 'Grant Wood',
  'Georgia O Keeffe', 'John Singer Sargent', 'Thomas Hart Benton', 'Jackson Pollock', 'Mark Rothko',
  'Willem de Kooning', 'Barnett Newman', 'Ad Reinhardt', 'Richard Diebenkorn', 'David Hockney',
  'Roy Lichtenstein', 'Andy Warhol', 'Robert Rauschenberg', 'Jasper Johns', 'Cecilia Johnson',
  'Faith Ringgold', 'Romare Bearden', 'Jacob Lawrence', 'Lois Mailou Jones', 'Beauford Delaney',
  'Henry Ossawa Tanner', 'Edmonia Lewis', 'Aaron Douglas', 'Palmer Hayden',
  'Jean-Michel Basquiat', 'Keith Haring', 'Kara Walker', 'David Hammons', 'Tracey Emin',
  'Diego Rivera', 'José Clemente Orozco', 'David Alfaro Siqueiros', 'Rufino Tamayo', 'Dr Atl',
  'Aurora Reyes', 'Saturnino Herrán', 'Nahui Olin', 'María Izquierdo', 'Fanny Pellicer',
  'Remedios Varo', 'Guadalupe Rivera y Marín', 'Juan O’Gorman', 'María Izquierdo', 'Diego Rivera',
  'Jorge González Camarena', 'José Ruiz de Rivera', 'Jesús Guerrero Galván', 'Rafael Coronel',
  'Francisco Mora', 'Lilia Carrillo', 'Ángela Gurría', 'Manuel Felguérez', 'Vicente Rojo',
  'Roberto Montenegro', 'Dr. Atl', 'Nahui Olin', 'Emilio Amero', 'Gerardo Murillo',
  // UK/Ireland/Canada + misc
  'Emily Carr', 'Tom Thomson', 'Lawren Harris', 'David Milne', 'Jean-Paul Riopelle', 'Jack Shadbolt',
  'Bertram Brooker', 'Charles Gagnon', 'Pegi Nicol MacLeod', 'Janet Cumbrae-Stewart', 'Guillermo Nóbrega',
  'Alfred Laliberté', 'Horace Pippin', 'Bill Traylor', 'Palmer Hayden', 'Hale Woodruff', 'Beauford Delaney',
  // Brazil, Latin
  'Candido Portinari', 'Tarsila do Amaral', 'Anita Malfatti', 'Tarsila', 'Cândido Portinari',
  'Emiliano Di Cavalcanti', 'Clóvis Graciano', 'Lasar Segall', 'Flávio de Carvalho', 'Aldemaro Martins',
  'Giorgio de Chirico', 'Felisse Bernstein', 'Ben Nicholson', 'Matthew Smith', 'Alfred Wallis',
  'John Nash', 'Prunella Clough', 'Eileen Agar', 'Keith Vaughan', 'Leon Kossoff', 'Gwen John',
  'Duncan Grant', 'Spencer Gore', 'Walter Sickert', 'Lucian Freud', 'Frank Auerbach', 'Lucian Freud painting',
  'Euan Uglow', 'Michael Andrews', 'William Coldstream', 'Sandra Blow', 'Gillian Ayres', 'Prunella Clough',
  // Australia, NZ, Pacific
  'Sidney Nolan', 'Arthur Boyd', 'Margaret Roberts', 'Grace Cossington Smith', 'Charles Conder',
  'Norman Lindsay', 'Colin McCahon', 'Dick Frizzell', 'Phil Dadson',
  'Gretchen Albrecht', 'Anne Landa', 'Mildred Anne', 'Jon Von Heyd', 'Lola Vigor',
  // Africa
  'Esther Mahlangu', 'El Anatsui', 'Ibrahim Mahama', 'William Kentridge', 'Sokari Douglas Camp',
  'Ben Enwonwu', 'Bruce Onobrakpeya', 'Akin Euba', 'Nnenna Okore', 'Wangechi Mutu', 'Julie Mehretu',
  'Michael Armitage', 'Kudzanai Chiurai', 'John Kani', 'Yinka Shonibare',
  'Nike Davies-Ok', 'Ronald Moody', 'Ernest Fiene', 'Sam Joseph', 'Fela', 'Bruce Onobrakpeya',
  // Middle East / North Africa
  'Kamal Boullata', 'Dia al-Azzawi', 'Marwan Kassab-Bachi', 'Adnan Yarkhan', 'Simone Fattal',
  'Etel Adnan', 'Ghada Amer', 'Ayman Baalbaki', 'Huda Lutfi', 'Mahmoud Sabri', 'Hashem Muhammad',
  'Taha al-Hiti', 'Laila Shawa', 'Joumana Nakhle', 'Akram Zaatari', 'Hrair Sarkissian',
  'Inji Efflatoun', 'Shafic Abboud', 'Louise Abboud', 'Moustapha Farroukh', 'Etel Adnan',
  'Baya Mahieddine', 'Merzougui Larbi', 'Ammar Farhat', 'Nja Mahdaoui', 'Hayat Nazer',
  'Mahi Binebine', 'Mounir Fatmi', 'Hassan Massoudy', 'Fedwa Malti', 'Farid Belkahia', 'Mahi Binebine',
  // South & Central Asia
  'Raja Ravi Varma', 'Amrita Sher-Gil', 'Abanindranath Tagore', 'Nandalal Bose', 'M F Husain',
  'Tyeb Mehta', 'Jamini Roy', 'K G Subramanyan', 'Rabindranath Tagore', 'Abanindranath Tagore',
  'Gaganendranath Tagore', 'Kala Bhavan', 'Sayed Haider Raza', 'Zainul Abedin', 'Abanindranath Tagore',
  'K H Ara', 'Tyeb Mehta', 'K G Subramanyan', 'Jamini Roy', 'Kalipada Ghoshal', 'Gopal Ghose',
  'Nikolai Astrup', 'Edvard Munch', 'Jacek Malczewski', 'Zdzislaw Beksinski', 'Zofia Stryjenska',
  'Ivan Pokhitonov', 'Georgy Narbut', 'Pavel Filonov', 'Kazimir Malevich', 'Marc Chagall',
  // East Asia
  'Hokusai', 'Hiroshige', 'Utamaro', 'Sharaku', 'Eisen', 'Katsushika Hokusai', 'Utagawa Hiroshige',
  'Ohara Koson', 'Maruyama Okyo', 'Tani Buncho', 'Ito Jakuchu', 'Sesshu Toyo', 'Ogata Korin',
  'Kano Eitoku', 'Hasegawa Tohaku', 'Yun Shouping', 'Ma Yuan', 'Xia Gui', 'Fan Kuan', 'Guo Xi',
  'Li Tang', 'Yan Hui', 'Zhao Mengfu', 'Ni Zan', 'Shen Zhou', 'Wu Bin', 'Bada Shanren',
  'Qian Xuan', 'Zhao Luo', 'Gong Xian', 'Hongren', 'Chen Hongshou', 'Dong Qichang', 'Wu Bin',
  'Kim Hong-do', 'Jeong Seon', 'Sim Sajeong', 'An Gyeon', 'Sim Ui-ryeong', 'Shin Yun-bok',
  'Yi Am', 'Kim Du-ryeong', 'Chae Byung-guk', 'Nam Gye-u', 'Yun Du-seo',
  // Oceania
  'Emily Carr', 'Tom Thomson', 'Rita Angus', 'Colin McCahon', 'Michael Smither', 'Bill Culbert',
  'Greer Twiss', 'Dan Arps', 'Tony Tuckson', 'Archibaldibald Woo', 'John Perceval',
  'Sarah Perceval', 'Max Meldrum', 'Margaret Olley', 'Jon Molvig', 'Euan Uglow',
];

const TERMS = [...ARTISTS, 'painting', 'oil painting', 'portrait painting', 'landscape painting',
  'Impressionism', 'Post-Impressionism', 'Expressionism', 'Fauvism', 'Cubism', 'Futurism',
  'Surrealism', 'Abstract Expressionism', 'Minimalism', 'Pop art', 'Color Field', 'De Stijl',
  'Suprematism', 'Constructivism', 'Dada', 'Symbolism', 'Romanticism', 'Neoclassicism', 'Baroque',
  'Rococo', 'Mannerism', 'Renaissance', 'Northern Renaissance', 'Dutch Golden Age', 'Pre-Raphaelite',
  'Aesthetic movement', 'Art Nouveau', 'Precisionism', 'Regionalism', 'Ashcan School', 'Hudson River',
  'Mexican muralism', 'Social Realism', 'Magic Realism', 'Neo-Expressionism', 'Tachisme', 'CoBrA',
  'Fluxus', 'Situationist', 'Nouveau Réalisme', 'Arte Povera', 'Postmodern', 'Graffiti art',
  'still life painting', 'portrait', 'nude painting', 'self portrait', 'seascape painting',
  'woodcut print', 'etching print', 'lithograph print', 'Japanese woodblock', 'ukiyo-e',
  'Chinese landscape painting', 'Indian miniature painting', 'Persian painting', 'Ottoman miniature',
  'Mughal painting', 'Miniature painting', 'veduta', 'fresco', "trompe l'oeil", 'caricature',
  'allegory painting', 'history painting', 'battle painting', 'mythological painting',
  'religious painting', 'altarpiece', 'triptych', 'portrait miniature', 'pastel portrait'];

const strip = (value) => String(value || '')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
  .replace(/\s+/g, ' ').trim();

const firstSentence = (value, limit = 240) => {
  const text = strip(value);
  if (!text) return '';
  const cut = text.length > limit ? `${text.slice(0, limit).replace(/\s+\S*$/, '')}…` : text;
  return cut;
};

/* A brief story: the curator's short note first, then the museum's own
 * description, then the alt-text description of the picture, and finally
 * the plain facts of the medium. */
function buildStory(row, medium, year) {
  const short = firstSentence(row.short_description, 240);
  if (short) return short;
  const described = firstSentence(row.description, 240);
  if (described) return described;
  const alt = strip(row.thumbnail?.alt_text);
  if (alt && !GENERIC_ALT.test(alt)) return firstSentence(alt, 240);
  return medium ? `${medium}${year ? `, ${year}` : ''}.` : '';
}

async function fetchTerm(term, pages = 1) {
  const out = [];
  for (let page = 1; page <= pages; page += 1) {
    const url = `${API}?q=${encodeURIComponent(term)}&limit=100&page=${page}&fields=${encodeURIComponent(FIELDS)}`;
    try {
      const response = await fetch(url, { headers: { 'User-Agent': 'TawinNewsreader/1.0' } });
      if (!response.ok) break;
      const data = await response.json();
      const rows = Array.isArray(data?.data) ? data.data : [];
      if (!rows.length) break;
      out.push(...rows);
    } catch {
      break;
    }
  }
  return out;
}

const works = new Map();
let scanned = 0;
for (const term of TERMS) {
  const rows = await fetchTerm(term);
  scanned += rows.length;
  for (const row of rows) {
    if (!row?.image_id || row.is_public_domain === false) continue;
    const id = String(row.id);
    if (works.has(id)) continue;
    const type = String(row.artwork_type_title || row.classification || '').trim();
    const medium = String(row.medium_display || '').trim();
    // paintings and works on paper only — no sculpture or objects
    if (!PAPER_TYPES.has(type)) continue;
    const title = String(row.title || '').trim();
    if (!title) continue;
    const artist = String(row.artist_display || row.artist_title || '').trim();
    const year = String(row.date_display || row.year_display || '').trim();
    const story = buildStory(row, medium, year);
    works.set(id, {
      id,
      title,
      artist,
      year,
      medium,
      type: type || 'Painting',
      origin: String(row.place_of_origin || '').trim(),
      story,
      image: `https://www.artic.edu/iiif/2/${row.image_id}/full/843,/0/default.jpg`,
      imageLarge: `https://www.artic.edu/iiif/2/${row.image_id}/full/843,/0/default.jpg`,
      source: `https://www.artic.edu/artworks/${id}`,
    });
  }
  if (TERMS.indexOf(term) % 20 === 0) {
    process.stdout.write(`\r${TERMS.indexOf(term) + 1}/${TERMS.length} terms — ${works.size} works`);
  }
}
process.stdout.write('\n');

// Breadth first: max 3 works per artist, then fill up.
/* Breadth first. Artists with fewer works in the museum go first, so the
 * wall is not one famous name after another; within an artist, paintings
 * come before works on paper. A per-origin cap keeps one country from
 * taking over the wall. */
const byArtist = new Map();
for (const work of works.values()) {
  const key = work.artist || work.title;
  if (!byArtist.has(key)) byArtist.set(key, []);
  byArtist.get(key).push(work);
}
const artistKeys = [...byArtist.keys()].sort((a, b) => {
  const diff = byArtist.get(a).length - byArtist.get(b).length;
  return diff !== 0 ? diff : a.localeCompare(b);
});
const chosen = [];
const seenTitles = new Set();
const originCount = new Map();
const ORIGIN_CAP = 70;
const push = (item) => {
  const key = item.title.toLowerCase();
  if (seenTitles.has(key)) return false;
  const origin = item.origin || 'Unknown';
  const used = originCount.get(origin) || 0;
  if (used >= ORIGIN_CAP) return false;
  seenTitles.add(key);
  originCount.set(origin, used + 1);
  chosen.push(item);
  return true;
};
// Round 1: one painting per artist. Then more per artist, then works on
// paper, until the wall is full.
const rounds = (predicate, cap) => {
  for (let round = 0; chosen.length < LIMIT && cap(); round += 1) {
    let added = 0;
    for (const key of artistKeys) {
      if (chosen.length >= LIMIT) break;
      const bucket = byArtist.get(key).filter(predicate);
      const item = bucket[round];
      if (!item) continue;
      if (push(item)) added += 1;
    }
    if (!added) break;
  }
};
const isPainting = (w) => PAINTING_TYPES.has(w.type);
rounds(isPainting, () => true);
rounds((w) => PAPER_TYPES.has(w.type), () => true);

const out = {
  updatedAt: new Date().toISOString().slice(0, 10),
  source: 'Art Institute of Chicago — public domain (CC0 data)',
  note: 'Paintings and works on paper from the Art Institute of Chicago open API. Images cached locally in data/art/.',
  artworks: chosen,
};
await writeFile(join(HERE, '..', 'data', 'artworks.json'), `${JSON.stringify(out, null, 1)}\n`);
const paintingCount = chosen.filter((w) => PAINTING_TYPES.has(w.type)).length;
console.log(`works: ${chosen.length} (paintings ${paintingCount}) from ${works.size} candidates (scanned ${scanned} rows) · artists ${byArtist.size}`);
