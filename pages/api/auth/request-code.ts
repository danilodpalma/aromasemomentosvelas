// pages/api/auth/request-code.ts
import { NextApiRequest, NextApiResponse } from "next";
import bcrypt from "bcryptjs";
import { prisma } from "../../../lib/prisma";
import { withApiErrorHandling } from "../../../lib/api";
import { sendLoginCodeEmail } from "../../../lib/email";

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000)); // 6 dígitos
}

export default withApiErrorHandling(async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    return res.status(405).json({ message: "Método não permitido" });
  }

  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ message: "Informe o e-mail." });
  }

  const normalizedEmail = String(email).toLowerCase().trim();

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  // Resposta genérica sempre, pra não revelar se o e-mail está cadastrado.
  const genericResponse = {
    message: "Se o e-mail estiver cadastrado, um código foi enviado.",
  };

  if (!user) {
    return res.status(200).json(genericResponse);
  }

  const code = generateCode();
  const codeHash = await bcrypt.hash(code, 10);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutos

  // Invalida códigos anteriores ainda não usados desse e-mail.
  await prisma.loginCode.updateMany({
    where: { email: normalizedEmail, used: false },
    data: { used: true },
  });

  await prisma.loginCode.create({
    data: { email: normalizedEmail, codeHash, expiresAt },
  });

  const { delivered } = await sendLoginCodeEmail(normalizedEmail, code);

  if (!delivered) {
    // Modo de teste do Resend (sem domínio verificado): não entregou de
    // verdade. Só em desenvolvimento local mostramos o código no terminal;
    // em produção nunca registramos códigos de acesso em log.
    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[DEV - e-mail não entregue] Código de acesso para ${normalizedEmail}: ${code}`,
      );
    } else {
      console.warn(
        `[e-mail não entregue] Código de acesso para ${normalizedEmail} não foi enviado (Resend em modo de teste).`,
      );
    }
  }

  return res.status(200).json(genericResponse);
});
