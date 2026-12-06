# CRM TAG Klinik — Especificação para o Lovable

> Documento para colar no Lovable. Comece pelo **Prompt inicial** (seção 1) e depois peça cada **fase** da seção 14, uma de cada vez.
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
- Financeiro: a Secretária lança receitas e despesas (valor, destino/categoria e
  comprovante); o Gestor tem a visão geral do financeiro.
- Comunicação: o Gestor envia e-mails aos vendedores pelo sistema; cada mensagem fica
  registrada no painel do vendedor, visível ao gestor e ao vendedor.
- Alertas por e-mail e no painel (ex.: lead parado na régua), com regras definidas
  pelo Gestor em Configurações.
- Configurações é a central: tudo o que o Gestor parametriza ali (usuários, vendedores,
  produtos, comissões, etapas, categorias financeiras, alertas) alimenta as outras abas.
- Só acessa quem estiver cadastrado pelo Gestor (e-mail Google + perfil).
- O Gestor vê tudo: Dashboard geral, todos os leads, a área de qualquer vendedor
  (seletor "Ver como vendedor"), Financeiro (despesas) e Configurações.

Menus: Dashboard (gestor) · Leads (gestor e secretária) · Área do vendedor ·
Materiais de apoio · Financeiro (gestor e secretária) · Configurações (gestor).
Ícone de sino no topo com os alertas de cada usuário.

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
| Financeiro: lançar receita/despesa com comprovante | ✅ | ✅ | ❌ |
| Financeiro: visão geral (resumo, saldo, relatórios, comissões) | ✅ | ❌ | ❌ |
| Financeiro: pagar comissões | ✅ | ❌ | ❌ |
| Enviar e-mail ao vendedor pelo sistema | ✅ | ❌ | ❌ |
| Ver mensagens recebidas do gestor | ✅ (todas) | ❌ | ✅ (só as dele) |
| Receber alertas (sino e e-mail) | ✅ | ✅ (os dela) | ✅ (os dele) |
| Configurações | ✅ | ❌ | ❌ |

- **[DECIDIR]** No "Ver como vendedor", o gestor só visualiza ou também pode alterar a etapa? *Sugestão: pode alterar, e o histórico registra que foi o gestor.*
- **[DECIDIR]** Quando um lead muda de vendedor, o histórico e as atividades vão junto com o lead? *Sugestão: sim.*

---

## 4. Login e usuários

- Login **somente com Google** (Supabase Auth, provedor Google).
- **Acesso só para usuários cadastrados.** Não existe tela de "criar conta".
- Só entra quem o gestor cadastrou antes em **Configurações › Usuários** (e-mail Gmail + perfil). Isso é conferido no banco a cada login, não só na tela. Um e-mail não cadastrado vê a mensagem: "Seu acesso ainda não foi liberado. Fale com o gestor."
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
7. **Mensagens do gestor:** e-mails recebidos do gestor, com status lido/não lido (seção 11.1). Visível para o vendedor e para o gestor.
8. **Alertas:** os alertas do vendedor (lead parado, reunião próxima etc.), também no sino do topo (seção 11.2).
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

## 10. Financeiro

**Quem faz o quê:**
- A **Secretária alimenta**: lança receitas e despesas com comprovante, valor e destino.
- O **Gestor tem a visão geral**: resumo, saldo, relatórios e comissões. Ele também pode lançar.

### 10.1 Lançamentos (secretária e gestor)

- **Campos do lançamento:**
  - **tipo:** Receita ou Despesa;
  - **data**;
  - **valor (R$)**;
  - **destino / categoria:**
    - despesas, ex.: Almoço, Transporte, Combustível, Hospedagem, Material, Marketing, Outros;
    - receitas, ex.: Venda de cota, Outras receitas;
    - as listas são definidas pelo gestor em Configurações;
  - **descrição**;
  - **vendedor relacionado** (opcional; ex.: almoço do vendedor X);
  - **lead / venda relacionada** (opcional; para receitas de venda);
  - **forma de pagamento** (Pix, cartão, dinheiro, boleto, transferência);
  - **comprovante** (foto, PDF ou DOC), **obrigatório para despesas** **[DECIDIR]**.
