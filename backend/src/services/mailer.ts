import { Resend } from "resend";

export interface Mail {
  from: string;
  to: string;
  subject: string;
  html: string;
}

/** Même contrat que Resend : l'échec est renvoyé dans `error`, sans exception. */
export type MailSender = (mail: Mail) => Promise<{ error: { name: string } | null }>;

let resend: Resend | undefined;
let customSender: MailSender | undefined;

const sendWithResend: MailSender = async (mail) => {
  resend ??= new Resend(process.env.RESEND_API_KEY);
  return resend.emails.send(mail);
};

/** Remplace l'envoi réel (tests). */
export const setMailSender = (sender: MailSender | undefined): void => {
  customSender = sender;
};

export const isMailConfigured = (): boolean =>
  Boolean(
    process.env.FRONTEND_URL && (customSender || process.env.RESEND_API_KEY),
  );

export const sendMail = async (mail: Mail): Promise<void> => {
  const { error } = await (customSender ?? sendWithResend)(mail);
  if (error) {
    // Seul le nom est repris : le message peut contenir une adresse e-mail.
    throw new Error(`Envoi refusé par le service d'e-mail (${error.name})`);
  }
};
