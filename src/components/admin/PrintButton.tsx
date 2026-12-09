'use client';

/** Opens the browser's print dialog; "Save as PDF" there produces the portfolio file. */
export function PrintButton() {
  return (
    <button type="button" className="btn" onClick={() => window.print()}>
      Cetak / simpan PDF
    </button>
  );
}