- No celular, a secretária pode **tirar a foto do comprovante** direto pela câmera.
- **Status do lançamento:**
  - **Lançado** pela secretária;
  - **Conferido** pelo gestor (botão "Conferir");
  - **Recusado**, com motivo, devolvido à secretária para correção. **[DECIDIR]** Usar essa conferência?
- **O que a secretária vê:**
  - a lista dos lançamentos que ela fez, com o status;
  - **não** vê o resumo, o saldo nem as comissões.

### 10.2 Visão geral do gestor

- **Resumo do mês e do ano:**
  - receitas;
  - despesas por categoria;
  - comissões pagas e a pagar;
  - **saldo**;
  - gráfico mês a mês.
- **Filtros:** período, tipo, categoria, vendedor e status.
- **Exportar** Excel e PDF, com os links dos comprovantes.
- **Alerta** de lançamentos sem comprovante ou aguardando conferência.

### 10.3 Pagamento de comissões (somente gestor)

- Lista das comissões **a pagar** (leads em Pagamento), com vendedor, lead, valor da venda, regra aplicada e valor da comissão.
- Botão **"Marcar como paga"**:
  - pede a data, a forma de pagamento e o comprovante;
  - gera automaticamente uma **despesa** na categoria "Comissões";
  - move o lead para a etapa **Comissão**.
- O vendedor vê o status atualizado na área dele.

---

## 11. Comunicação e alertas

### 11.1 E-mail do gestor para o vendedor

- Na Área do vendedor (ou no "Ver como"), botão **"Enviar e-mail"**:
  - assunto;
  - mensagem;
  - anexo opcional;
  - opção de vincular a um lead.
- Envio para **um vendedor**, **vários** ou **todos**.
- O e-mail sai para o Gmail do vendedor, por um serviço de envio (ex.: Resend, via Supabase Edge Function).
- **Cada mensagem fica registrada no painel do vendedor**, na seção **"Mensagens do gestor"**:
  - visível para o **gestor** e para **aquele vendedor**;
  - mostra data, assunto, texto, anexo e lead vinculado;
  - status **Enviado → Lido** (marcado quando o vendedor abre no sistema).
- O vendedor pode **responder pelo sistema** **[DECIDIR]**. A resposta aparece na mesma conversa, para o gestor.
- O gestor vê o histórico completo de mensagens por vendedor.

### 11.2 Alertas

Todo alerta aparece no **sino do painel** e, se configurado, também por **e-mail**.

| Alerta | Gatilho (parâmetro definido pelo gestor) | Quem recebe (configurável) |
|---|---|---|
| Lead novo direcionado | Gestor direcionou lead ao vendedor | Vendedor |
| Lead parado na etapa | Lead há mais de **X dias** na mesma etapa (X **por etapa**, ex.: Contato 2 dias, Proposta 5 dias) | Vendedor e gestor |
| Reunião próxima | Reunião em **X horas** (ex.: 24 h e 1 h antes) | Vendedor |
| Proposta sem retorno | Proposta enviada há mais de **X dias** sem avançar | Vendedor e gestor |
| Fechamento sem pagamento | Lead em Fechamento há mais de **X dias** | Vendedor e gestor |
| Comissão a pagar | Lead chegou em Pagamento | Gestor |
| Lead aguardando direcionamento | Lead sem vendedor há mais de **X horas** | Gestor |
| Mensagem do gestor | Gestor enviou e-mail | Vendedor |
| Lançamento financeiro sem comprovante / para conferir | Lançamento novo ou incompleto | Gestor (e secretária, se recusado) |
| Novo material de apoio | Gestor publicou material | Vendedores |

- **E-mail de resumo diário** (opcional): um único e-mail por dia, no horário que o gestor escolher, com os alertas pendentes de cada pessoa. Evita excesso de e-mails.
- Alerta resolvido some sozinho. Ex.: o lead avançou de etapa e o alerta "parado" é encerrado.
- O vendedor **não desliga** alertas definidos pelo gestor. **[DECIDIR]** Ele pode pelo menos escolher entre receber só no painel ou também por e-mail?

---

## 12. Configurações (somente gestor)

**Configurações é a central do sistema.** Tudo o que o gestor parametriza aqui alimenta as outras abas:

