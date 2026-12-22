/** Relógio de parede da loja. As regras recebem o instante; ninguém aqui lê a hora sozinho. */
export const FUSO = 'America/Sao_Paulo'
export const MINUTO = 60_000
export const DIA_MIN = 1440

const partes = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
})
const dois = (n: number) => String(n).padStart(2, '0')

export interface Local { dia: string; minuto: number }

export function local(ms: number): Local {
  const p: Record<string, string> = {}
  for (const x of partes.formatToParts(ms)) p[x.type] = x.value
  return { dia: `${p.year}-${p.month}-${p.day}`, minuto: Number(p.hour) * 60 + Number(p.minute) }
}

function deslocamentoDoFuso(ms: number) {
  const { dia, minuto } = local(ms)
  return Date.parse(`${dia}T00:00:00Z`) + minuto * MINUTO - Math.floor(ms / MINUTO) * MINUTO
}

/** Instante em que o relógio da loja marca `minuto` no `dia`. */
export function instante(dia: string, minuto = 0): number {
  const parede = Date.parse(`${dia}T00:00:00Z`) + minuto * MINUTO
  const palpite = parede - deslocamentoDoFuso(parede)
  // Perto de uma mudança de horário, o deslocamento do palpite pode ser outro.
  return parede - deslocamentoDoFuso(palpite)
}

export const somarDias = (dia: string, n: number) =>
  new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
/** 0 é domingo. */
export const diaDaSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay()
export const mesDe = (dia: string) => dia.slice(0, 7)

export function somarMeses(mes: string, n: number) {
  const total = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${dois((total % 12) + 1)}`
}
export function diasDoMes(mes: string): string[] {
  const n = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate()
  return Array.from({ length: n }, (_, i) => `${mes}-${dois(i + 1)}`)
}
/** Dia que existe no calendário: 2026-02-30 não passa. */
export const diaValido = (dia: string) => /^\d{4}-\d{2}-\d{2}$/.test(dia) && !Number.isNaN(Date.parse(`${dia}T00:00:00Z`)) && somarDias(dia, 0) === dia

export const hora = (minuto: number) => `${dois(Math.floor(minuto / 60) % 24)}:${dois(Math.floor(minuto) % 60)}`
export function duracao(minutos: number) {
  const m = Math.max(0, Math.round(minutos))
  if (m < 60) return `${m} min`
  if (m < DIA_MIN) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`
  const d = Math.floor(m / DIA_MIN)
  return `${d} ${d === 1 ? 'dia' : 'dias'}`
}
