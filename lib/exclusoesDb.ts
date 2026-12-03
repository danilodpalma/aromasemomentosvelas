// lib/exclusoesDb.ts
// Registro de exclusões no banco (somente nas rotas de API).
import type { NextApiRequest } from "next";
import type { Prisma, PrismaClient } from "@prisma/client";
import { getAuthUser, HttpError } from "./auth";
import { MOTIVO_MINIMO, validarMotivo } from "./exclusoes";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Motivo enviado pela tela (corpo JSON { motivo } ou ?motivo=). Sem motivo
 * válido a exclusão é recusada antes de qualquer alteração.
 */
export function exigirMotivo(req: NextApiRequest): string {
  const bruto = req.body?.motivo ?? (Array.isArray(req.query.motivo) ? req.query.motivo[0] : req.query.motivo);
  const motivo = validarMotivo(bruto);
  if (!motivo) {
    throw new HttpError(400, `Informe o motivo da exclusão (mínimo ${MOTIVO_MINIMO} letras).`);
  }
  return motivo;
}

/** Datas viram texto ISO para caber no JSON da cópia. */
function copiaDosDados(dados: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(dados ?? null)) ?? {};
}

export async function registrarExclusao(
  db: Db,
  req: NextApiRequest,
  {
    entidade,
    registroId,
    descricao,
    motivo,
    dados,
  }: { entidade: string; registroId?: number | null; descricao: string; motivo: string; dados: unknown },
) {
  const usuario = getAuthUser(req);
  await db.exclusao.create({
    data: {
      entidade,
      registroId: registroId ?? null,
      descricao: descricao.slice(0, 300),
      motivo,
      dados: copiaDosDados(dados),
      usuarioEmail: usuario?.email ?? null,
      usuarioNome: usuario?.name ?? null,
    },
  });
}