| Parâmetro em Configurações | Onde é usado |
|---|---|
| Usuários e perfis | Quem entra no sistema e o que cada um vê em todas as abas |
| Vendedores (+ regra de comissão) | Coluna "Vendedor" na aba Leads · Área do vendedor · Dashboard · Comissões |
| Produtos | Proposta e Fechamento na régua · Comissões · Materiais de apoio · Receitas |
| Regras de comissão | Cálculo automático em Pagamento · Área do vendedor · Financeiro |
| Etapas da régua (nomes e cores) | Aba Leads · Área do vendedor · Dashboard (funil) · Alertas |
| Motivos de perda | Opção Perdido na régua · Dashboard |
| Categorias financeiras (receitas e despesas) | Lançamentos da secretária · Visão geral do gestor |
| Categorias de materiais | Aba Materiais de apoio |
| Regras de alertas | Sino do painel e e-mails de todos os perfis |
| Remetente e assinatura de e-mail | E-mails do gestor e alertas |

| Seção | Conteúdo |
|---|---|
| **Usuários** | E-mail Google, nome, perfil (Gestor / Secretária / Vendedor), ativo/inativo, limite de 10 vendedores |
| **Vendedores** | Dados do vendedor (nome, telefone, e-mail, regra de comissão vinculada) |
| **Produtos** | Nome, descrição, valor de referência, ativo/inativo |
| **Regras de comissão** | Ver seção 12.1 |
| **Etapas da régua** | Contato, Reunião, Proposta, Fechamento, Pagamento, Comissão: nomes e cores editáveis; ordem e função fixas |
| **Materiais de apoio** | Categorias dos materiais (o envio dos arquivos fica na própria aba Materiais) |
| **Categorias financeiras** | Listas separadas de receitas e despesas; comprovante obrigatório sim/não por categoria |
| **Alertas** | Para cada alerta da seção 11.2: ativo sim/não, prazo (dias/horas, por etapa quando couber), quem recebe, canal (painel / e-mail) e horário do resumo diário |
| **E-mail** | Nome do remetente, e-mail de resposta e assinatura padrão |
| **Motivos de perda** | Lista editável (preço, momento, concorrente…) |

### 12.1 Regras de comissão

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

## 13. Modelo de dados (Supabase)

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
lancamentos       id, tipo ['receita'|'despesa'], data, valor, categoria_id, descricao, vendedor_id (opcional),
                  lead_id (opcional), forma_pagamento, comprovante_path (Storage privado),
                  status ['lancado'|'conferido'|'recusado'], motivo_recusa, criado_por, conferido_por, criado_em
mensagens         id, remetente_id (gestor), vendedor_id, assunto, corpo, anexo_path, lead_id (opcional),
                  enviado_em, email_status ['enviado'|'falhou'], lido_em, resposta_de (id, opcional)
regras_alerta     id, tipo_alerta, ativo, prazo_valor, prazo_unidade ['horas'|'dias'], etapa_id (opcional),
                  destinatarios ['vendedor','gestor','secretaria'], canal_painel, canal_email
alertas           id, usuario_id, tipo_alerta, lead_id (opcional), titulo, detalhe, criado_em,
                  lido_em, resolvido_em, email_enviado_em
