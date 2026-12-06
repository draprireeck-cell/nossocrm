# CRM TAG Klinik — Especificação para o Lovable

> Documento para colar no Lovable. Comece pelo **Prompt inicial** (seção 1) e depois peça cada **fase** da seção 13, uma de cada vez.
> Itens marcados com **[DECIDIR]** dependem de decisão da gestora antes de construir.

---

## 1. Prompt inicial (colar no Lovable)

```
Crie um CRM web em português do Brasil chamado "TAG Klinik CRM", usando React + Supabase
(banco, autenticação e storage). Login somente com conta Google (Gmail).

Há 3 perfis: Gestor, Secretária e Vendedor (no máximo 10 vendedores ativos).
- Secretária e Gestor cadastram leads (manual ou importando planilha Excel).
- Só o Gestor escolhe para qual vendedor cada lead vai.
- Cada Vendedor vê apenas os próprios leads, atualiza a etapa de venda de cada um,
  vê as próprias comissões e exporta/imprime a lista dele.
- Etapas de cada lead, nesta ordem: Contato → Reunião → Proposta → Fechamento →
  Pagamento → Comissão.
- Comissão: percentual (%) OU valor fixo (R$) sobre a venda efetivada.
- Materiais de apoio: o Gestor envia arquivos (PDF, JPG, DOC) e os vendedores
  visualizam, baixam e compartilham.
- O Gestor vê tudo: Dashboard geral, todos os leads, a área de qualquer vendedor
  (seletor "Ver como vendedor"), Financeiro (despesas) e Configurações.

Menus: Dashboard (gestor) · Leads (gestor e secretária) · Área do vendedor ·
Materiais de apoio · Financeiro (gestor) · Configurações (gestor).

Segurança obrigatória com RLS no Supabase: o vendedor nunca recebe dados de outro vendedor;
a secretária nunca vê comissões, financeiro nem valores de venda.
Visual: tema escuro premium, cor principal ciano (#13a69b), destaque âmbar (#f0b03a),
fonte Inter, cantos arredondados, sem excesso de cores.

Siga a especificação completa que vou enviar por fases. Comece pela Fase 1.
```

---

## 2. Objetivo

Organizar a venda da TAG Klinik: os leads entram (um a um ou por planilha), o gestor distribui entre os vendedores, cada vendedor acompanha a régua de cada lead (Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão), usa os materiais de apoio no contato com o lead, e o gestor acompanha tudo num dashboard, com controle de comissões e despesas.

**Fora do escopo:** prontuário, dados clínicos de pacientes e qualquer informação de saúde.

---

## 3. Perfis e permissões

| Recurso | Gestor | Secretária | Vendedor |
|---|---|---|---|
| Dashboard geral | ✅ | ❌ | ❌ |
| Aba Leads: ver todos | ✅ | ✅ | ❌ |
| Cadastrar / editar lead | ✅ | ✅ | ❌ |
| Importar planilha Excel | ✅ | ✅ | ❌ |
| **Escolher o vendedor do lead** | ✅ | ❌ (só vê) | ❌ |
| Área do vendedor: os próprios leads | — | ❌ | ✅ (só os dele) |
| Área de qualquer vendedor ("Ver como") | ✅ | ❌ | ❌ |
| Atualizar etapa do lead | ✅ | ❌ | ✅ (só os dele) |
| Exportar / imprimir lista | ✅ | ✅ (aba Leads) | ✅ (só os dele) |
| Ver comissões | ✅ (todas) | ❌ | ✅ (só as dele) |
| Materiais de apoio: enviar / excluir | ✅ | ❌ | ❌ |
| Materiais de apoio: ver / baixar / compartilhar | ✅ | ✅ **[DECIDIR]** | ✅ |
| Financeiro (despesas e pagamentos) | ✅ | ❌ | ❌ |
| Configurações | ✅ | ❌ | ❌ |

- **[DECIDIR]** No "Ver como vendedor", o gestor só visualiza ou também pode alterar a etapa? *Sugestão: pode alterar, e o histórico registra que foi o gestor.*
- **[DECIDIR]** Quando um lead muda de vendedor, o histórico e as atividades vão junto com o lead? *Sugestão: sim.*

