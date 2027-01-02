/** The shared frame of both e-mails: tables and inline styles, because mail clients. */
export const COLOR = {
  navy: '#0E1A33',
  gold: '#C9A461',
  cream: '#FAF7F0',
  ink: '#1b2438',
  muted: '#55607a',
  line: '#E3E6EC',
} as const;

export const SITE = 'https://avestatech.nl/';
export const ADDRESS = 'info@avestatech.nl';
export const PHONE = '+31 6 12161341';
/** The full logo as PNG: mail clients do not show SVG. */
const LOGO = `${SITE}assets/brand/avesta-logo-email.png`;
/** Large enough to read the name, small enough to keep the heading on one line on a phone. */
const LOGO_SIZE = 80;
export const TAGLINE = 'Test Automation · Software Engineering · Consulting';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ESCAPES[char]!);
}

/** A phone number or address stays left to right inside Arabic text. */
export function ltrLink(href: string, label: string, style = ''): string {
  return `<a href="${href}" dir="ltr" style="color:${COLOR.navy};text-decoration:none;unicode-bidi:embed;${style}">${label}</a>`;
}

export function row(content: string, style = ''): string {
  return `<tr><td style="background-color:#FFFFFF;padding:8px 24px;${style}">${content}</td></tr>`;
}

export function logo(): string {
  return `<img src="${LOGO}" width="${LOGO_SIZE}" height="${LOGO_SIZE}" alt="Avesta Tech" style="display:block;border:2px solid ${COLOR.gold};border-radius:10px">`;
}

function header(): string {
  return `<tr><td style="background-color:${COLOR.navy};padding:22px 24px;border-radius:10px 10px 0 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="padding-inline-end:16px;padding-right:16px">${logo()}</td><td><div dir="ltr" style="font-size:22px;font-weight:bold;color:#FFFFFF;letter-spacing:1px">AVESTA TECH <span style="color:${COLOR.gold}">&mdash;</span></div><div dir="ltr" style="font-size:13px;color:#C8CEDB;padding-top:4px">${TAGLINE}</div></td></tr></table></td></tr>`;
}

export function page(lang: string, dir: 'ltr' | 'rtl', rows: string): string {
  return `<!DOCTYPE html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:16px 8px;background-color:${COLOR.cream}"><table role="presentation" dir="${dir}" width="100%" cellpadding="0" cellspacing="0" align="center" style="width:100%;max-width:640px;margin:0 auto;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:${COLOR.ink};text-align:${dir === 'rtl' ? 'right' : 'left'}">${header()}${rows}</table></body></html>`;
}
