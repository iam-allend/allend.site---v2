// Bit's vocabulary. Short, a little nerdy, cheerful by default with a short fuse when poked.
import type { I18n } from '@/lib/i18n';

const l = (id: string, en: string): I18n => ({ id, en });

export const LINES = {
  hello: [l('Halo! Aku Bit.', "Hi! I'm Bit."), l('Eh, ada tamu!', 'Oh, a visitor!')],
  thoughts: [
    l('Hmm, padding ini kurang 2px.', 'Hmm, this padding is 2px short.'),
    l('Query-nya sudah pakai index, aman.', 'That query uses an index. Nice.'),
    l('Kopi dulu, baru deploy.', 'Coffee first, then deploy.'),
    l('Siapa yang naruh console.log di sini?', 'Who left a console.log here?'),
    l('Ada pertanyaan? Klik tombol di bawahku.', 'Questions? Click the button under me.'),
    l('Aku bisa diangkat, lho.', 'You can pick me up, you know.'),
  ],
  route: {
    home: [l('Selamat datang di ALLEND!', 'Welcome to ALLEND!')],
    work: [l('Ini daftar karyanya. Silakan pilih.', 'Here is the work. Take your pick.')],
    project: [l('Coba lihat foto-fotonya.', 'Have a look at the screenshots.'), l('Yang ini seru dibuatnya.', 'This one was fun to build.')],
    about: [l('Kenalan dulu, yuk.', "Let's get acquainted.")],
    contact: [l('Mau kerja sama? Tulis saja.', 'Want to work together? Just write.')],
  },
  content: {
    project: [l('Klik untuk lihat detailnya.', 'Click to see the details.'), l('Itu salah satu favoritku.', "That's one of my favourites.")],
    external: [l('Itu membuka tab baru.', 'That opens a new tab.')],
    email: [l('Langsung ke email, praktis.', 'Straight to email. Handy.')],
    form: [l('Isi saja, nanti dibalas.', "Fill it in, you'll get a reply.")],
    cta: [l('Tombol itu aman, kok.', "That button's safe, promise.")],
    image: [l('Rapi, kan?', 'Neat, right?')],
  },
  chat: {
    open: [l('Siap! Tanya apa saja.', 'Ready! Ask away.')],
    replied: [l('Sudah kujawab.', 'Answered!')],
    error: [l('Aduh, otakku lagi lambat.', 'Oops, my brain is lagging.')],
  },
  scrolled: [l('Pelan-pelan scroll-nya!', 'Easy on the scroll!'), l('Whoaaa!', 'Whoaaa!')],
  held: [l('Hei! Turunkan aku!', 'Hey! Put me down!'), l('Waaa, tinggi!', 'Whoa, high up!')],
  landed: [l('Aduh… lantainya retak.', 'Ouch… cracked the floor.'), l('Mendarat sempurna! Kurang lebih.', 'Perfect landing! More or less.')],
  poke: [l('Hehe, geli!', 'Hehe, that tickles!'), l('Halo juga!', 'Hello to you too!'), l('Hop!', 'Hop!')],
  annoyed: [l('Hei, sudah ya.', 'Hey, that is enough.'), l('Aku lagi kerja, lho.', "I'm working here.")],
  angry: [l('CUKUP! Aku marah!', "THAT'S IT! I'm mad!"), l('Grrr… 404 kesabaran tidak ditemukan.', 'Grrr… 404 patience not found.')],
  forgive: [l('Ya sudah, aku maafkan.', 'Fine. You are forgiven.')],
  wake: [l('Eh! Aku tidak tidur kok.', "Huh! I wasn't sleeping."), l('Lima menit lagi…', 'Five more minutes…')],
  dark: [l('Siapa yang matikan lampu?!', 'Who turned off the lights?!')],
  light: [l('Aduh, silau!', 'Argh, too bright!')],
  langEn: [l('Oh, sekarang bahasa Inggris?', 'English now? Cool.')],
  langId: [l('Balik ke bahasa Indonesia, sip.', 'Back to Indonesian, nice.')],
  bye: [l('Oke, aku istirahat dulu.', 'Okay, taking a break.')],
};

export type RouteKind = keyof typeof LINES.route;
export type ContentKind = keyof typeof LINES.content;

export function routeKind(path: string): RouteKind | null {
  if (path === '/') return 'home';
  if (path === '/portfolio') return 'work';
  if (path.startsWith('/portfolio/')) return 'project';
  if (path.startsWith('/about')) return 'about';
  if (path.startsWith('/contact')) return 'contact';
  return null;
}

/** What the pointer is resting on, most specific first. */
export const CONTENT_KINDS: [string, ContentKind][] = [
  ['a[href^="/portfolio/"]', 'project'],
  ['a[href^="mailto:"]', 'email'],
  ['a[href^="http"]', 'external'],
  ['input:not([type=hidden]), textarea', 'form'],
  ['.btn', 'cta'],
  ['img', 'image'],
];
