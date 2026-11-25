// Bit's drawing, shared by the roaming mascot and the chat avatar. Moods are CSS classes.
export const BIT_SVG = `
<svg viewBox="0 0 64 64" aria-hidden="true">
  <g stroke="currentColor" stroke-width="3.2" stroke-linecap="round">
    <path class="limb leg leg-l" d="M26 48v9"/><path class="limb leg leg-r" d="M38 48v9"/>
  </g>
  <g stroke="currentColor" stroke-width="3" stroke-linecap="round">
    <path class="limb arm-l" d="M14 34l-6 6"/><path class="limb arm-r" d="M50 34l6 6"/>
  </g>
  <path d="M32 18v-7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
  <circle class="bulb" cx="32" cy="9" r="3.4"/>
  <rect x="13" y="18" width="38" height="32" rx="10" fill="currentColor"/>
  <rect class="face" x="18.5" y="23.5" width="27" height="17" rx="5"/>
  <path class="brow brow-l" d="M23.5 26.2h5"/><path class="brow brow-r" d="M35.5 26.2h5"/>
  <g class="eyes">
    <ellipse class="eye" cx="27" cy="31.3" rx="2.5" ry="2.7"/>
    <ellipse class="eye" cx="37" cy="31.3" rx="2.5" ry="2.7"/>
    <path class="eye-x" d="M25 29.3l4 4m0-4l-4 4M35 29.3l4 4m0-4l-4 4"/>
  </g>
  <ellipse class="blush" cx="22.5" cy="36.3" rx="2.2" ry="1.4"/><ellipse class="blush" cx="41.5" cy="36.3" rx="2.2" ry="1.4"/>
  <path class="mouth m-smile" d="M29.5 36.3q2.5 2.2 5 0"/>
  <path class="mouth fill m-grin" d="M28.6 35.6h6.8q-.4 3.6-3.4 3.6t-3.4-3.6z"/>
  <ellipse class="mouth fill m-o" cx="32" cy="37" rx="1.7" ry="2"/>
  <path class="mouth m-frown" d="M29.3 38.4q2.7-2.4 5.4 0"/>
  <path class="mouth m-flat" d="M29.6 37.2h4.8"/>
  <path class="mouth m-wave" d="M28.8 37.4q1-1.2 2.1 0t2.1 0 2.1 0"/>
</svg>`;

/** Chat ↔ mascot signals (window events), so neither module imports the other. */
export type ChatSignal = 'greet' | 'open' | 'close' | 'typing' | 'thinking' | 'replied' | 'error' | 'blocked';
export const CHAT_EVENT = 'bit:chat';
export const signalBit = (signal: ChatSignal) => dispatchEvent(new CustomEvent(CHAT_EVENT, { detail: signal }));
