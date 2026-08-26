/**
 * Sinais sonoros da bipagem. Curtos, gerados no próprio navegador (sem arquivos),
 * para nunca atrasar a operação. Se o áudio não estiver disponível, o app
 * continua funcionando apenas com o retorno visual.
 */
let ctx: AudioContext | null = null;

function contexto(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** Deve ser chamado no primeiro toque/clique para liberar o áudio no celular. */
export function liberarAudio() {
  contexto();
}

function tocar(freq: number, dur: number, atraso = 0, tipo: OscillatorType = "square") {
  const c = contexto();
  if (!c) return;
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = tipo;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, c.currentTime + atraso);
  gain.gain.exponentialRampToValueAtTime(0.18, c.currentTime + atraso + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + atraso + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(c.currentTime + atraso);
  osc.stop(c.currentTime + atraso + dur + 0.02);
}

/** Bip curto e discreto: gravação confirmada. */
export function somSucesso() {
  tocar(1180, 0.07);
}

/** Som claramente diferente: erro, nada foi gravado. */
export function somErro() {
  tocar(240, 0.16, 0, "sawtooth");
  tocar(180, 0.22, 0.14, "sawtooth");
  if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate([60, 40, 60]);
}

/** Aviso: operação concluída, mas com ressalva (SKU já endereçado / realocação). */
export function somAtencao() {
  tocar(880, 0.09, 0, "triangle");
  tocar(660, 0.12, 0.11, "triangle");
  if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(90);
}