---

## 4. Login e usuários

- Login **somente com Google** (Supabase Auth, provedor Google).
- Só entra quem o gestor cadastrou antes em **Configurações › Usuários** (e-mail Gmail + perfil). Um e-mail não cadastrado vê a mensagem: "Seu acesso ainda não foi liberado. Fale com o gestor."
- O primeiro usuário do sistema vira **Gestor**.
- Limite de **10 vendedores ativos**. Ao tentar ativar o 11º: "Limite de 10 vendedores atingido. Desative um vendedor antes."
- Vendedor desativado não entra mais. **[DECIDIR]** Os leads dele voltam para "Sem vendedor"? *Sugestão: sim, para o gestor redistribuir.*

---

## 5. Aba Leads (gestor e secretária)

### 5.1 Campos do lead

| Campo | Tipo | Obrigatório |
|---|---|---|
| Nome | texto | ✅ |
| Telefone (WhatsApp) | texto com máscara (11) 9 0000-0000 | ✅ |
| Profissão | texto (ex.: Médico — Dermatologia) | ✅ |
| Observação | texto longo | ❌ |
| Vendedor | lista dos vendedores ativos | ❌ (**só o gestor edita**) |
| Etapa | definida pela régua (seção 6) | automático: "Aguardando direcionamento"; vira "Contato" quando o gestor direciona |
| Cadastrado por / em | automático | — |

- **[DECIDIR]** Adicionar e-mail, cidade/UF, CRM e origem do lead (indicação, Instagram, evento)?

### 5.2 Tabela

- Colunas: **Nome · Telefone · Profissão · Observação · Etapa · Vendedor** (a **última coluna** é Vendedor).
- Na coluna Vendedor:
  - para o **gestor**, um menu para escolher o vendedor;
  - para a **secretária**, só o nome, ou "Sem vendedor".
- Seleção de várias linhas mais o botão **"Direcionar para…"** (só gestor), para distribuir em lote.
- Busca por nome, telefone ou profissão. Filtros: Vendedor (incluindo "Sem vendedor") e Etapa.
- Aviso de duplicado: se o telefone já existir, mostrar "Já existe um lead com este telefone" e o link para ele.
- Botões: **+ Novo lead**, **Importar Excel**, **Exportar Excel**, **Imprimir**.

### 5.3 Importação de Excel

1. Botão **"Baixar modelo"** gera um `.xlsx` com as colunas: `Nome | Telefone | Profissão | Observação | Vendedor`.
2. A pessoa preenche e envia o arquivo `.xlsx` ou `.csv`.
3. Tela de **pré-visualização** antes de salvar:
   - linhas válidas em verde;
   - linhas com erro em vermelho, com o motivo (falta nome, telefone inválido, duplicado);
   - contador: "48 serão importados, 2 com erro".
4. Coluna **Vendedor** da planilha:
   - aceita o nome ou o e-mail do vendedor;
   - **só vale se quem importa for o gestor**;
   - quando a secretária importa, a coluna é ignorada e os leads entram "Sem vendedor".
5. Botão **"Importar 48 leads"**. Ao final, mostrar o resumo.

---

## 6. Régua do lead (etapas)

Etapas **definidas pela gestora**, nesta ordem (os nomes ficam editáveis em Configurações):

| # | Etapa | O que acontece | Quem move |
|---|---|---|---|
| 1 | **Contato** | Lead direcionado ao vendedor, que faz o primeiro contato | entra automático ao direcionar; vendedor registra o contato |
| 2 | **Reunião** | Reunião marcada ou realizada (pedir data e hora) | vendedor |
| 3 | **Proposta** | Proposta enviada (pedir produto e valor proposto) | vendedor |
| 4 | **Fechamento** | Cliente fechou (confirmar produto e **valor da venda**) | vendedor |
| 5 | **Pagamento** | Pagamento do cliente recebido = **venda efetivada** (data e valor pago) | vendedor ou gestor **[DECIDIR]** |
| 6 | **Comissão** | Comissão do vendedor paga (fecha o ciclo do lead) | **somente gestor**, ao registrar o pagamento da comissão no Financeiro |

