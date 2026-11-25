// Facts only the owner can supply. Everything else the assistant knows comes from the
// live v2_ content (see knowledge.ts). Replace each TODO(owner) before going live.

export const OWNER = {
  /** Services the assistant may mention. TODO(owner): confirm the list and wording. */
  services: [
    'Pembuatan aplikasi web (sistem internal, dashboard admin, HRIS/ERP, company profile)',
    'Desain grafis dan konten media sosial',
    'IT support: perbaikan laptop/ponsel, upgrade RAM/SSD, instalasi Windows/Linux, jaringan',
  ],

  /**
   * Pricing policy. TODO(owner): publish ranges or keep it "on request".
   * Until filled, the assistant must not quote any price.
   */
  pricing: 'Harga tidak dipublikasikan; diberikan setelah kebutuhan dibahas langsung.',

  /** How an order works. TODO(owner): confirm the steps. */
  orderFlow: 'Ceritakan kebutuhan lewat formulir kontak atau email, lalu pemilik membalas untuk membahas lingkup, waktu, dan biaya.',

  /** Reply hours. TODO(owner): fill in real hours and timezone. */
  replyHours: 'TODO(owner)',

  /** Shown when every provider fails. Also overridable with OWNER_CONTACT_TEXT. */
  contact: 'formulir kontak di allend.site/contact',
};

export const ownerContact = () => process.env.OWNER_CONTACT_TEXT?.trim() || OWNER.contact;
