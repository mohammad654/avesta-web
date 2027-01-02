import { Lang } from './validate';

export interface ReplyCopy {
  subject: string;
  eyebrow: string;
  heading: string;
  hello: string;
  received: string;
  about: string;
  urgent: string;
  yourMessage: string;
  yourScore: string;
  button: string;
  regards: string;
  services: [string, string, string];
  rights: string;
}

/** English is the text of the live thank-you e-mail. NL and AR need a native reader. */
export const REPLY_COPY: Record<Lang, ReplyCopy> = {
  en: {
    subject: 'Thanks for contacting Avesta Tech',
    eyebrow: 'THANK YOU FOR YOUR MESSAGE',
    heading: 'Thank you for contacting Avesta Tech',
    hello: 'Hello,',
    received: 'Thank you for your message. I have received it and will reply within 1 working day.',
    about: 'Avesta Tech helps teams with test automation, software engineering and consulting.',
    urgent: 'If it is urgent, you can call me at',
    yourMessage: 'Your message',
    yourScore: 'Your CRA self-check score',
    button: 'Visit Website',
    regards: 'Kind regards,',
    services: ['Test Automation', 'Software Engineering', 'Consulting'],
    rights: 'All rights reserved.',
  },
  nl: {
    subject: 'Bedankt voor je bericht aan Avesta Tech',
    eyebrow: 'BEDANKT VOOR JE BERICHT',
    heading: 'Bedankt dat je contact opneemt met Avesta Tech',
    hello: 'Hallo,',
    received: 'Bedankt voor je bericht. Ik heb het ontvangen en antwoord binnen 1 werkdag.',
    about: 'Avesta Tech helpt teams met testautomatisering, software engineering en consultancy.',
    urgent: 'Heeft het haast? Dan kun je me bellen op',
    yourMessage: 'Je bericht',
    yourScore: 'Je score op de CRA-zelfcheck',
    button: 'Bezoek de website',
    regards: 'Met vriendelijke groet,',
    services: ['Testautomatisering', 'Software Engineering', 'Consultancy'],
    rights: 'Alle rechten voorbehouden.',
  },
  ar: {
    subject: 'شكرًا لتواصلك مع Avesta Tech',
    eyebrow: 'شكرًا على رسالتك',
    heading: 'شكرًا لتواصلك مع Avesta Tech',
    hello: 'مرحبًا،',
    received: 'شكرًا على رسالتك. لقد استلمتها وسأرد خلال يوم عمل واحد.',
    about: 'تساعد Avesta Tech الفرق في أتمتة الاختبارات وهندسة البرمجيات والاستشارات.',
    urgent: 'إذا كان الأمر عاجلًا، يمكنك الاتصال بي على',
    yourMessage: 'رسالتك',
    yourScore: 'نتيجتك في الفحص الذاتي لقانون CRA',
    button: 'زيارة الموقع',
    regards: 'مع أطيب التحيات،',
    services: ['أتمتة الاختبارات', 'هندسة البرمجيات', 'الاستشارات'],
    rights: 'جميع الحقوق محفوظة.',
  },
};
