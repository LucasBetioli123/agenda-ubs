import { useCallback, useEffect, useState } from "react";
import { ErroApi, type Agenda, type Api, type Horario, type Paciente, type Profissional } from "./api";

const hoje = () => new Date().toLocaleDateString("sv-SE"); // YYYY-MM-DD no fuso local

export function App({ api, dataInicial = hoje() }: { api: Api; dataInicial?: string }) {
  const [profissionais, setProfissionais] = useState<Profissional[]>([]);
  const [profissionalId, setProfissionalId] = useState<number>();
  const [data, setData] = useState(dataInicial);
  const [agenda, setAgenda] = useState<Agenda>();
  const [selecionado, setSelecionado] = useState<Horario>();
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string }>();

  useEffect(() => {
    api.profissionais().then((ps) => {
      setProfissionais(ps);
      setProfissionalId(ps[0]?.id);
    });
  }, [api]);

  const carregar = useCallback(async () => {
    if (!profissionalId) return;
    setAgenda(await api.agenda(data, profissionalId));
  }, [api, data, profissionalId]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  async function executar(acao: () => Promise<unknown>, sucesso: string) {
    try {
      await acao();
      setMensagem({ tipo: "ok", texto: sucesso });
      setSelecionado(undefined);
    } catch (e) {
      setMensagem({ tipo: "erro", texto: e instanceof ErroApi ? e.message : "falha de comunicação com o servidor" });
    }
    await carregar();
  }

  const livres = agenda?.horarios.filter((h) => h.livre).length ?? 0;

  return (
    <main>
      <h1>Agenda da UBS</h1>
      <div className="filtros">
        <label>
          Profissional
          <select value={profissionalId ?? ""} onChange={(e) => setProfissionalId(Number(e.target.value))}>
            {profissionais.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} ({p.especialidade})
              </option>
            ))}
          </select>
        </label>
        <label>
          Dia
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </label>
      </div>

      {mensagem && (
        <p role={mensagem.tipo === "erro" ? "alert" : "status"} className={mensagem.tipo}>
          {mensagem.texto}
        </p>
      )}

      {agenda && agenda.horarios.length === 0 && <p>Sem atendimento neste dia.</p>}
      {agenda && agenda.horarios.length > 0 && (
        <>
          <p className="resumo">{livres} horário(s) livre(s) de {agenda.horarios.length}</p>
          <table>
            <thead>
              <tr>
                <th>Horário</th>
                <th>Paciente</th>
                <th>Situação</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {agenda.horarios.map((h) => (
                <tr key={h.inicio} className={h.livre ? "livre" : h.status}>
                  <td>{h.inicio.slice(11)}</td>
                  <td>{h.livre ? "—" : `${h.paciente} · CNS ${h.cns}`}</td>
                  <td>{h.livre ? "livre" : h.status}</td>
                  <td>
                    {h.livre && <button onClick={() => setSelecionado(h)}>Agendar {h.inicio.slice(11)}</button>}
                    {h.status === "agendado" && (
                      <>
                        <button onClick={() => executar(() => api.checkin(h.agendamentoId!), "Chegada registrada")}>
                          Chegou
                        </button>
                        <button
                          onClick={() => {
                            const motivo = window.prompt("Motivo do cancelamento");
                            if (motivo) executar(() => api.cancelar(h.agendamentoId!, motivo), "Consulta cancelada");
                          }}
                        >
                          Cancelar
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {selecionado && profissionalId && (
        <FormAgendar
          horario={selecionado}
          api={api}
          onFechar={() => setSelecionado(undefined)}
          onConfirmar={(p) =>
            executar(() => api.agendar(p.id, profissionalId, selecionado.inicio), `Consulta marcada para ${p.nome}`)
          }
        />
      )}
    </main>
  );
}

function FormAgendar(props: {
  horario: Horario;
  api: Api;
  onFechar: () => void;
  onConfirmar: (p: Paciente) => void;
}) {
  const [cns, setCns] = useState("");
  const [paciente, setPaciente] = useState<Paciente>();
  const [erro, setErro] = useState<string>();

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setErro(undefined);
    setPaciente(undefined);
    try {
      setPaciente(await props.api.buscarPaciente(cns));
    } catch (err) {
      setErro(err instanceof ErroApi ? err.message : "falha ao buscar paciente");
    }
  }

  return (
    <section aria-label="agendar consulta" className="form">
      <h2>Agendar às {props.horario.inicio.slice(11)}</h2>
      <form onSubmit={buscar}>
        <label>
          CNS do paciente
          <input value={cns} onChange={(e) => setCns(e.target.value)} inputMode="numeric" placeholder="15 dígitos" />
        </label>
        <button type="submit">Buscar</button>
        <button type="button" onClick={props.onFechar}>
          Fechar
        </button>
      </form>
      {erro && <p role="alert" className="erro">{erro}</p>}
      {paciente && (
        <p>
          {paciente.nome} (CNS {paciente.cns}){" "}
          <button onClick={() => props.onConfirmar(paciente)}>Confirmar agendamento</button>
        </p>
      )}
    </section>
  );
}