- Lead que desistiu: marcar como **Perdido**, com motivo obrigatório, em qualquer etapa. Ele sai da régua ativa, mas fica no histórico. **[DECIDIR]** Manter essa opção? *Sugestão: sim, senão os leads perdidos ficam parados na régua.*
- Lead sem vendedor fica como **"Aguardando direcionamento"**, que ainda não é uma etapa.
- Cada mudança de etapa grava um **histórico** com data, hora, quem mudou e uma observação opcional.
- Em **Reunião**, mostrar o lead na agenda do vendedor.
- Destacar lead **parado** há mais de X dias na mesma etapa. **[DECIDIR]** X = 7 dias?

---

## 7. Área do vendedor

O vendedor entra e cai direto aqui. Ele vê **somente os leads direcionados a ele**.

### 7.1 Blocos da tela

1. **Resumo no topo:**
   - meus leads;
   - quantos em cada etapa;
   - reuniões desta semana;
   - vendas do mês;
   - **comissão do mês** (a receber e paga).
2. **Régua dos meus leads:** quadro em colunas por etapa (arrastar o card muda a etapa) ou lista, com alternância entre as duas visões.
3. **Detalhe do lead:**
   - dados do lead e observação;
   - botão **WhatsApp**, que abre `wa.me/55<telefone>`;
   - histórico;
   - botão "Avançar etapa".
4. **Minhas comissões:**
   - tabela com venda, produto, valor, comissão e status (prevista / a pagar / paga);
   - total por mês.
6. **Materiais de apoio:** atalho para a biblioteca (seção 9) e o botão "Enviar material" no detalhe do lead.
5. **Exportar:**
   - **Excel** (.xlsx) dos meus leads com nome, telefone, profissão, etapa e observação;
   - **Imprimir / PDF**, numa versão limpa para impressão;
   - **Enviar para o WhatsApp**: gera o Excel e abre o compartilhamento do celular (Web Share API). No computador, faz o download.

### 7.2 Gestor vendo a área de um vendedor

- No topo da Área do vendedor, o gestor tem o seletor **"Ver como: [Vendedor ▼]"**.
- A tela fica idêntica à que o vendedor vê, com uma faixa: "Você está vendo a área de Ana Souza".

---

## 8. Dashboard do gestor (tela inicial do gestor)

**Filtro de período** no topo: este mês, mês passado, últimos 90 dias, personalizado.

| Bloco | Conteúdo |
|---|---|
| Indicadores | Leads cadastrados · Leads sem vendedor · Em negociação · Vendas fechadas (qtd e R$) · Pagamentos recebidos (R$) · Taxa de conversão (vendas efetivadas ÷ leads direcionados) · Comissões a pagar (R$) |
| Funil | Quantidade de leads em cada etapa da régua |
| Ranking de vendedores | Por vendedor: leads, reuniões, propostas, vendas, R$ vendido, conversão, comissão do período |
| Vendas por mês | Gráfico de barras dos últimos 6 meses |
| Alertas | Leads sem vendedor · Leads parados há mais de X dias · Reuniões de hoje |
| Financeiro resumido | Despesas do mês por categoria · Comissões a pagar |

- Clicar num vendedor do ranking abre a Área dele ("Ver como").

---

## 9. Materiais de apoio

Biblioteca de arquivos para os vendedores usarem com os leads: apresentação, tabela de valores, folder, modelo de contrato etc.

- **Formatos aceitos:** PDF, JPG/PNG e DOC/DOCX. Limite de 20 MB por arquivo **[DECIDIR]**.
- **Gestor:**
  - envia o arquivo, com título, descrição e categoria (Apresentação, Proposta, Contrato, Imagens, Outros);
  - opcionalmente vincula o arquivo a um produto;
  - pode substituir por nova versão, desativar ou excluir.
