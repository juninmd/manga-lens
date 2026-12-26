/**
 * Gaveta de provedores de IA / LLM (OpenRouter, Ollama, OpenAI-compativel):
 * escolher provedor, chave, modelo, modelo de visao, testar e salvar. Saiu do
 * `catalog.ts`, que passava de 1.600 linhas; o catalogo so' monta e abre.
 */
import { aiHealth, getAiModels, getAiProviders, saveAiConfig, type AiProviderInfo, type AiProviderName } from './api.ts';
import { persist, store } from './state.ts';
import { el, plural, toast } from './ui.ts';

/** Foco guardado pelo catalogo: um overlay por vez, quem abriu recebe o foco de volta. */
export interface FocusKeeper {
  into(overlay: HTMLElement): void;
  restore(fallback?: HTMLElement): void;
}

export class AiDrawer {
  drawer!: HTMLElement;
  backdrop!: HTMLElement;
  private data?: { active: AiProviderName; providers: AiProviderInfo[] };
  private selected: AiProviderName = 'ollama';

  constructor(private focus: FocusKeeper) {}

  get isOpen(): boolean {
    return this.drawer?.classList.contains('is-open') ?? false;
  }

  build(): HTMLElement {
    this.backdrop = el('div', {
      class: 'ml-ai-backdrop',
      hidden: true,
      onclick: () => this.open(false),
    });

    this.drawer = el(
      'aside',
      { class: 'ml-drawer ml-ai-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Provedores de IA' },
      el(
        'div',
        { class: 'ml-drawer-head' },
        el('strong', {}, '🤖 Provedores de IA / LLM'),
        el(
          'button',
          {
            class: 'ml-btn ml-btn-ghost',
            onclick: () => void this.open(false),
            title: 'Fechar painel',
            'aria-label': 'Fechar painel de IA',
          },
          '✕',
        ),
      ),
      el('div', { class: 'ml-drawer-body ml-ai-drawer-body', id: 'ai-drawer-content' }),
    );
    return this.drawer;
  }

  async open(open = true): Promise<void> {
    this.drawer.classList.toggle('is-open', open);
    this.backdrop.classList.toggle('is-open', open);
    this.backdrop.hidden = !open;
    if (open) this.focus.into(this.drawer);
    else this.focus.restore();
    if (open) {
      const container = this.drawer.querySelector('#ai-drawer-content');
      if (container) container.innerHTML = '<div class="ml-loading-note">Carregando provedores de IA...</div>';
      try {
        this.data = await getAiProviders();
        if (this.data.active) this.selected = this.data.active;
      } catch (err) {
        toast(`Erro ao carregar IA: ${(err as Error).message}`, 'error');
      }
      this.render();
    }
  }

