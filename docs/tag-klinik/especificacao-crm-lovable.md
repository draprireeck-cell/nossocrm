# CRM TAG — Especificação para o Lovable

> Documento para colar no Lovable. Comece pelo **Prompt inicial** (seção 1) e depois peça cada **fase** da seção 14, uma de cada vez.
> Itens marcados com **[DECIDIR]** dependem de decisão da gestora antes de construir.

---

## 1. Prompt inicial (colar no Lovable)

```
Crie um CRM web em português do Brasil chamado "CRM TAG", usando React + Supabase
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
- Produtos: o Gestor cadastra os produtos em Configurações e define, para cada vendedor,
  quais produtos ele pode vender (com a comissão de cada produto para aquele vendedor).
  Essa lista aparece no painel do vendedor. Só o Gestor troca o produto de um lead,
  na aba Leads, ao lado da coluna Vendedor.
- Cada comprador (lead) compra no máximo UM produto.
- Cada vendedor tem o seu "Painel do vendedor [Nome]". O Gestor abre o painel de cada
  vendedor separadamente e também tem um "Painel geral de resultados" com todos.
- O Gestor vê tudo: Painel geral, todos os leads, o painel de cada vendedor,
  Financeiro e Configurações.

Menus: Painel geral (gestor) · Painéis dos vendedores (gestor) · Leads (gestor e secretária) ·
Meu painel (vendedor) ·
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

O **CRM TAG** organiza a venda da TAG: os leads entram (um a um ou por planilha), o gestor distribui entre os vendedores, cada vendedor acompanha a régua de cada lead (Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão), usa os materiais de apoio no contato com o lead, e o gestor acompanha tudo num dashboard, com controle de comissões e despesas.

**Fora do escopo:** prontuário, dados clínicos de pacientes e qualquer informação de saúde.

---

## 3. Perfis e permissões

| Recurso | Gestor | Secretária | Vendedor |
|---|---|---|---|
| Painel geral de resultados (todos os vendedores) | ✅ | ❌ | ❌ |
| Aba Leads: ver todos | ✅ | ✅ | ❌ |
| Cadastrar / editar lead | ✅ | ✅ | ❌ |
| Importar planilha Excel | ✅ | ✅ | ❌ |
| **Escolher o vendedor do lead** | ✅ | ❌ (só vê) | ❌ |
| Painel do vendedor: o próprio | — | ❌ | ✅ (só o dele) |
| Painel de cada vendedor, um por vez | ✅ | ❌ | ❌ |
| Cadastrar produtos | ✅ | ❌ | ❌ |
| Definir quais produtos cada vendedor vende | ✅ | ❌ | ❌ |
| Ver os produtos que pode vender | ✅ (todos) | ❌ | ✅ (só os liberados para ele) |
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

- **[DECIDIR]** No painel de um vendedor, o gestor só visualiza ou também pode alterar a etapa? *Sugestão: pode alterar, e o histórico registra que foi o gestor.*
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
| Produto | lista dos produtos **liberados para o vendedor do lead** | ❌ (**só o gestor troca**; ver 5.2) |
| Vendedor | lista dos vendedores ativos | ❌ (**só o gestor edita**) |
| Etapa | definida pela régua (seção 6) | automático: "Aguardando direcionamento"; vira "Contato" quando o gestor direciona |
| Cadastrado por / em | automático | — |

- **[DECIDIR]** Adicionar e-mail, cidade/UF, CRM e origem do lead (indicação, Instagram, evento)?

### 5.2 Tabela

- Colunas: **Nome · Telefone · Profissão · Observação · Etapa · Produto · Vendedor** (a **última coluna** é Vendedor).
- Na coluna Vendedor:
  - para o **gestor**, um menu para escolher o vendedor;
  - para a **secretária**, só o nome, ou "Sem vendedor".
- **Coluna Produto, ao lado de Vendedor:**
  - o gestor pode **definir ou trocar o produto** do lead;
  - a lista mostra **só os produtos liberados para o vendedor escolhido** na linha;
  - **somente o gestor troca o produto**, e **somente aqui**, na aba Leads. O vendedor não troca o produto em nenhum lugar;
  - para a secretária, a coluna é só leitura (nome do produto, sem valores).
- **Aviso "produto não liberado":** se o gestor retirar um produto de um vendedor, os leads desse vendedor com esse produto ficam destacados nesta aba. O lead **fica travado** (não avança de etapa) até o gestor trocar o produto ou o vendedor.
- Filtro adicional: **Produto**.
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
| 3 | **Proposta** | Proposta enviada (valor proposto). O produto é o definido pelo gestor na aba Leads; se ainda estiver vazio, o vendedor escolhe **uma vez**, só entre os produtos liberados para ele **[CONFIRMAR]** | vendedor |
| 4 | **Fechamento** | Cliente fechou (informar o **valor da venda**; o produto já vem do lead e não pode ser trocado pelo vendedor) | vendedor |
| 5 | **Pagamento** | Pagamento do cliente recebido = **venda efetivada** (data e valor pago) | vendedor ou gestor **[DECIDIR]** |
| 6 | **Comissão** | Comissão do vendedor paga (fecha o ciclo do lead) | **somente gestor**, ao registrar o pagamento da comissão no Financeiro |

- Lead que desistiu: marcar como **Perdido**, com motivo obrigatório, em qualquer etapa. Ele sai da régua ativa, mas fica no histórico. **[DECIDIR]** Manter essa opção? *Sugestão: sim, senão os leads perdidos ficam parados na régua.*
- Lead sem vendedor fica como **"Aguardando direcionamento"**, que ainda não é uma etapa.
- Cada mudança de etapa grava um **histórico** com data, hora, quem mudou e uma observação opcional.
- Em **Reunião**, mostrar o lead na agenda do vendedor.
- Destacar lead **parado** há mais de X dias na mesma etapa. **[DECIDIR]** X = 7 dias?

---

## 7. Painel do vendedor ("Painel do vendedor [Nome]")

Cada vendedor tem o **seu painel**, com o título **"Painel do vendedor Ana Souza"**. Ele entra e cai direto aqui e vê **somente os leads direcionados a ele**.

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
9. **Meus produtos:** a lista dos produtos que o gestor liberou para este vendedor:
   - nome, descrição e valor de referência;
   - regra de comissão daquele produto, quando houver;
   - materiais de apoio vinculados.
   Só esses produtos aparecem para escolha na Proposta e no Fechamento.
5. **Exportar:**
   - **Excel** (.xlsx) dos meus leads com nome, telefone, profissão, etapa e observação;
   - **Imprimir / PDF**, numa versão limpa para impressão;
   - **Enviar para o WhatsApp**: gera o Excel e abre o compartilhamento do celular (Web Share API). No computador, faz o download.

### 7.2 Painéis dos vendedores (visão do gestor)

- Menu **"Painéis dos vendedores"**: lista dos vendedores ativos em cartões. Cada cartão mostra:
  - nome e foto;
  - leads ativos;
  - vendas do mês (R$);
  - comissão a pagar;
  - alertas pendentes.
- Clicar no cartão abre o **"Painel do vendedor [Nome]"** daquele vendedor, **separado dos demais**: exatamente a mesma tela que o vendedor vê, com uma faixa "Você está vendo o painel de Ana Souza".
- Setas ou um seletor no topo permitem passar para o painel do próximo vendedor, sem voltar à lista.
- Dentro do painel do vendedor, o gestor também:
  - envia e-mail ao vendedor (seção 11.1);
  - ajusta os **produtos liberados** para aquele vendedor (atalho para Configurações).

---

## 8. Painel geral de resultados (tela inicial do gestor)

Visão consolidada de **todos os vendedores e todos os leads**.


**Filtro de período** no topo: este mês, mês passado, últimos 90 dias, personalizado.

| Bloco | Conteúdo |
|---|---|
| Indicadores | Leads cadastrados · Leads sem vendedor · Em negociação · Vendas fechadas (qtd e R$) · Pagamentos recebidos (R$) · Taxa de conversão (vendas efetivadas ÷ leads direcionados) · Comissões a pagar (R$) |
| Funil | Quantidade de leads em cada etapa da régua |
| Ranking de vendedores | Por vendedor: leads, reuniões, propostas, vendas, R$ vendido, conversão, comissão do período |
| Vendas por produto | Quantidade e R$ vendidos por produto no período, e quais vendedores venderam cada um |
| Vendas por mês | Gráfico de barras dos últimos 6 meses |
| Alertas | Leads sem vendedor · Leads parados há mais de X dias · Reuniões de hoje |
| Financeiro resumido | Despesas do mês por categoria · Comissões a pagar |

- Clicar num vendedor do ranking abre o **Painel do vendedor [Nome]** dele.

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

- No **Painel do vendedor [Nome]**, botão **"Enviar e-mail"**:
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
| Vendedores (+ regra de comissão) | Coluna "Vendedor" na aba Leads · Painel do vendedor · Painel geral · Comissões |
| Produtos | Proposta e Fechamento na régua · Comissões · Materiais de apoio · Receitas · Painel geral (vendas por produto) |
| Produtos liberados por vendedor | Bloco "Meus produtos" no Painel do vendedor · lista de produtos na Proposta e no Fechamento daquele vendedor |
| Regras de comissão | Cálculo automático em Pagamento · Painel do vendedor · Financeiro |
| Etapas da régua (nomes e cores) | Aba Leads · Painel do vendedor · Painel geral (funil) · Alertas |
| Motivos de perda | Opção Perdido na régua · Painel geral |
| Categorias financeiras (receitas e despesas) | Lançamentos da secretária · Visão geral do gestor |
| Categorias de materiais | Aba Materiais de apoio |
| Regras de alertas | Sino do painel e e-mails de todos os perfis |
| Remetente e assinatura de e-mail | E-mails do gestor e alertas |

| Seção | Conteúdo |
|---|---|
| **Usuários** | E-mail Google, nome, perfil (Gestor / Secretária / Vendedor), ativo/inativo, limite de 10 vendedores |
| **Vendedores** | Dados do vendedor (nome, telefone, e-mail, regra de comissão vinculada) |
| **Produtos** | Ver seção 12.2 |
| **Produtos × vendedores** | Ver seção 12.2 |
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
- **Regra por vendedor × produto (definido):** em Configurações › Vendedores › [Nome] › Produtos, cada produto liberado tem a sua regra (% ou R$ fixo). Exemplo: Ana vende a Cota A com 5% e a Cota B com R$ 3.000 fixo.
- Cada vendedor também tem uma **regra padrão**, usada quando o produto liberado não tem regra própria.
- A comissão é gravada com a regra e o valor **do momento** da venda efetivada. Mudar a regra depois não altera comissões antigas.

**Ciclo da comissão:**

| Momento | Status da comissão |
|---|---|
| Lead em Fechamento | **Prevista** (estimativa sobre o valor fechado, só para acompanhamento) |
| Lead em Pagamento (venda efetivada) | **A pagar**, com o valor calculado sobre o valor pago |
| Gestor registra o pagamento no Financeiro | **Paga** → o lead vai para a etapa **Comissão** |

Perguntas que ainda ficam:
- **[DECIDIR]** Se o cliente paga parcelado, a comissão é sobre cada parcela recebida ou só quando quitar?

---

### 12.2 Produtos e produtos por vendedor

**Cadastro de produtos** (Configurações › Produtos, só o gestor):
- nome;
- descrição;
- valor de referência (R$);
- categoria **[DECIDIR]** (ex.: cota por unidade);
- materiais de apoio vinculados;
- ativo/inativo. Um produto inativo some das novas propostas, mas continua nas vendas antigas.

**Quais produtos cada vendedor pode vender** (Configurações › Vendedores › [Nome] › Produtos):
- O gestor marca, para cada vendedor, os produtos liberados (caixas de seleção). Também dá para fazer pelo produto: "liberar para todos" ou escolher vendedores.
- Essa liberação:
  - aparece no bloco **"Meus produtos"** do Painel do vendedor;
  - limita a lista de produtos que o gestor pode escolher para os leads daquele vendedor (aba Leads);
  - é conferida no banco: o sistema **recusa** gravar uma venda de produto não liberado para o vendedor.
- **Produto retirado de um vendedor (definido):** os leads em andamento desse vendedor com esse produto ficam **travados** e destacados na aba Leads. **Só o gestor** resolve, trocando o produto (ou o vendedor) do lead **na aba Leads**.
- **Comissão por produto (definido):** cada vínculo vendedor × produto tem a sua regra (% ou R$ fixo). Sem regra própria, vale a regra padrão do vendedor (seção 12.1).

**Um produto por comprador (definido):**
- Cada comprador (lead) compra **no máximo um produto**. O lead tem um único campo Produto e uma única venda.
- O sistema **bloqueia** uma segunda venda para o mesmo comprador:
  - **mesmo lead:** depois do Fechamento, o produto não muda e não se abre outra venda nesse lead;
  - **lead duplicado:** se o telefone do comprador já tiver uma venda (Fechamento, Pagamento ou Comissão) em outro lead, o sistema impede o Fechamento e mostra "Este comprador já tem uma venda: [produto], com [vendedor]".
- O comprador é identificado pelo **telefone**. **[DECIDIR]** Usar também o CPF (se for cadastrado) ou o CRM?
- **[DECIDIR]** O gestor pode abrir uma exceção (liberar uma segunda venda para o mesmo comprador)? *Sugestão: não; a regra vale para todos.*

## 13. Modelo de dados (Supabase)

```
profiles          id (auth.users), email, nome, perfil ['gestor'|'secretaria'|'vendedor'], ativo, criado_em
vendedores        id, profile_id → profiles, telefone, regra_comissao_id
produtos          id, nome, descricao, valor_referencia, categoria, ativo
vendedor_produtos id, vendedor_id → vendedores, produto_id → produtos, ativo,
                  regra_comissao_id (opcional; se vazio, usa a regra padrão do vendedor)   — único (vendedor_id, produto_id)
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
- `regras_alerta`, `config_email`, `regras_comissao`, `produtos` (edição), `vendedor_produtos` (edição), `profiles` (edição): **somente gestor**.
- `vendedor_produtos` e `produtos`: o vendedor lê **só os vínculos dele** e os produtos liberados para ele.
- Gravar `produto_id` num lead exige um vínculo ativo em `vendedor_produtos` para o vendedor do lead. Isso é conferido por gatilho ou função no banco.
- **Só o gestor altera `produto_id`** depois de definido (gatilho no banco). O vendedor só preenche quando ainda estiver vazio **[CONFIRMAR]**.
- Lead com produto não liberado para o vendedor atual: o banco **impede a mudança de etapa** até o gestor corrigir.
- **Um produto por comprador:** índice único parcial sobre o telefone normalizado dos leads com venda (etapa Fechamento, Pagamento ou Comissão). O banco recusa uma segunda venda para o mesmo telefone.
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
3. **Fase 3 — Régua e Painel do vendedor:**
   - etapas Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão (+ Perdido);
   - quadro e lista;
   - histórico;
   - botão WhatsApp;
   - exportar Excel/PDF/WhatsApp;
   - "Painéis dos vendedores" para o gestor (um painel por vendedor).