- **Vendedor:**
  - vê a lista em cartões, com miniatura, título e data;
  - busca por título e filtra por categoria;
  - **Visualizar** abre o PDF ou a imagem no navegador;
  - **Baixar**;
  - **Compartilhar no WhatsApp**: abre o compartilhamento do celular com o arquivo, ou um link temporário (válido por 7 dias) via `wa.me`.
- No **detalhe do lead**, botão **"Enviar material"**: escolhe o arquivo e abre o WhatsApp do lead com o link. O envio fica registrado no histórico do lead ("Material X enviado em dd/mm").
- Arquivos guardados no **Supabase Storage**, em bucket **privado**. Os links são assinados e temporários, nunca públicos.

## 10. Financeiro (somente gestor)

### 10.1 Despesas

- **Campos:**
  - data;
  - categoria: Almoço, Transporte, Combustível, Hospedagem, Material, Outros (editável em Configurações);
  - descrição;
  - valor (R$);
  - vendedor relacionado (opcional);
  - forma de pagamento;
  - **comprovante** (foto ou PDF).
- Lista com filtros por mês, categoria e vendedor. Totais por categoria e por mês. Exportar Excel.

### 10.2 Pagamento de comissões

- Lista das comissões **a pagar** (leads em Pagamento), com vendedor, lead, valor da venda, regra aplicada e valor da comissão.
- Botão **"Marcar como paga"**: pede a data e a forma de pagamento e move o lead para a etapa **Comissão**.
- O vendedor vê o status atualizado na área dele.

### 10.3 Resumo

- Mês a mês: vendas recebidas, comissões pagas, despesas e o saldo (vendas − comissões − despesas). **[DECIDIR]** Esse saldo faz sentido para você, ou só o controle de gastos?

---

## 11. Configurações (somente gestor)

| Seção | Conteúdo |
|---|---|
| **Usuários** | E-mail Google, nome, perfil (Gestor / Secretária / Vendedor), ativo/inativo, limite de 10 vendedores |
| **Vendedores** | Dados do vendedor (nome, telefone, e-mail, regra de comissão vinculada) |
| **Produtos** | Nome, descrição, valor de referência, ativo/inativo |
| **Regras de comissão** | Ver seção 11.1 |
| **Etapas da régua** | Contato, Reunião, Proposta, Fechamento, Pagamento, Comissão: nomes e cores editáveis; ordem e função fixas |
| **Materiais de apoio** | Categorias dos materiais (o envio dos arquivos fica na própria aba Materiais) |
| **Categorias de despesa** | Lista editável |
| **Motivos de perda** | Lista editável (preço, momento, concorrente…) |

### 11.1 Regras de comissão

**Regra definida pela gestora:** a comissão é um **percentual (%) sobre a venda efetivada** **ou** um **valor fixo (R$) estipulado por venda efetivada**.

- **Venda efetivada** = lead que chegou à etapa **Pagamento** (pagamento do cliente recebido).
- **Cálculo:**
  - tipo **%** → comissão = valor pago da venda × percentual ÷ 100;
  - tipo **valor fixo** → comissão = valor estipulado (R$), uma vez por venda efetivada.
- **Campos da regra:** nome, tipo (% ou R$ fixo), valor (o % ou os R$), vigência (data de início).
- Cada vendedor tem **uma regra vinculada**, em Configurações › Vendedores.
- A comissão é gravada com a regra e o valor **do momento** da venda efetivada. Mudar a regra depois não altera comissões antigas.

**Ciclo da comissão:**

| Momento | Status da comissão |
|---|---|
| Lead em Fechamento | **Prevista** (estimativa sobre o valor fechado, só para acompanhamento) |
| Lead em Pagamento (venda efetivada) | **A pagar**, com o valor calculado sobre o valor pago |
| Gestor registra o pagamento no Financeiro | **Paga** → o lead vai para a etapa **Comissão** |

Perguntas que ainda ficam:
- **[DECIDIR]** A regra é por **vendedor** (cada um com seu % ou valor) ou por **produto**? *Sugestão: por vendedor, como acima; produto opcional depois.*
- **[DECIDIR]** Se o cliente paga parcelado, a comissão é sobre cada parcela recebida ou só quando quitar?