  private render(): void {
    const container = this.drawer.querySelector('#ai-drawer-content');
    if (!container || !this.data) return;
    container.innerHTML = '';

    const currentActive = this.data.active;
    const provConfig =
      this.data.providers.find((p) => p.id === this.selected) ?? this.data.providers[0];
    if (!provConfig) return;

    // Tabs de seleção do provedor
    const tabs = el(
      'div',
      { class: 'ml-ai-tabs' },
      ...this.data.providers.map((p) => {
        const isSelected = p.id === this.selected;
        const isActiveDefault = p.id === currentActive;
        const icon = p.id === 'ollama' ? '🦙' : p.id === 'openrouter' ? '🌐' : '⚡';
        return el(
          'button',
          {
            class: `ml-ai-tab ${isSelected ? 'is-selected' : ''} ${isActiveDefault ? 'is-active-provider' : ''}`,
            onclick: () => {
              this.selected = p.id;
              this.render();
            },
          },
          `${icon} ${p.name}`,
          isActiveDefault ? el('span', { class: 'ml-ai-active-badge' }, 'Padrão') : '',
        );
      }),
    );

    // Header do provedor selecionado
    const isCurrentActive = this.selected === currentActive;
    const activeToggle = el(
      'div',
      { class: 'ml-ai-status-row' },
      el('span', { class: 'ml-ai-subhead' }, `Configuração: ${provConfig.name}`),
      el(
        'button',
        {
          class: `ml-btn ml-btn-sm ${isCurrentActive ? 'is-on' : ''}`,
          'aria-pressed': String(isCurrentActive),
          disabled: isCurrentActive,
          // grava no servidor na hora: so' mudar em memoria deixava a tela dizendo
          // "ativo" enquanto o servidor seguia no provedor antigo
          onclick: async (e: Event) => {
            const btn = e.currentTarget as HTMLButtonElement;
            btn.disabled = true;
            btn.textContent = '⏳ ativando...';
            try {
              this.data = await saveAiConfig({ active: this.selected });
              store.settings.aiProvider = this.data.active;
              persist();
              toast(`${provConfig.name} agora e o provedor ativo`);
            } catch (err) {
              toast(`Erro ao ativar provedor: ${(err as Error).message}`, 'error');
            } finally {
              this.render();
            }
          },
        },
        isCurrentActive ? '✓ provedor ativo' : 'usar este provedor',
      ),
    );

    // Form inputs
    const baseUrlInput = el('input', {
      class: 'ml-input',
      type: 'text',
      value: provConfig.baseUrl,
      'aria-label': 'URL do endpoint',
      placeholder: provConfig.id === 'ollama' ? 'http://127.0.0.1:11434/v1' : 'https://openrouter.ai/api/v1',
    }) as HTMLInputElement;

    const apiKeyInput = el('input', {
      class: 'ml-input',
      type: 'password',
      value: '',
      'aria-label': 'Chave da API',
      autocomplete: 'off',
      // a chave nao volta do servidor: campo vazio mantem a salva
      placeholder: provConfig.hasKey
        ? `chave salva${provConfig.keyHint ? ` (${provConfig.keyHint})` : ''} — deixe vazio para manter`
        : provConfig.id === 'ollama'
          ? 'opcional para Ollama local'
          : 'sk-or-v1-...',
    }) as HTMLInputElement;

    const clearKeyBtn = el(
      'button',
      {
        class: 'ml-btn ml-btn-ghost ml-btn-sm',
        type: 'button',
        title: 'Remover a chave salva deste provedor',
        'aria-label': 'Remover a chave salva deste provedor',
        disabled: !provConfig.hasKey,
        onclick: async (e: MouseEvent) => {
          e.preventDefault();
          this.data = await saveAiConfig({ provider: this.selected, clearKey: true });
          apiKeyInput.value = '';
          apiKeyInput.placeholder = 'chave removida';
          (e.currentTarget as HTMLButtonElement).disabled = true;
        },
      },
      'remover chave',
    );

    const toggleKeyVisibilityBtn = el(
      'button',
      {
        class: 'ml-btn ml-btn-ghost ml-btn-sm',
        type: 'button',
        title: 'Mostrar / Ocultar chave',
        'aria-label': 'Mostrar ou ocultar a chave',
        onclick: (e: MouseEvent) => {
          e.preventDefault();
          apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
        },
      },
      '👁️',
    );

    const modelInput = el('input', {
      class: 'ml-input',
      type: 'text',
      value: provConfig.model,
      'aria-label': 'Modelo de texto',
      placeholder: 'ex: qwen2.5:7b-instruct, meta-llama/llama-3.3-70b-instruct',
    }) as HTMLInputElement;

    const modelSelect = el('select', {
      class: 'ml-select ml-select-sm',
      style: 'display: none; margin-top: 4px;',
      onchange: (e: Event) => {
        const val = (e.target as HTMLSelectElement).value;
        if (val) modelInput.value = val;
      },
    }) as HTMLSelectElement;

    const fetchModelsBtn = el(
      'button',
      {
        class: 'ml-btn ml-btn-sm',
        // o servidor consulta o endpoint com a config gravada: nao tem como listar
        // sem salvar URL/chave antes — o rotulo avisa em vez de esconder isso
        title: 'Salva URL e chave, depois consulta o endpoint para listar os modelos',
        onclick: async () => {
          fetchModelsBtn.disabled = true;
          fetchModelsBtn.textContent = '⏳ buscando...';
          try {
            await saveAiConfig({
              provider: this.selected,
              baseUrl: baseUrlInput.value,
              apiKey: apiKeyInput.value || undefined,
            });
            const res = await getAiModels(this.selected);
            if (res.ok && res.models?.length) {
              modelSelect.innerHTML = '<option value="">selecione um modelo</option>';
              for (const m of res.models) {
                const opt = document.createElement('option');
                opt.value = m;
                opt.textContent = m;
                if (m === modelInput.value) opt.selected = true;
                modelSelect.appendChild(opt);
              }
              modelSelect.style.display = 'block';
              toast(plural(res.models.length, 'modelo encontrado', 'modelos encontrados'));
            } else {
              toast('Nenhum modelo retornado pelo endpoint', 'error');
            }
          } catch (err) {
            toast(`Erro ao buscar modelos: ${(err as Error).message}`, 'error');
          } finally {
            fetchModelsBtn.disabled = false;
            fetchModelsBtn.textContent = '🔄 buscar modelos (salva antes)';
          }
        },
      },
      '🔄 buscar modelos (salva antes)',
    );

    const visionModelInput = el('input', {
      class: 'ml-input',
      type: 'text',
      value: provConfig.visionModel ?? '',
      'aria-label': 'Modelo de visão',
      placeholder: 'ex: llava, qwen2-vl (opcional)',
    }) as HTMLInputElement;

    const testResultEl = el('div', { class: 'ml-ai-test-result', hidden: true });

    const testBtn = el(
      'button',
      {
        class: 'ml-btn ml-btn-sm',
        title: 'Salva a configuração deste provedor e testa o endpoint',
        onclick: async () => {
          testBtn.disabled = true;
          testBtn.textContent = '⏳ testando conexão...';
          testResultEl.hidden = false;
          testResultEl.className = 'ml-ai-test-result ml-ai-testing';
          testResultEl.textContent = 'enviando requisição ao endpoint...';
          try {
            await saveAiConfig({
              provider: this.selected,
              baseUrl: baseUrlInput.value,
              apiKey: apiKeyInput.value || undefined,
              model: modelInput.value,
              visionModel: visionModelInput.value,
            });
            const start = performance.now();
            const health = await aiHealth(this.selected);
            const elapsed = Math.round(performance.now() - start);
            if (health.ok) {
              testResultEl.className = 'ml-ai-test-result ml-ai-success';
              testResultEl.textContent = `🟢 conexão OK (${elapsed}ms). Modelo: ${health.model} · ${plural(
                health.models?.length ?? 0,
                'modelo encontrado',
                'modelos encontrados',
              )}.`;
            } else {
              testResultEl.className = 'ml-ai-test-result ml-ai-error';
              testResultEl.textContent = `🔴 falha: ${health.error ?? 'sem resposta'}`;
            }
          } catch (err) {
            testResultEl.className = 'ml-ai-test-result ml-ai-error';
            testResultEl.textContent = `🔴 erro: ${(err as Error).message}`;
          } finally {
            testBtn.disabled = false;
            testBtn.textContent = '⚡ testar conexão (salva antes)';
          }
        },
      },
      '⚡ testar conexão (salva antes)',
    );

    const saveBtn = el(
      'button',
      {
        class: 'ml-btn ml-btn-action-primary',
        style: 'width: 100%; margin-top: 8px;',
        onclick: async () => {
          saveBtn.disabled = true;
          saveBtn.textContent = '⏳ salvando...';
          try {
            const updated = await saveAiConfig({
              active: this.data?.active,
              provider: this.selected,
              baseUrl: baseUrlInput.value,
              apiKey: apiKeyInput.value || undefined,
              model: modelInput.value,
              visionModel: visionModelInput.value,
            });
            this.data = updated;
            if (this.data.active) {
              store.settings.aiProvider = this.data.active;
              persist();
            }
            toast('configurações de IA salvas');
            this.render();
          } catch (err) {
            toast(`Erro ao salvar: ${(err as Error).message}`, 'error');
          } finally {
            saveBtn.disabled = false;
            saveBtn.textContent = '💾 salvar';
          }
        },
      },
      '💾 salvar',
    );

    // Monta o container
    container.append(
      tabs,
      activeToggle,
      // Endpoint Base URL
      el(
        'div',
        { class: 'ml-field' },
        el('label', {}, 'URL base do endpoint'),
        baseUrlInput,
        el(
          'small',
          { class: 'ml-field-hint' },
          provConfig.id === 'ollama'
            ? 'Padrão Ollama local: http://127.0.0.1:11434/v1'
            : provConfig.id === 'openrouter'
            ? 'Padrão OpenRouter: https://openrouter.ai/api/v1'
            : 'Qualquer API compatível com OpenAI (ex: vLLM, LMStudio, FastChat)',
        ),
      ),
      // API Key / Token
      el(
        'div',
        { class: 'ml-field' },
        el('label', {}, 'Chave de API (token)'),
        el('div', { class: 'ml-input-with-btn' }, apiKeyInput, toggleKeyVisibilityBtn, clearKeyBtn),
        el(
          'small',
          { class: 'ml-field-hint' },
          provConfig.id === 'openrouter'
            ? 'Precisa do token da sua conta em openrouter.ai'
            : 'Opcional para servidores locais sem autenticação',
        ),
      ),
      // Modelo Principal
      el(
        'div',
        { class: 'ml-field' },
        el('label', {}, 'Modelo principal (tradução e chat)'),
        el('div', { class: 'ml-input-with-btn' }, modelInput, fetchModelsBtn),
        modelSelect,
      ),
      // Modelo de Visão
      el(
        'div',
        { class: 'ml-field' },
        el('label', {}, 'Modelo de visão (opcional)'),
        visionModelInput,
        el('small', { class: 'ml-field-hint' }, 'Usado pelo botão "Visão" do leitor (ex: llava, qwen2-vl)'),
      ),
      // Botões de Teste e Salvar
      el('div', { class: 'ml-ai-actions' }, testBtn, testResultEl, saveBtn),
    );
  }
}
