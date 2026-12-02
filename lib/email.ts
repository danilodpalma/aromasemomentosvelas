// lib/email.ts
import nodemailer from "nodemailer";
import { Resend } from "resend";

// Provedor de envio:
// 1) Gmail (SMTP com senha de app) — usado quando GMAIL_USER e
//    GMAIL_APP_PASSWORD estão definidas. Entrega para qualquer destinatário.
// 2) Resend — alternativa para quando houver domínio próprio verificado.
//    Sem domínio verificado, o Resend só entrega pro e-mail dono da conta.

const GMAIL_USER = process.env.GMAIL_USER;
// A senha de app do Google é exibida com espaços ("abcd efgh ..."); removemos.
const GMAIL_APP_PASSWORD = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");

const gmailTransport =
  GMAIL_USER && GMAIL_APP_PASSWORD
    ? nodemailer.createTransport({
        service: "gmail",
        auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
      })
    : null;

const resend = process.env.RESEND_API_KEY
  ? new Resend(process.env.RESEND_API_KEY)
  : null;

const FROM_NAME = "Aromas e Momentos";

function buildLoginCodeHtml(code: string) {
  return `
      <div style="font-family: sans-serif; max-width: 420px; margin: 0 auto;">
        <h2 style="color: #6b3b12;">Aromas e Momentos</h2>
        <p>Use o código abaixo para entrar no sistema:</p>
        <p style="font-size: 32px; font-weight: bold; letter-spacing: 6px; color: #a76f4b;">
          ${code}
        </p>
        <p style="color: #6b7280; font-size: 13px;">
          Esse código expira em 10 minutos. Se você não pediu esse acesso, pode ignorar este e-mail.
        </p>
      </div>
    `;
}

export async function sendLoginCodeEmail(
  to: string,
  code: string,
): Promise<{ delivered: boolean }> {
  const subject = "Seu código de acesso - Aromas e Momentos";
  const html = buildLoginCodeHtml(code);

  if (gmailTransport) {
    try {
      await gmailTransport.sendMail({
        from: `"${FROM_NAME}" <${GMAIL_USER}>`,
        to,
        subject,
        html,
        text: `Seu código de acesso: ${code}\n\nEsse código expira em 10 minutos.`,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Falha ao enviar e-mail pelo Gmail: ${message}`);
    }
    return { delivered: true };
  }

  if (!resend) {
    throw new Error(
      "Nenhum provedor de e-mail configurado. Defina GMAIL_USER e GMAIL_APP_PASSWORD (ou RESEND_API_KEY).",
    );
  }

  const { error } = await resend.emails.send({
    from: process.env.EMAIL_FROM || `${FROM_NAME} <onboarding@resend.dev>`,
    to,
    subject,
    html,
  });

  if (error) {
    // Limitação do modo de teste do Resend (sem domínio verificado): só
    // entrega pro e-mail dono da conta. Não travamos o login; quem chamou
    // decide o que fazer.
    const message = error.message || "";
    if (message.includes("You can only send testing emails")) {
      return { delivered: false };
    }
    throw new Error(`Falha ao enviar e-mail: ${message || JSON.stringify(error)}`);
  }

  return { delivered: true };
}