---

## 12. Modelo de dados (Supabase)

```
profiles          id (auth.users), email, nome, perfil ['gestor'|'secretaria'|'vendedor'], ativo, criado_em
vendedores        id, profile_id → profiles, telefone, regra_comissao_id
produtos          id, nome, descricao, valor_referencia, ativo
etapas            id, nome, ordem, cor, codigo ['contato'|'reuniao'|'proposta'|'fechamento'|'pagamento'|'comissao']
leads             id, nome, telefone, profissao, observacao, vendedor_id → vendedores (nulo = aguardando direcionamento),
                  etapa_id → etapas (nulo enquanto sem vendedor), produto_id, valor_proposta, valor_venda,
                  valor_pago, pago_em, reuniao_em, perdido (bool), motivo_perda,
                  criado_por, criado_em, atualizado_em, etapa_desde
lead_historico    id, lead_id, etapa_anterior, etapa_nova, alterado_por, observacao, criado_em
regras_comissao   id, nome, tipo ['percentual'|'valor_fixo'], valor, vigencia_inicio
comissoes         id, lead_id, vendedor_id, regra_id, tipo_aplicado, valor_regra_aplicado, valor_base,
                  valor_comissao, status ['prevista'|'a_pagar'|'paga'], pago_em, forma_pagamento
materiais         id, titulo, descricao, categoria, produto_id (opcional), arquivo_path (Storage privado),
                  tipo_arquivo ['pdf'|'imagem'|'doc'], tamanho, ativo, enviado_por, criado_em
lead_materiais    id, lead_id, material_id, enviado_por, enviado_em   (registro de envio ao lead)
despesas          id, data, categoria, descricao, valor, vendedor_id (opcional), forma_pagamento,
                  comprovante_url, criado_por
categorias_despesa, categorias_material, motivos_perda   listas simples
```

### Regras de acesso (RLS) — obrigatórias

- `leads`:
  - gestor e secretária leem todos;
  - vendedor lê e atualiza **apenas** os leads em que `vendedor_id` é ele;
  - **só o gestor** altera `vendedor_id`.
- `comissoes`: gestor lê todas; vendedor lê só as dele; secretária **nenhuma**.
- `despesas`, `regras_comissao`, `produtos` (edição), `profiles` (edição): **somente gestor**.
- `materiais`: gestor cria, edita e exclui; vendedores (e secretária, se aprovado) só leem os ativos. Arquivos no bucket privado `materiais`, baixados por link assinado.
- Mudar o lead para **Comissão** e marcar comissão como **paga**: somente gestor.
- A secretária não recebe `valor_venda` nem comissões. Use uma view sem essas colunas.
- Toda regra também é conferida no banco, não só escondida na tela.

---

## 13. Ordem de construção (uma fase por pedido no Lovable)

1. **Fase 1 — Base:**
   - login Google;
   - Configurações › Usuários (perfis e limite de 10 vendedores);
   - menu por perfil;
   - RLS.
2. **Fase 2 — Leads:**
   - cadastro manual;
   - tabela com coluna Vendedor (só o gestor edita);
   - direcionamento em lote;
   - importação de Excel com pré-visualização;
   - exportar e imprimir.
3. **Fase 3 — Régua e Área do vendedor:**
   - etapas Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão (+ Perdido);
   - quadro e lista;
   - histórico;
   - botão WhatsApp;
   - exportar Excel/PDF/WhatsApp;
   - "Ver como vendedor" para o gestor.
4. **Fase 4 — Produtos e comissões:**
   - cadastro de produtos;
   - regras de comissão: % ou valor fixo sobre a venda efetivada (seção 11.1);
   - cálculo automático ao chegar em Pagamento;
   - comissões na área do vendedor.
5. **Fase 5 — Materiais de apoio:**
   - upload de PDF, JPG e DOC pelo gestor;
   - biblioteca para os vendedores;
   - "Enviar material" no detalhe do lead.
