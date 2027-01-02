import { COLOR, escapeHtml, page, row } from './layout';
import { Submission } from './validate';

export function subjectOf(submission: Submission): string {
  return submission.form === 'contact'
    ? `New enquiry: ${submission.need} – ${submission.name}`
    : `New enquiry: CRA self-check result – ${submission.email}`;
}

/** Only what a reply needs. The form's own bookkeeping (kind, consent) is not shown. */
function fields(submission: Submission): [string, string][] {
  if (submission.form === 'contact') {
    return [
      ['Name', submission.name],
      ['Email', submission.email],
      ['Company', submission.company || '–'],
      ['Need', submission.need],
      ['Message', submission.message],
    ];
  }
  return [
    ['Email', submission.email],
    ['Score', `${submission.percent}% (${submission.band})`],
    ['Answers', submission.answers.map(([q, a]) => `Question ${q}: option ${a}`).join('\n')],
  ];
}

export function notificationHtml(submission: Submission): string {
  const tag = `<span style="display:inline-block;padding:3px 10px;border:1px solid ${COLOR.gold};border-radius:12px;background-color:${COLOR.cream};font-size:12px">${submission.lang.toUpperCase()}</span>`;
  const heading = `<div style="font-size:22px;font-weight:bold;color:${COLOR.navy}">New enquiry ${tag}</div>`;
  const rows = fields(submission).map(([label, value]) =>
    row(
      `<div style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:${COLOR.gold};font-weight:bold">${label}</div><div dir="auto" style="white-space:pre-wrap;word-break:break-word;border-bottom:1px solid ${COLOR.line};padding:2px 0 8px">${escapeHtml(value).replace(/\n/g, '<br>')}</div>`,
    ),
  );
  return page(
    'en',
    'ltr',
    row(heading, 'padding-top:24px') +
      rows.join('') +
      row('Reply to this email to answer directly.', `font-size:13px;color:${COLOR.muted}`),
  );
}

export function notificationText(submission: Submission): string {
  const lines = fields(submission).map(([label, value]) => `${label}: ${value}`);
  return [`New enquiry [${submission.lang.toUpperCase()}]`, '', ...lines].join('\n');
}
