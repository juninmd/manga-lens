import { getAiUsage, humanizeError, resetAiUsage, type UsageReport, type UsageTotals } from './api.ts';
import { el, toast } from './ui.ts';

const nf = new Intl.NumberFormat('pt-BR');

/** Tokens com separador; custo so' quando o provedor informou o de todas as chamadas. */
export function usageLine(t: UsageTotals): string {
  const tokens = `${nf.format(t.inputTokens + t.outputTokens)} tokens`;
  if (t.calls === 0 || t.pricedCalls === 0) return tokens;
  const cost = `US$ ${t.costUsd.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  return t.pricedCalls < t.calls ? `${tokens} · ${cost} (só nas ${t.pricedCalls} chamadas em que o provedor informou)` : `${tokens} · ${cost}`;
}

/**
 * Quanto a traducao por IA gastou desde a ultima vez que voce zerou, no total e por obra.
 * So' conta chamadas reais ao modelo: pagina que veio do cache nao gasta nada.
 */
export function aiUsageBlock(): HTMLElement {
  const host = el('div', { class: 'ml-set-row', 'aria-live': 'polite' }, el('small', {}, 'somando o uso da IA...'));

  const draw = (r: UsageReport): void => {
    const since = new Date(r.since).toLocaleDateString('pt-BR');
    const top = r.series.slice(0, 5);
    host.replaceChildren(
      el(
        'div',
        { class: 'ml-set-text' },
        el('b', {}, r.total.calls ? `Uso da IA desde ${since}: ${usageLine(r.total)}` : 'Uso da IA: nada gasto ainda'),
        el('small', {}, top.length ? `Mais gastaram: ${top.map((s) => `${s.name} (${usageLine(s)})`).join('; ')}` : 'Tokens e, no OpenRouter, o custo que o provedor informa.'),
      ),
      el(
        'div',
        { class: 'ml-set-control' },
        el(
          'button',
          {
            class: 'ml-btn ml-btn-ghost',
            type: 'button',
            disabled: r.total.calls === 0,
            onclick: () => {
              if (!confirm('Zerar a contagem de uso da IA?')) return;
              void resetAiUsage()
                .then((next) => {
                  draw(next);
                  toast('contagem zerada');
                })
                .catch((err) => toast(`não consegui zerar: ${humanizeError(err)}`, 'error'));
            },
          },
          'Zerar',
        ),
      ),
    );
  };

  void getAiUsage()
    .then(draw)
    .catch((err) => host.replaceChildren(el('small', {}, `uso da IA indisponível: ${humanizeError(err)}`)));
  return host;
}