6. **Fase 6 — Financeiro:**
   - despesas com comprovante;
   - pagamento de comissões (move o lead para Comissão);
   - resumo mensal.
7. **Fase 7 — Dashboard do gestor:** indicadores, funil, ranking, gráficos e alertas.

---

## 14. Visual

- **Tema escuro premium:**
  - fundo #0a0e11, painéis #11171b, bordas #1f282e;
  - texto #e6edf0, texto secundário #8e9ba3.
- **Cores:**
  - principal ciano #13a69b (botões) e #3ee0d0 (destaques);
  - âmbar #f0b03a (pendências);
  - rosa #f25a8c (atrasos).
- Fonte **Inter**. Números com algarismos alinhados (tabular). Valores sempre em **R$** (ex.: R$ 90.000).
- Telefone formatado (11) 90000-0000. Datas em dd/mm/aaaa.
- Tudo em português: nada de "Leads/Boards/Inbox" em inglês nos menus, exceto "Leads", que é o termo da equipe.
- Responsivo: o vendedor usa muito pelo celular. Os cards da régua precisam funcionar no toque.

---

## 15. Critérios de aceite (checklist)

- [ ] Vendedor logado não consegue ver, nem pela API, lead de outro vendedor.
- [ ] Secretária cadastra e importa leads, mas não consegue escolher o vendedor.
- [ ] Gestor direciona 20 leads de uma vez para um vendedor.
- [ ] Importação de 100 linhas mostra a pré-visualização e aponta duplicados e erros antes de salvar.
- [ ] 11º vendedor ativo é bloqueado.
- [ ] Vendedor exporta os próprios leads em Excel e imprime em PDF.
- [ ] Gestor usa "Ver como vendedor" e vê exatamente a mesma tela.
- [ ] Mudar a etapa grava o histórico com autor e data.
- [ ] Secretária não vê valores, comissões nem financeiro.
- [ ] Despesa com foto do comprovante aparece no resumo do mês.
- [ ] Usuário com e-mail Google não cadastrado não entra.
- [ ] Lead em Pagamento com regra 5% e valor pago R$ 100.000 gera comissão a pagar de R$ 5.000.
- [ ] Regra de valor fixo R$ 3.000 gera R$ 3.000 por venda efetivada, independentemente do valor.
- [ ] Mudar a regra do vendedor não altera comissões já calculadas.
- [ ] Gestor marca a comissão como paga e o lead vai para a etapa Comissão.
- [ ] Gestor envia um PDF e um JPG; o vendedor visualiza, baixa e compartilha no WhatsApp.
- [ ] Vendedor não consegue excluir nem enviar materiais.

---

## 16. Dados de teste

Use **somente dados fictícios**:
- nomes inventados;
- telefones (11) 90000-00xx;
- e-mails @exemplo.test.

Nunca use dados reais de médicos ou pacientes para testar.

---

## 17. Decisões pendentes (responder antes das fases indicadas)

| # | Decisão | Fase |
|---|---|---|
| 1 | Manter a opção **Perdido** fora da régua? (sugestão: sim) | 3 |
| 2 | Gestor no "Ver como" pode editar ou só ver? | 3 |
| 3 | Quem move para **Pagamento**: vendedor ou só o gestor? | 3 |
| 4 | Dias para considerar lead "parado" | 3 / 7 |
| 5 | Campos extras do lead (e-mail, cidade, CRM, origem) | 2 |
| 6 | Comissão por **vendedor** ou por **produto**? E pagamento parcelado: comissão por parcela ou só quando quitar? | 4 |
| 7 | Secretária também acessa os Materiais de apoio? Limite de tamanho (20 MB)? | 5 |
| 8 | Lead de vendedor desativado volta para "Aguardando direcionamento"? | 1 |
| 9 | Financeiro mostra saldo ou só gastos? | 6 |

**Já definido pela gestora:**
- Etapas: Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão.
- Comissão: % sobre a venda efetivada **ou** valor fixo estipulado por venda efetivada.
- Materiais de apoio: arquivos PDF, JPG e DOC.