4. **Fase 4 — Produtos e comissões:**
   - cadastro de produtos;
   - produtos liberados por vendedor e o bloco "Meus produtos" no painel;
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
8. **Fase 8 — Painel geral de resultados:** indicadores, funil, ranking, vendas por produto, gráficos e alertas.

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
- [ ] Gestor abre o "Painel do vendedor Ana" e vê exatamente a mesma tela que a Ana; depois passa para o painel do Bruno, separado.
- [ ] Gestor libera a Cota A só para a Ana: ela vê a Cota A em "Meus produtos" e na Proposta; o Bruno não vê.
- [ ] Tentar gravar uma venda de produto não liberado para o vendedor é recusado pelo banco.
- [ ] Vendedor não consegue trocar o produto do lead; o gestor troca na aba Leads, ao lado da coluna Vendedor.
- [ ] Gestor retira a Cota A da Ana: os leads da Ana com a Cota A ficam travados e destacados até o gestor trocar.
- [ ] Ana vende a Cota A com 5% e a Cota B com R$ 3.000 fixo: cada venda calcula a comissão pela regra do produto.
- [ ] Comprador com venda fechada não pode ter uma segunda venda, nem em outro lead com o mesmo telefone.
- [ ] O Painel geral mostra os resultados de todos os vendedores e as vendas por produto.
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
| 2 | No painel de um vendedor, o gestor pode editar ou só ver? | 3 |
| 3 | Quem move para **Pagamento**: vendedor ou só o gestor? | 3 |
| 4 | Dias para considerar lead "parado" | 3 / 7 |
| 5 | Campos extras do lead (e-mail, cidade, CRM, origem) | 2 |
| 6 | Pagamento parcelado: comissão por parcela ou só quando quitar? | 4 |
| 6b | Se o gestor não definiu o produto, o vendedor escolhe na Proposta (uma vez, entre os liberados) ou o produto é sempre definido pelo gestor? | 3 |
| 6c | Identificar o comprador também por CPF ou CRM, além do telefone? | 2 |
| 6d | Gestor pode abrir exceção para uma segunda venda ao mesmo comprador? (sugestão: não) | 4 |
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
- Nome do sistema: **CRM TAG**.
- O gestor cadastra os produtos e define quais produtos cada vendedor pode vender; isso aparece no painel do vendedor.
- Cada vendedor tem o seu "Painel do vendedor [Nome]"; o gestor vê cada painel separadamente e tem o "Painel geral de resultados" com todos.
- Comissão definida por **vendedor × produto** (% ou R$ fixo), com regra padrão do vendedor.
- **Só o gestor troca o produto** de um lead, na aba Leads, ao lado da coluna Vendedor; leads com produto retirado ficam travados até ele trocar.
- **Um produto por comprador.**