config_email      nome_remetente, email_resposta, assinatura, horario_resumo_diario
categorias_financeiras (tipo receita/despesa, exige_comprovante), categorias_material, motivos_perda   listas
```

### Regras de acesso (RLS) — obrigatórias

- `leads`:
  - gestor e secretária leem todos;
  - vendedor lê e atualiza **apenas** os leads em que `vendedor_id` é ele;
  - **só o gestor** altera `vendedor_id`.
- `comissoes`: gestor lê todas; vendedor lê só as dele; secretária **nenhuma**.
- `lancamentos`:
  - secretária **cria** e **lê só os que ela criou**, e edita enquanto não estiverem conferidos;
  - gestor lê, edita, confere e exclui todos;
  - vendedor **nenhum**.
- Resumo financeiro, saldo e relatórios: **somente gestor** (via função/view protegida).
- `mensagens`: gestor lê e cria todas; vendedor lê **só as dele** e marca como lida; secretária nenhuma.
- `alertas`: cada usuário lê só os próprios; gestor lê todos.
- `regras_alerta`, `config_email`, `regras_comissao`, `produtos` (edição), `profiles` (edição): **somente gestor**.
- Usuário sem cadastro em `profiles` ativo: **nenhum acesso** a nenhuma tabela.
- `materiais`: gestor cria, edita e exclui; vendedores (e secretária, se aprovado) só leem os ativos. Arquivos no bucket privado `materiais`, baixados por link assinado.
- Mudar o lead para **Comissão** e marcar comissão como **paga**: somente gestor.
- **Envio de e-mails e checagem de alertas:** Supabase Edge Functions agendadas (ex.: a cada hora) que leem `regras_alerta`, criam registros em `alertas` e enviam os e-mails. A chave do serviço de e-mail fica só no servidor, nunca no navegador.
- A secretária não recebe `valor_venda` nem comissões. Use uma view sem essas colunas.
- Toda regra também é conferida no banco, não só escondida na tela.

---

## 14. Ordem de construção (uma fase por pedido no Lovable)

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
   - regras de comissão: % ou valor fixo sobre a venda efetivada (seção 12.1);
   - cálculo automático ao chegar em Pagamento;
   - comissões na área do vendedor.
5. **Fase 5 — Materiais de apoio:**
   - upload de PDF, JPG e DOC pelo gestor;
   - biblioteca para os vendedores;
   - "Enviar material" no detalhe do lead.
6. **Fase 6 — Financeiro:**
   - lançamentos de receitas e despesas pela secretária, com comprovante;
   - conferência e visão geral do gestor;
   - pagamento de comissões (move o lead para Comissão);
   - resumo mensal.
7. **Fase 7 — Comunicação e alertas:**
   - e-mail do gestor ao vendedor, com registro no painel;
   - sino de alertas;
   - regras de alertas em Configurações;
   - e-mails de alerta e resumo diário.
8. **Fase 8 — Dashboard do gestor:** indicadores, funil, ranking, gráficos e alertas.

---

## 15. Visual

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

## 16. Critérios de aceite (checklist)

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
- [ ] Secretária lança uma despesa com foto do comprovante, mas não vê o resumo nem o saldo do financeiro.
- [ ] Gestor confere o lançamento e ele entra no resumo do mês.
- [ ] Gestor envia e-mail a um vendedor: o e-mail chega no Gmail e a mensagem aparece no painel desse vendedor (e só dele).
- [ ] Lead parado há mais dias que o prazo da etapa gera alerta no sino e por e-mail, conforme as regras.
- [ ] Gestor muda o prazo de um alerta em Configurações e o comportamento muda sem alterar código.
- [ ] Usuário removido de Configurações › Usuários perde o acesso no próximo login.

---

## 17. Dados de teste

Use **somente dados fictícios**:
- nomes inventados;
- telefones (11) 90000-00xx;
- e-mails @exemplo.test.

Nunca use dados reais de médicos ou pacientes para testar.

---

## 18. Decisões pendentes (responder antes das fases indicadas)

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
| 9 | Comprovante obrigatório para toda despesa? | 6 |
| 10 | Usar a conferência dos lançamentos pelo gestor (Lançado → Conferido / Recusado)? | 6 |
| 11 | Vendedor pode responder as mensagens do gestor pelo sistema? | 7 |
| 12 | Vendedor escolhe receber alertas só no painel ou também por e-mail? | 7 |
| 13 | Prazos iniciais de cada alerta (o gestor pode mudar depois) | 7 |

**Já definido pela gestora:**
- Etapas: Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão.
- Comissão: % sobre a venda efetivada **ou** valor fixo estipulado por venda efetivada.
- Materiais de apoio: arquivos PDF, JPG e DOC.
- Financeiro: a secretária lança receitas e despesas com comprovante; o gestor tem a visão geral.
- Acesso só para usuários cadastrados pelo gestor.
- E-mail do gestor ao vendedor, registrado no painel do vendedor (gestor e vendedor veem).
- Alertas por e-mail e no painel, incluindo a régua do lead, com regras definidas pelo gestor.
- Configurações é a central de parâmetros e alimenta todas as abas.
