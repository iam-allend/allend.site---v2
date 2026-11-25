// Cheap, deterministic language guess for the visitor's last message.
// Models sometimes answer English questions in Indonesian when the knowledge block mixes
// both languages, so the orchestrator states the reply language explicitly.

export type Lang = 'id' | 'en';

const ID_WORDS = new Set([
  'apa', 'apakah', 'siapa', 'bagaimana', 'gimana', 'berapa', 'kapan', 'dimana', 'di', 'mana', 'kenapa', 'mengapa',
  'yang', 'dan', 'atau', 'dengan', 'untuk', 'saya', 'aku', 'kamu', 'anda', 'bisa', 'tidak', 'nggak', 'gak', 'ada',
  'ini', 'itu', 'sudah', 'belum', 'mau', 'ingin', 'tolong', 'pernah', 'buat', 'bikin', 'harga', 'jasa', 'kak', 'mas',
  'halo', 'terima', 'kasih', 'dong', 'ya', 'juga', 'saja', 'aja', 'pemilik', 'proyek', 'cara',
]);
const EN_WORDS = new Set([
  'what', 'who', 'how', 'when', 'where', 'why', 'which', 'is', 'are', 'the', 'a', 'an', 'and', 'or', 'with', 'for',
  'you', 'your', 'i', 'can', 'could', 'do', 'does', 'did', 'not', 'have', 'has', 'this', 'that', 'want', 'please',
  'hello', 'hi', 'thanks', 'thank', 'price', 'owner', 'project', 'work', 'open', 'any', 'tell', 'me', 'about',
]);

/** Returns the dominant language of `text`, or `fallback` when it can't tell. */
export function detectLang(text: string, fallback: Lang = 'id'): Lang {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  let id = 0;
  let en = 0;
  for (const w of words) {
    if (ID_WORDS.has(w)) id++;
    if (EN_WORDS.has(w)) en++;
  }
  if (id === en) return fallback;
  return id > en ? 'id' : 'en';
}

export const replyLanguageRule = (lang: Lang) =>
  lang === 'en'
    ? 'REPLY LANGUAGE: the visitor wrote in English. Answer in English only.'
    : 'REPLY LANGUAGE: the visitor wrote in Indonesian. Answer in Indonesian only.';
