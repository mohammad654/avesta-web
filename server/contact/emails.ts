import { autoReplyHtml, autoReplyText } from './auto-reply';
import { REPLY_COPY } from './copy';
import { ADDRESS } from './layout';
import { notificationHtml, notificationText, subjectOf } from './notification';
import { Email } from './resend';
import { Submission } from './validate';

const REPLY_FROM = `Avesta Tech <${ADDRESS}>`;
/** Its own sender address, so the inbox's auto-responder is not handed a mail "from itself". */
const NOTIFY_FROM = 'Avesta Tech website <website@avestatech.nl>';
/** Marks both mails as machine-sent, so auto-responders can leave them alone. */
const AUTOMATED = { 'Auto-Submitted': 'auto-generated' };

export function notification(submission: Submission): Email {
  return {
    from: NOTIFY_FROM,
    to: ADDRESS,
    reply_to: submission.email,
    subject: subjectOf(submission),
    html: notificationHtml(submission),
    text: notificationText(submission),
    headers: AUTOMATED,
  };
}

export function autoReply(submission: Submission): Email {
  return {
    from: REPLY_FROM,
    to: submission.email,
    reply_to: ADDRESS,
    subject: REPLY_COPY[submission.lang].subject,
    html: autoReplyHtml(submission),
    text: autoReplyText(submission),
    headers: AUTOMATED,
  };
}
