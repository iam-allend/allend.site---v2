// Lightweight emphasis for content typed in the admin: *words between asterisks* stand out.
// Skills: a name written fully as *Name* is a key skill (accent chip).

/** Wraps the parts between *asterisks* with <em>. */
export function emphasise(text: string) {
  return text.split(/\*(.+?)\*/g).map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

/** "*Next.js*" → { name: "Next.js", key: true } */
export function keySkill(text: string) {
  const m = /^\s*\*(.+)\*\s*$/.exec(text);
  return m ? { name: m[1], key: true } : { name: text, key: false };
}
