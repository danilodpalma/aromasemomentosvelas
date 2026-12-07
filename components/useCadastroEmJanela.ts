// components/useCadastroEmJanela.ts
// Estado padrão de um cadastro em janela (JanelaCadastro): abrir para novo ou
// edição, saber se há alterações não salvas, travar o salvar contra clique
// repetido e guardar o erro para mostrar dentro da janela.
import { useRef, useState } from "react";

export function useCadastroEmJanela<T>(vazio: () => T) {
  const [aberto, setAberto] = useState(false);
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [form, setForm] = useState<T>(vazio);
  const [inicial, setInicial] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const travado = useRef(false);

  function abrirNovo(valores: T = vazio()) {
    setEditandoId(null);
    setForm(valores);
    setInicial(JSON.stringify(valores));
    setErro("");
    setAberto(true);
  }

  function abrirEdicao(id: number, valores: T) {
    setEditandoId(id);
    setForm(valores);
    setInicial(JSON.stringify(valores));
    setErro("");
    setAberto(true);
  }

  function fechar() {
    setAberto(false);
    setEditandoId(null);
    setForm(vazio());
    setErro("");
  }

  /**
   * Executa o salvar uma vez só (ignora cliques enquanto o anterior não
   * terminou). A função devolve a mensagem de erro, ou null se deu certo —
   * nesse caso a janela fecha.
   */
  async function salvar(acao: () => Promise<string | null>) {
    if (travado.current) return;
    travado.current = true;
    setSalvando(true);
    setErro("");
    try {
      const falha = await acao();
      if (falha) setErro(falha);
      else fechar();
    } catch {
      setErro("Não foi possível salvar: verifique a conexão e tente de novo.");
    } finally {
      travado.current = false;
      setSalvando(false);
    }
  }

  return {
    aberto,
    editandoId,
    form,
    setForm,
    salvando,
    erro,
    setErro,
    alterado: aberto && JSON.stringify(form) !== inicial,
    abrirNovo,
    abrirEdicao,
    fechar,
    salvar,
  };
}

/** Lê a mensagem de erro da API (ou um texto padrão). */
export async function erroDaResposta(res: Response, padrao: string) {
  try {
    const data = await res.json();
    return typeof data?.error === "string" ? data.error : padrao;
  } catch {
    return padrao;
  }
}
