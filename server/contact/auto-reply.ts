import { REPLY_COPY, ReplyCopy } from './copy';
import {
  ADDRESS,
  COLOR,
  escapeHtml,
  logo,
  ltrLink,
  page,
  PHONE,
  row,
  SITE,
  TAGLINE,
} from './layout';
import { Submission } from './validate';

const QUOTE_LENGTH = 300;
const LINK = /(?:https?:\/\/|www\.)\S+|(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?|\S+@\S+/gi;
const OWNER = 'Mohammad Ali Shikhi';
const TEL = `tel:${PHONE.replace(/\s/g, '')}`;
const HOST = 'www.avestatech.nl';

/**
 * The visitor's own words, cut short and without links: anyone can type someone else's address
 * into the form, so this mail must be useless for carrying their advertising.
 */
function quoteOf(message: string): string {
  const safe = message.replace(LINK, '[…]');
  return safe.length > QUOTE_LENGTH ? `${safe.slice(0, QUOTE_LENGTH).trimEnd()}…` : safe;
}

/** The part that differs per form: the message back, or the score that was asked for. */
function recap(submission: Submission, copy: ReplyCopy): [string, string] {
  return submission.form === 'contact'
    ? [copy.yourMessage, quoteOf(submission.message)]
    : [copy.yourScore, `${submission.percent}%`];
}

function intro(copy: ReplyCopy, [label, value]: [string, string]): string {
  const title = `<div style="background-color:${COLOR.cream};border-top:5px solid ${COLOR.gold};border-radius:8px;padding:18px 16px;text-align:center"><div style="font-size:13px;color:#B08D4A">${copy.eyebrow}</div><div style="font-size:24px;font-weight:bold;color:${COLOR.navy};padding-top:6px">${copy.heading}</div></div>`;
  const quote = `<div style="font-size:12px;color:${COLOR.muted}">${label}</div><div dir="auto" style="background-color:${COLOR.cream};border-radius:8px;padding:12px 14px;word-break:break-word">${escapeHtml(value).replace(/\n/g, '<br>')}</div>`;
  const call = ltrLink(TEL, PHONE, 'font-weight:bold');
  return (
    row(title, 'padding-top:24px') +
    row(`<p>${copy.hello}</p><p>${copy.received}</p><p>${copy.about}</p>`) +
    row(`<p style="margin:0">${copy.urgent} ${call}.</p>`) +
    row(quote)
  );
}

function outro(copy: ReplyCopy): string {
  const button = `<a href="${SITE}" style="display:inline-block;background-color:${COLOR.navy};color:#E3C27A;font-size:17px;font-weight:bold;text-decoration:none;padding:13px 30px;border:2px solid ${COLOR.gold};border-radius:28px">${copy.button}</a>`;
  const chips = copy.services
    .map(
      (service) =>
        `<span style="display:inline-block;margin:4px;padding:7px 14px;border:1px solid #D5DAE3;border-radius:18px;background-color:${COLOR.cream};font-size:14px">${service}</span>`,
    )
    .join('');
  const contacts = [
    ltrLink(TEL, PHONE),
    ltrLink(`mailto:${ADDRESS}`, ADDRESS),
    ltrLink(SITE, HOST),
  ].join(' &nbsp;|&nbsp; ');
  const signature = `<div>${copy.regards}</div><table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:10px"><tr><td style="padding:0 8px">${logo(72)}</td><td style="padding:0 8px"><div style="font-size:17px;font-weight:bold;color:${COLOR.navy}">${OWNER}</div><div style="color:${COLOR.gold}">AVESTA TECH</div><div dir="ltr" style="font-size:13px;color:${COLOR.muted}">${TAGLINE}</div><div style="font-size:13px">${contacts}</div></td></tr></table>`;
  const footer = `<tr><td style="background-color:${COLOR.cream};border:1px solid ${COLOR.line};padding:16px 24px;text-align:center;border-radius:0 0 10px 10px;font-size:12px;color:${COLOR.muted}">${ltrLink(SITE, HOST, 'font-weight:bold')}<br>&copy; Avesta Tech. ${copy.rights}</td></tr>`;
  return (
    row(button, 'text-align:center') +
    row(chips, 'text-align:center') +
    row(signature, `border-top:1px solid ${COLOR.line};padding-top:18px;padding-bottom:18px`) +
    footer
  );
}

export function autoReplyHtml(submission: Submission): string {
  const copy = REPLY_COPY[submission.lang];
  const dir = submission.lang === 'ar' ? 'rtl' : 'ltr';
  return page(submission.lang, dir, intro(copy, recap(submission, copy)) + outro(copy));
}

export function autoReplyText(submission: Submission): string {
  const copy = REPLY_COPY[submission.lang];
  const [label, value] = recap(submission, copy);
  return [
    copy.hello,
    '',
    copy.received,
    '',
    copy.about,
    '',
    `${copy.urgent} ${PHONE}.`,
    '',
    `${label}:`,
    value,
    '',
    copy.regards,
    OWNER,
    'Avesta Tech',
    `${PHONE} | ${ADDRESS} | ${SITE}`,
  ].join('\n');
}
