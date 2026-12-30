import { useEffect, useState, type FormEvent } from "react";
import { ErroApi, type Agenda, type Api, type Horario, type Paciente, type Profissional } from "./api";

const paraISO = (d: Date) => d.toLocaleDateString("sv-SE"); // YYYY-MM-DD no fuso local
const paraData = (iso: string) => new Date(`${iso}T12:00`); // meio-dia: longe de qualquer virada de fuso
const hoje = () => paraISO(new Date());
const hora = (h: Horario) => h.inicio.slice(11);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

function somarDias(iso: string, dias: number) {
  const d = paraData(iso);
  d.setDate(d.getDate() + dias);
  return paraISO(d);
}

/** Segunda a sexta da semana em que a data cai. */
function semanaDe(iso: string) {
  const desdeSegunda = (paraData(iso).getDay() + 6) % 7;
  return [0, 1, 2, 3, 4].map((i) => somarDias(iso, i - desdeSegunda));
}

const dataPorExtenso = (iso: string) =>
  paraData(iso).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

const SITUACAO = { livre: "Livre", agendado: "Agendado", presente: "Chegou", faltou: "Faltou" };
const situacao = (h: Horario) => (h.livre ? "livre" : h.status!);

export function App({ api, dataInicial = hoje() }: { api: Api; dataInicial?: string }) {
  const [profissionais, setProfissionais] = useState<Profissional[]>([]);
  const [profissionalId, setProfissionalId] = useState<number>();
  const [data, setData] = useState(dataInicial);
  const [carregada, setCarregada] = useState<Agenda>();
  const [versao, setVersao] = useState(0); // muda para recarregar a agenda do dia
  const [painel, setPainel] = useState<{ acao: "agendar" | "cancelar"; horario: Horario }>();
  const [enviando, setEnviando] = useState(false);
  const [mensagem, setMensagem] = useState<{ tipo: "ok" | "erro"; texto: string }>();

  const avisarErro = (e: unknown) =>
    setMensagem({
      tipo: "erro",
      texto: e instanceof ErroApi ? e.message : "Sem conexão com o servidor. Confira a rede e recarregue a página.",
    });

  useEffect(() => {
    api.profissionais().then((ps) => {
      setProfissionais(ps);
      setProfissionalId(ps[0]?.id);
    }, avisarErro);
  }, [api]);

  useEffect(() => {
    if (!profissionalId) return;
    let atual = true; // descarta a resposta de um dia que a recepção já deixou para trás
    api.agenda(data, profissionalId).then(
      (a) => atual && setCarregada(a),
      (e) => atual && avisarErro(e),
    );
    return () => {
      atual = false;
    };
  }, [api, data, profissionalId, versao]);

  // Nunca mostra a grade de um profissional ou dia sob a seleção de outro.
  const agenda =
    carregada?.data === data && carregada.profissional.id === profissionalId ? carregada : undefined;
  const profissional = profissionais.find((p) => p.id === profissionalId);
  const livres = agenda?.horarios.filter((h) => h.livre).length ?? 0;

  function mudarPara(novo: { data?: string; profissionalId?: number }) {
    if (novo.data) setData(novo.data);
    if (novo.profissionalId) setProfissionalId(novo.profissionalId);
    setPainel(undefined);
    setMensagem(undefined);
  }

  async function executar(acao: () => Promise<unknown>, sucesso: string) {
    setEnviando(true);
    try {
      await acao();
      setMensagem({ tipo: "ok", texto: sucesso });
      setPainel(undefined);
    } catch (e) {
      avisarErro(e);
      if (e instanceof ErroApi && e.status === 409) setPainel(undefined); // o horário mudou: escolher de novo
    }
    setEnviando(false);
    setVersao((v) => v + 1);
  }

  return (
    <>
      <header className="topo">
        <h1>Agenda UBS</h1>
        <p>Recepção</p>
      </header>

      <main>
        <fieldset className="profissionais">
          <legend>Profissional</legend>
          {profissionais.map((p) => (
            <label key={p.id}>
              <input
                type="radio"
                name="profissional"
                checked={p.id === profissionalId}
                onChange={() => mudarPara({ profissionalId: p.id })}
              />
              <strong>{p.nome}</strong>
              <span>{p.especialidade}</span>
            </label>
          ))}
        </fieldset>

        <section className="dia" aria-label="agenda do dia">
          <nav className="semana" aria-label="dia da consulta">
            <button aria-label="Semana anterior" onClick={() => mudarPara({ data: somarDias(data, -7) })}>
              ‹
            </button>
            {semanaDe(data).map((d) => (
              <button
                key={d}
                className="dia-semana"
                aria-label={dataPorExtenso(d)}
                aria-current={d === data ? "date" : undefined}
                onClick={() => mudarPara({ data: d })}
              >
                <span>{d === hoje() ? "hoje" : paraData(d).toLocaleDateString("pt-BR", { weekday: "short" })}</span>
                <strong>{Number(d.slice(8))}</strong>
              </button>
            ))}
            <button aria-label="Próxima semana" onClick={() => mudarPara({ data: somarDias(data, 7) })}>
              ›
            </button>
            <label>
              Ir para
              <input type="date" value={data} onChange={(e) => mudarPara({ data: e.target.value })} />
            </label>
          </nav>

          <h2>{dataPorExtenso(data)}</h2>

          {mensagem && (
            <p role={mensagem.tipo === "erro" ? "alert" : "status"} className={`aviso ${mensagem.tipo}`}>
              {mensagem.texto}
            </p>
          )}

          {agenda?.horarios.length === 0 && (
            <p className="vazio">Sem atendimento neste dia. A UBS abre de segunda a sexta.</p>
          )}
          {agenda && agenda.horarios.length > 0 && (
            <>
              <div className="ocupacao">
                <p>
                  {plural(livres, "horário livre", "horários livres")} de {agenda.horarios.length}
                </p>
                <div className="regua" aria-hidden="true">
                  {agenda.horarios.map((h) => (
                    <i key={h.inicio} className={situacao(h)} />
                  ))}
                </div>
              </div>

              <table>
                <thead className="so-leitor">
                  <tr>
                    <th>Horário</th>
                    <th>Paciente</th>
                    <th>Situação</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {agenda.horarios.map((h) => (
                    <tr
                      key={h.inicio}
                      className={`${situacao(h)} ${painel?.horario.inicio === h.inicio ? "escolhido" : ""}`}
                    >
                      <td className="hora">{hora(h)}</td>
                      <td className="paciente">
                        {!h.livre && (
                          <>
                            <strong>{h.paciente}</strong>
                            <span>CNS {h.cns}</span>
                          </>
                        )}
                      </td>
                      <td>
                        <span className="situacao">{SITUACAO[situacao(h)]}</span>
                      </td>
                      <td className="acoes">
                        {h.livre && (
                          <button
                            aria-label={`Agendar ${hora(h)}`}
                            onClick={() => setPainel({ acao: "agendar", horario: h })}
                          >
                            Agendar
                          </button>
                        )}
                        {h.status === "agendado" && (
                          <>
                            <button
                              aria-label={`Registrar chegada ${hora(h)}`}
                              disabled={enviando}
                              onClick={() =>
                                executar(() => api.checkin(h.agendamentoId!), `Chegada de ${h.paciente} registrada`)
                              }
                            >
                              Chegou
                            </button>
                            <button
                              className="discreto"
                              aria-label={`Cancelar ${hora(h)}`}
                              onClick={() => setPainel({ acao: "cancelar", horario: h })}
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
        </section>

        {painel && profissional ? (
          <section
            key={painel.acao + painel.horario.inicio}
            className="ficha"
            aria-label={painel.acao === "agendar" ? "agendar consulta" : "cancelar consulta"}
          >
            <header>
              <strong className="hora">{hora(painel.horario)}</strong>
              <p>
                {profissional.nome}
                <span>{dataPorExtenso(data)}</span>
              </p>
            </header>
            {painel.acao === "agendar" ? (
              <FormAgendar
                api={api}
                enviando={enviando}
                onConfirmar={(p) =>
                  executar(
                    () => api.agendar(p.id, profissional.id, painel.horario.inicio),
                    `Consulta marcada para ${p.nome} às ${hora(painel.horario)}`,
                  )
                }
              />
            ) : (
              <FormCancelar
                paciente={painel.horario.paciente!}
                enviando={enviando}
                onConfirmar={(motivo) =>
                  executar(
                    () => api.cancelar(painel.horario.agendamentoId!, motivo),
                    `Consulta de ${painel.horario.paciente} cancelada`,
                  )
                }
              />
            )}
            <button className="discreto" onClick={() => setPainel(undefined)}>
              Fechar
            </button>
          </section>
        ) : (
          <aside className="ficha vazia">
            <p>Escolha um horário livre para agendar.</p>
            <p>Tenha em mãos o Cartão Nacional de Saúde do paciente.</p>
          </aside>
        )}
      </main>
    </>
  );
}

function FormAgendar(props: { api: Api; enviando: boolean; onConfirmar: (p: Paciente) => void }) {
  const [cns, setCns] = useState("");
  const [paciente, setPaciente] = useState<Paciente>();
  const [erro, setErro] = useState<string>();

  async function buscar(e: FormEvent) {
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
    <>
      <form onSubmit={buscar}>
        <label htmlFor="cns">CNS do paciente</label>
        <input
          id="cns"
          className="cns"
          autoFocus
          autoComplete="off"
          inputMode="numeric"
          aria-describedby="cns-digitos"
          value={cns}
          onChange={(e) => {
            setCns(e.target.value);
            setPaciente(undefined); // o paciente mostrado é sempre o do número digitado
          }}
        />
        <small id="cns-digitos">{cns.replace(/\D/g, "").length} de 15 dígitos</small>
        <button type="submit">Buscar</button>
      </form>
      {erro && (
        <p role="alert" className="aviso erro">
          {erro}
        </p>
      )}
      {paciente && (
        <div className="encontrado">
          <strong>{paciente.nome}</strong>
          <span>CNS {paciente.cns}</span>
          <button className="principal" disabled={props.enviando} onClick={() => props.onConfirmar(paciente)}>
            Confirmar agendamento
          </button>
        </div>
      )}
    </>
  );
}

function FormCancelar(props: { paciente: string; enviando: boolean; onConfirmar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        props.onConfirmar(motivo);
      }}
    >
      <p>
        A consulta de <strong>{props.paciente}</strong> será cancelada e o horário volta a ficar livre.
      </p>
      <label htmlFor="motivo">Motivo do cancelamento</label>
      <input id="motivo" autoFocus required minLength={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      <button type="submit" className="perigo" disabled={props.enviando}>
        Cancelar consulta
      </button>
    </form>
  );
}
