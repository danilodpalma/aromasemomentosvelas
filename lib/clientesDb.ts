// lib/clientesDb.ts
// Acesso ao banco do cadastro de clientes (somente nas rotas de API).
import type { Prisma, PrismaClient } from "@prisma/client";
import { HttpError } from "./auth";
import { chaveNome, limparNome } from "./clientes";

type Db = PrismaClient | Prisma.TransactionClient;

/** Procura cliente com o mesmo nome (ignorando acentos/maiúsculas). */
export async function findClienteByNome(db: Db, nome: string, ignorarId?: number) {
  const chave = chaveNome(nome);
  if (!chave) return null;
  const candidatos = await db.cliente.findMany({ select: { id: true, nome: true } });
  return candidatos.find((c) => c.id !== ignorarId && chaveNome(c.nome) === chave) ?? null;
}

/**
 * Cliente da venda: usa o id escolhido na lista, senão procura pelo nome e, se
 * não existir, cadastra uma cliente nova só com o nome.
 */
export async function resolverClienteDaVenda(
  db: Db,
  { clienteId, nome }: { clienteId?: unknown; nome: unknown },
): Promise<{ id: number; nome: string }> {
  const id = Number(clienteId);
  if (Number.isInteger(id) && id > 0) {
    const cliente = await db.cliente.findUnique({ where: { id }, select: { id: true, nome: true } });
    if (cliente && chaveNome(cliente.nome) === chaveNome(nome)) return cliente;
  }
  const nomeLimpo = limparNome(nome);
  if (!nomeLimpo) throw new HttpError(400, "Informe o nome da cliente.");
  const existente = await findClienteByNome(db, nomeLimpo);
  if (existente) return existente;
  return db.cliente.create({ data: { nome: nomeLimpo }, select: { id: true, nome: true } });
}
