// pages/api/ambiente.ts
// Diz à faixa de ambiente (components/Layout.tsx) qual banco o `npm run dev`
// está usando. Em produção não expõe nada: responde só { ambiente: "producao" }.
import fs from "fs";
import path from "path";
import type { NextApiRequest, NextApiResponse } from "next";

/** Projeto do Supabase na URL ("postgres.<ref>" → "<ref>"). */
function projetoDaUrl(url: string | undefined) {
  try {
    const usuario = new URL(String(url)).username;
    return usuario.includes(".") ? usuario.split(".").slice(1).join(".") : new URL(String(url)).hostname;
  } catch {
    return null;
  }
}

/** DATABASE_URL de .env.producao (existe só no computador de desenvolvimento). */
function urlProducaoLocal() {
  const arquivo = path.join(process.cwd(), ".env.producao");
  if (!fs.existsSync(arquivo)) return null;
  const linha = fs
    .readFileSync(arquivo, "utf8")
    .split(/\r?\n/)
    .find((l) => /^DATABASE_URL\s*=/.test(l));
  return linha ? linha.slice(linha.indexOf("=") + 1).trim().replace(/^"|"$/g, "") : null;
}

export default function handler(_req: NextApiRequest, res: NextApiResponse) {
  if (process.env.NODE_ENV === "production") {
    return res.status(200).json({ ambiente: "producao" });
  }
  const atual = projetoDaUrl(process.env.DATABASE_URL);
  const producao = projetoDaUrl(urlProducaoLocal() ?? undefined);
  return res.status(200).json({
    ambiente: "desenvolvimento",
    // true = o dev local está ligado ao banco de PRODUÇÃO (perigo).
    bancoProducao: Boolean(atual && producao && atual === producao),
    // false = não há .env.producao para comparar.
    conferido: Boolean(producao),
  });
}
