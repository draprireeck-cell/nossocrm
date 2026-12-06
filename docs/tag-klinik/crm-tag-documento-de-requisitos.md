# CRM TAG — Documento de Requisitos

**Versão 1.0 · dezembro/2026**
Documento independente de plataforma. Serve para qualquer caminho de construção: ferramenta no-code, low-code ou desenvolvimento sob medida.

**Como ler**
- A **Parte A** explica o CRM: o que é, para quem e o que resolve.
- As **Partes B a G** dizem exatamente como ele deve funcionar.
- A **Parte H** é o passo a passo de construção, em fases. Cada fase tem entrega e teste de aceite.
- A **Parte J** lista o que ainda falta decidir, com uma sugestão padrão para cada item. Se não houver decisão até a fase indicada, vale a sugestão.

---

## PARTE A — Contexto

### A1. O que é o CRM TAG

O CRM TAG é o sistema comercial interno da TAG para vender **cotas** a **médicos**.

Ele controla o caminho completo de cada comprador:
1. o lead entra no sistema;
2. o gestor distribui o lead a um vendedor e define o produto;
3. o vendedor conduz a venda pela régua;
4. o pagamento é registrado;
5. a comissão é paga ao vendedor.

Tudo fica registrado, com controle financeiro e visão de resultados para o gestor.

### A2. Problema que resolve

| Hoje (sem sistema) | Com o CRM TAG |
|---|---|
| Leads espalhados em planilhas e no WhatsApp | Base única de leads, com histórico de cada contato |
| Distribuição manual e sem rastreio | Gestor direciona cada lead a um vendedor, com registro |
| Sem visão do estágio de cada negociação | Régua de 6 etapas, com alertas de lead parado |
| Comissão calculada à mão | Comissão calculada automaticamente pela regra de cada vendedor e produto |
| Despesas comerciais sem comprovante organizado | Financeiro com lançamento e comprovante anexado |
| Gestor sem visão consolidada | Painel por vendedor e painel geral de resultados |

### A3. Quem usa

| Perfil | Quantidade | Papel |
|---|---|---|
| **Gestor** | 1 (ou mais, se a TAG quiser) | Dono das regras. Distribui leads, define produtos, comissões e alertas, acompanha resultados e paga comissões. |
| **Secretária** | 1 ou mais | Alimenta o sistema: cadastra e importa leads e lança receitas e despesas com comprovante. |
| **Vendedor** | até **10 ativos** | Conduz os próprios leads pela régua até o pagamento. |

### A4. Fluxo em uma linha

**Lead cadastrado** (secretária/gestor) → **gestor define vendedor e produto** → **vendedor conduz a régua** (Contato → Reunião → Proposta → Fechamento → Pagamento) → **comissão calculada** → **gestor paga a comissão** (etapa Comissão).

### A5. Fora do escopo

- Prontuário, dados clínicos ou qualquer informação de saúde de pacientes.
- Emissão de nota fiscal, boleto ou cobrança automática.
- Integração com WhatsApp por API: o sistema apenas **abre** o WhatsApp com o número e o texto prontos.

---

## PARTE B — Regras de negócio (definidas pela gestora)

Estas regras são obrigatórias. Toda regra marcada com 🔒 deve ser **garantida no servidor ou no banco**, não apenas escondida na tela.

| Código | Regra |
|---|---|
| **RN-01** | Nome do sistema: **CRM TAG**. |
| **RN-02** 🔒 | Só acessa quem foi **cadastrado pelo gestor**: e-mail Google e perfil. Não existe tela de "criar conta". |
| **RN-03** | Login **somente com conta Google** (Gmail). |
| **RN-04** 🔒 | No máximo **10 vendedores ativos** ao mesmo tempo. |
| **RN-05** | Secretária e gestor cadastram leads, manualmente ou por importação de Excel. |
| **RN-06** 🔒 | **Só o gestor** define o **vendedor** de cada lead. |
| **RN-07** 🔒 | **Só o gestor** define o **produto** de cada lead, sempre na aba Leads. O vendedor **nunca** escolhe nem troca o produto. |
| **RN-08** 🔒 | O gestor só pode atribuir a um lead um produto **liberado para o vendedor** daquele lead. |
| **RN-09** 🔒 | O vendedor vê **somente os próprios leads**, comissões, mensagens e alertas. |
| **RN-10** | Régua fixa, nesta ordem: **Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão**. Os nomes e as cores podem ser editados; a ordem e a função de cada etapa, não. |
| **RN-11** 🔒 | O lead só avança para **Proposta** se o gestor já tiver definido o produto. Sem produto, o sistema bloqueia e avisa o gestor. |
| **RN-12** 🔒 | **Um produto por comprador.** Cada comprador compra **no máximo um produto**, uma única vez. **Não há exceção**, nem pelo gestor. |
| **RN-13** 🔒 | **Identificação do comprador:** **nome + especialidade**. Se já existir uma venda (Fechamento, Pagamento ou Comissão) para o mesmo nome e especialidade, o sistema bloqueia uma nova venda, em qualquer lead e com qualquer vendedor. |
| **RN-14** | **Venda efetivada** = lead que chegou à etapa **Pagamento** (pagamento do cliente recebido). |
| **RN-15** | **Comissão** = **% sobre a venda efetivada** **ou** **valor fixo (R$) por venda efetivada**. |
| **RN-16** | A regra de comissão é definida por **vendedor × produto**. Se o vínculo não tiver regra própria, vale a **regra padrão do vendedor**. |
| **RN-17** 🔒 | A comissão grava a regra e o valor **do momento** da venda efetivada. Mudar a regra depois **não altera** comissões já calculadas. |
| **RN-18** 🔒 | **Só o gestor** marca a comissão como paga. Isso move o lead para a etapa **Comissão** e gera uma despesa no Financeiro. |
| **RN-19** 🔒 | Se o gestor **retirar um produto** de um vendedor, os leads em andamento desse vendedor com esse produto ficam **travados** (não avançam) até o gestor trocar o produto ou o vendedor, na aba Leads. |
| **RN-20** | Materiais de apoio: arquivos **PDF, JPG/PNG e DOC/DOCX**. Só o gestor envia, substitui e exclui. |
| **RN-21** 🔒 | Financeiro: a **secretária lança** receitas e despesas com valor, destino/categoria e comprovante. Só o **gestor** vê a visão geral (resumo, saldo e relatórios). |
| **RN-22** 🔒 | A secretária **não vê** valores de venda, comissões nem o resumo financeiro. |
| **RN-23** | O gestor envia **e-mail** ao vendedor pelo sistema. Cada mensagem fica registrada no **painel daquele vendedor**, visível para ele e para o gestor. |
| **RN-24** | **Alertas** no sistema (sino) e por e-mail, incluindo a régua do lead. O gestor define as regras dos alertas em Configurações. |
| **RN-25** | **Configurações é a central**: tudo o que o gestor parametriza ali alimenta as outras áreas. Mudar um parâmetro não exige mudar código. |
| **RN-26** | Cada vendedor tem o seu **"Painel do vendedor [Nome]"**. O gestor abre cada painel **separadamente** e tem também o **"Painel geral de resultados"**. |

---

## PARTE C — Perfis e permissões

| Recurso | Gestor | Secretária | Vendedor |
|---|:-:|:-:|:-:|
| Painel geral de resultados | ✅ | — | — |
| Painel de cada vendedor (um por vez) | ✅ | — | só o próprio |
| Aba Leads: ver todos | ✅ | ✅ | — |
| Cadastrar, editar e importar leads | ✅ | ✅ | — |
| **Definir vendedor do lead** | ✅ | só vê | — |
| **Definir produto do lead** | ✅ | só vê | só vê (nos leads dele) |
| Mudar a etapa do lead | ✅ | — | só nos leads dele |
| Exportar e imprimir leads | ✅ | ✅ | só os dele |
| Ver comissões | todas | — | só as dele |
| Cadastrar produtos e liberar por vendedor | ✅ | — | — |
| Ver "Meus produtos" | — | — | ✅ |
| Materiais de apoio: enviar e excluir | ✅ | — | — |
| Materiais de apoio: ver, baixar e compartilhar | ✅ | *[J-07]* | ✅ |
| Financeiro: lançar receita ou despesa | ✅ | ✅ (vê só os próprios lançamentos) | — |
| Financeiro: visão geral e conferência | ✅ | — | — |
| Pagar comissão | ✅ | — | — |
| Enviar e-mail ao vendedor | ✅ | — | — |
| Ver mensagens do gestor | todas | — | só as dele |
| Receber alertas | ✅ | os dela | os dele |
| Configurações | ✅ | — | — |

---

## PARTE D — Estrutura do sistema (menus e telas)

| Menu | Quem vê | Função |
|---|---|---|
| **Painel geral** | Gestor | Tela inicial do gestor: resultados consolidados |
| **Painéis dos vendedores** | Gestor | Cartões dos vendedores; cada um abre o painel daquele vendedor |
| **Meu painel** | Vendedor | Tela inicial do vendedor: os leads, a régua e as comissões dele |
| **Leads** | Gestor e secretária | Base completa de leads; aqui o gestor define vendedor e produto |
| **Materiais de apoio** | Gestor e vendedores | Biblioteca de arquivos |
| **Financeiro** | Gestor e secretária | Lançamentos; o gestor também tem a visão geral e o pagamento de comissões |
| **Configurações** | Gestor | Central de parâmetros |
| 🔔 **Sino** (topo) | Todos | Alertas de cada usuário |

---

## PARTE E — Especificação das telas

### E1. Login

1. Tela com o logotipo TAG e o botão **"Entrar com Google"**.
2. O sistema confere se o e-mail está cadastrado e ativo.
3. Se não estiver, mostra: *"Seu acesso ainda não foi liberado. Fale com o gestor."*
4. Se estiver, abre a tela inicial do perfil: o gestor vai para o Painel geral, a secretária para Leads e o vendedor para Meu painel.
5. O primeiro usuário do sistema é criado como **Gestor**.

### E2. Aba Leads (gestor e secretária)

**Campos do lead**

| Campo | Tipo | Obrigatório | Quem preenche |
|---|---|:-:|---|
| Nome | texto | ✅ | secretária ou gestor |
| Especialidade | texto ou lista (ex.: Dermatologia) | ✅ | secretária ou gestor |
| Telefone (WhatsApp) | (11) 90000-0000 | ✅ | secretária ou gestor |
| Observação | texto longo | — | secretária ou gestor |
| Etapa | régua | automático | sistema / vendedor |
| Produto | lista dos produtos **liberados para o vendedor do lead** | — | **só o gestor** |
| Vendedor | lista dos vendedores ativos | — | **só o gestor** |
| Cadastrado por / em | automático | — | sistema |

**Tabela**
- Colunas, nesta ordem: **Nome · Especialidade · Telefone · Observação · Etapa · Produto · Vendedor**. A última coluna é Vendedor.
- O gestor edita **Produto** e **Vendedor** direto na linha. A secretária só lê.
- Ao trocar o vendedor, a lista de produtos se ajusta aos produtos liberados para o novo vendedor. Se o produto atual não for liberado para ele, o campo fica vazio e o gestor escolhe de novo.
- **Ações em lote (só gestor):** selecionar várias linhas → **"Direcionar para…"** (vendedor) e **"Definir produto…"**.
- **Busca:** nome, especialidade e telefone.
- **Filtros:** vendedor (incluindo "Sem vendedor"), produto (incluindo "Sem produto"), etapa.
- **Destaques:**
  - "Sem vendedor";
  - "Sem produto";
  - "Produto não liberado" (RN-19);
  - "Comprador já possui venda" (RN-12/13).
- **Botões:** + Novo lead · Importar Excel · Exportar Excel · Imprimir.

**Aviso de duplicidade (ao cadastrar ou importar)**
- Mesmo **nome + especialidade** já cadastrado: *"Já existe um lead com este nome e especialidade"*, com link para o lead existente.
- Mesmo **telefone** já cadastrado: aviso semelhante, só informativo.

**Importação de Excel**
1. Botão **"Baixar modelo"**: planilha com as colunas `Nome | Especialidade | Telefone | Observação | Vendedor | Produto`.
2. A pessoa envia o arquivo `.xlsx` ou `.csv`.
3. **Pré-visualização** antes de salvar:
   - linhas válidas em verde;
   - linhas com erro em vermelho, com o motivo (campo obrigatório vazio, telefone inválido, duplicado, produto não liberado);
   - contador do tipo *"48 serão importados, 2 com erro"*.
4. As colunas **Vendedor** e **Produto** só valem quando **o gestor** importa. Quando a secretária importa, elas são ignoradas.
5. Botão **"Importar 48 leads"**, com resumo final.

### E3. Régua do lead

| # | Etapa | O que registra | Quem move | Condição para entrar |
|:-:|---|---|---|---|
| — | *Aguardando direcionamento* | lead sem vendedor | — | estado inicial |
| 1 | **Contato** | primeiro contato feito | automático ao direcionar; vendedor registra o contato | ter vendedor |
| 2 | **Reunião** | data e hora da reunião | vendedor | — |
| 3 | **Proposta** | valor proposto | vendedor | **produto definido pelo gestor** (RN-11) |
| 4 | **Fechamento** | valor da venda | vendedor | **comprador sem outra venda** (RN-12/13) |
| 5 | **Pagamento** | data e valor pago = venda efetivada | *[J-03]* | valor pago informado |
| 6 | **Comissão** | comissão paga | **só o gestor**, pelo Financeiro | comissão marcada como paga |

- Cada mudança grava um **histórico**: data, hora, quem mudou, etapa anterior, etapa nova e observação.
- **Perdido** *[J-01]*: o lead pode ser marcado como perdido em qualquer etapa, com motivo obrigatório. Ele sai da régua ativa e fica no histórico.
- **Lead parado** *[J-04]*: destaque e alerta quando o lead passa X dias na mesma etapa.
- **Bloqueios mostrados ao usuário:**
  - sem produto, ao tentar ir para Proposta: *"Produto ainda não definido pelo gestor."*;
  - comprador com venda, ao tentar ir para Fechamento: *"Este comprador já possui uma venda: [produto], com [vendedor]."*;
  - produto retirado do vendedor: *"Produto não liberado para este vendedor. Aguarde o gestor."*

### E4. Meu painel — "Painel do vendedor [Nome]"

O vendedor entra e cai direto aqui. Ele vê **somente os leads dele**.

| Bloco | Conteúdo |
|---|---|
| 1. Resumo | meus leads · leads por etapa · reuniões da semana · vendas do mês · comissão do mês (a receber e paga) |
| 2. Régua | quadro por etapa (arrastar o card muda a etapa) ou lista, com alternância entre as duas visões |
| 3. Detalhe do lead | dados, especialidade, produto (só leitura), observação, histórico, botão **WhatsApp**, botão **Enviar material**, botão **Avançar etapa** |
| 4. Meus produtos | produtos liberados pelo gestor: nome, descrição, valor de referência, regra de comissão, materiais vinculados |
| 5. Minhas comissões | venda, produto, valor, comissão e status (prevista / a pagar / paga), com total por mês |
| 6. Mensagens do gestor | e-mails recebidos, com status lido/não lido |
| 7. Alertas | os alertas do vendedor |
| 8. Exportar | Excel dos meus leads · imprimir/PDF · enviar o Excel pelo WhatsApp (compartilhamento do celular) |

### E5. Painéis dos vendedores (gestor)

1. **Lista em cartões**, um por vendedor ativo, com:
   - nome;
   - leads ativos;
   - vendas do mês (R$);
   - comissão a pagar;
   - alertas pendentes.
2. Clicar no cartão abre o **"Painel do vendedor [Nome]"**: a mesma tela que o vendedor vê, com a faixa *"Você está vendo o painel de [Nome]"*.
3. Setas ou um seletor no topo levam ao **próximo vendedor**, sem voltar à lista.
4. Dentro do painel, o gestor pode:
   - **enviar e-mail** ao vendedor;
   - ir para os **produtos liberados** daquele vendedor;
   - alterar etapas *[J-02]*.

### E6. Painel geral de resultados (gestor)

**Filtro de período:** este mês · mês passado · últimos 90 dias · personalizado.

| Bloco | Conteúdo |
|---|---|
| Indicadores | leads cadastrados · sem vendedor · sem produto · em negociação · vendas fechadas (qtd e R$) · pagamentos recebidos (R$) · conversão (vendas efetivadas ÷ leads direcionados) · comissões a pagar (R$) |
| Funil | quantidade de leads em cada etapa |
| Ranking de vendedores | leads, reuniões, propostas, vendas, R$ vendido, conversão e comissão; clicar abre o painel do vendedor |
| Vendas por produto | quantidade e R$ por produto, e quem vendeu |
| Vendas por mês | barras dos últimos 6 meses |
| Pendências | leads sem vendedor · sem produto · parados · reuniões de hoje · comissões a pagar |
| Financeiro resumido | despesas do mês por categoria · saldo do mês |

### E7. Materiais de apoio

- **Gestor:**
  - envia o arquivo com título, descrição, categoria e produto vinculado (opcional);
  - pode substituir por nova versão, desativar ou excluir.
- **Vendedor:**
  - vê a biblioteca em cartões e busca por título e categoria;
  - pode **visualizar**, **baixar** e **compartilhar no WhatsApp**.
- No detalhe do lead, **"Enviar material"** abre o WhatsApp do lead com o link. O envio fica registrado no histórico do lead.
- Os arquivos ficam em **armazenamento privado**. Os links de acesso são temporários (ex.: 7 dias) e nunca públicos.
- Limite por arquivo: *[J-07]*.

### E8. Financeiro

**Lançamento (secretária e gestor)**

| Campo | Obrigatório |
|---|:-:|
| Tipo: Receita ou Despesa | ✅ |
| Data | ✅ |
| Valor (R$) | ✅ |
| Destino / categoria (lista definida em Configurações; ex.: Almoço, Transporte, Combustível, Hospedagem, Marketing, Venda de cota) | ✅ |
| Descrição | ✅ |
| Forma de pagamento (Pix, cartão, dinheiro, boleto, transferência) | ✅ |
| Vendedor relacionado | — |
| Lead / venda relacionada | — |
| Comprovante (foto pela câmera, PDF ou DOC) | *[J-09]* |

- **Status:** Lançado → Conferido pelo gestor, ou Recusado com motivo *[J-10]*.
- A secretária vê **apenas a lista dos próprios lançamentos**, com o status.

**Visão geral (só gestor)**
- Receitas, despesas por categoria, comissões pagas e a pagar, **saldo**, gráfico mês a mês.
- Filtros: período, tipo, categoria, vendedor e status.
- Exportar em Excel e PDF, com os links dos comprovantes.

**Pagamento de comissões (só gestor)**
1. A lista mostra as comissões **a pagar**: vendedor, comprador, produto, valor pago, regra aplicada e comissão.
2. **"Marcar como paga"** pede a data, a forma de pagamento e o comprovante.
3. O sistema, automaticamente:
   - grava a comissão como **paga**;
   - cria uma **despesa** na categoria "Comissões";
   - move o lead para a etapa **Comissão**.

### E9. Comunicação e alertas

**E-mail do gestor ao vendedor**
- Pode ir para um vendedor, para vários ou para todos.
- Tem assunto, mensagem, anexo opcional e lead vinculado opcional.
- O e-mail chega no Gmail do vendedor **e** fica registrado em "Mensagens do gestor", no painel daquele vendedor.
- Status: **Enviado → Lido** (marcado quando o vendedor abre a mensagem no sistema).
- Resposta do vendedor pelo sistema: *[J-11]*.

**Alertas (o gestor configura cada um)**

| Alerta | Gatilho | Para quem |
|---|---|---|
| Lead direcionado | gestor direcionou o lead | vendedor |
| Lead sem vendedor | X horas sem direcionamento | gestor |
| Lead sem produto | lead com vendedor e sem produto há X horas | gestor |
| Produto não liberado | produto retirado de um vendedor com leads em andamento | gestor |
| Lead parado | X dias na mesma etapa (prazo **por etapa**) | vendedor e gestor |
| Reunião próxima | X horas antes da reunião | vendedor |
| Fechamento sem pagamento | X dias em Fechamento | vendedor e gestor |
| Comissão a pagar | lead chegou em Pagamento | gestor |
| Mensagem do gestor | e-mail enviado | vendedor |
| Lançamento para conferir ou sem comprovante | lançamento novo ou incompleto | gestor |
| Lançamento recusado | gestor recusou o lançamento | secretária |
| Novo material | material publicado | vendedores |

- Cada alerta aparece no **sino** e, se configurado, também por **e-mail**.
- **Resumo diário por e-mail** (opcional), no horário definido pelo gestor.
- O alerta se encerra sozinho quando a situação é resolvida.

### E10. Configurações (gestor) — a central

| Seção | Parâmetros | Alimenta |
|---|---|---|
| **Usuários** | e-mail Google, nome, perfil, ativo/inativo; limite de 10 vendedores | acesso e menus de todo o sistema |
| **Vendedores** | dados do vendedor e **regra de comissão padrão** | Leads · painéis · comissões |
| **Produtos** | nome, descrição, valor de referência, materiais vinculados, ativo/inativo | Leads · painéis · comissões · materiais · receitas |
| **Produtos por vendedor** | produtos liberados para cada vendedor e **regra de comissão de cada vínculo** (opcional) | lista de produtos na aba Leads · "Meus produtos" · cálculo da comissão |
| **Regras de comissão** | nome, tipo (% ou R$ fixo), valor, início da vigência | cálculo automático |
| **Etapas** | nomes e cores (a ordem é fixa) | régua · funil · alertas |
| **Motivos de perda** | lista editável | Perdido · painel geral |
| **Categorias financeiras** | receitas e despesas; comprovante obrigatório sim/não | Financeiro |
| **Categorias de materiais** | lista editável | Materiais de apoio |
| **Alertas** | por alerta: ativo, prazo (por etapa quando couber), destinatários, canal (sino/e-mail) e horário do resumo diário | sino e e-mails |
| **E-mail** | nome do remetente, e-mail de resposta, assinatura | e-mails do gestor e alertas |

---

## PARTE F — Cálculo da comissão (passo a passo)

1. O lead chega em **Pagamento**, com o **valor pago** informado.
2. O sistema busca a regra do vínculo **vendedor × produto**. Se o vínculo não tiver regra, usa a **regra padrão do vendedor**.
3. O sistema calcula:
   - **regra em %** → comissão = valor pago × % ÷ 100;
   - **regra de valor fixo** → comissão = valor fixo em R$, uma vez por venda.
4. O sistema grava a comissão como **A pagar**, com a regra, o tipo e o valor aplicados (RN-17).
5. O gestor paga a comissão → status **Paga** → o lead vai para a etapa **Comissão**.

**Status da comissão**

| Momento | Status |
|---|---|
| Lead em Fechamento | **Prevista** (estimativa sobre o valor fechado) |
| Lead em Pagamento | **A pagar** |
| Gestor registrou o pagamento | **Paga** |

**Exemplos para teste**
- Ana, Cota A, regra de 5%, valor pago R$ 100.000 → comissão de **R$ 5.000**.
- Ana, Cota B, regra fixa de R$ 3.000, valor pago R$ 80.000 → comissão de **R$ 3.000**.
- Pagamento parcelado: *[J-06]*.

---

## PARTE G — Dados e requisitos técnicos

### G1. Entidades (modelo de dados)

| Entidade | Campos principais |
|---|---|
| **usuarios** | id, e-mail Google, nome, perfil (gestor / secretária / vendedor), ativo |
| **vendedores** | id, usuário, telefone, regra de comissão padrão |
| **produtos** | id, nome, descrição, valor de referência, ativo |
| **vendedor_produtos** | vendedor, produto, ativo, regra de comissão (opcional) — único por vendedor + produto |
| **regras_comissao** | id, nome, tipo (% / fixo), valor, início da vigência |
| **etapas** | id, código fixo, nome, cor, ordem |
| **leads** | id, nome, especialidade, telefone, observação, vendedor, produto, etapa, data de entrada na etapa, valor proposto, valor da venda, valor pago, data do pagamento, data da reunião, perdido, motivo da perda, chave do comprador, criado por / em |
| **lead_historico** | lead, etapa anterior, etapa nova, alterado por, observação, data |
| **comissoes** | lead, vendedor, produto, regra aplicada, tipo aplicado, valor da regra, valor base, valor da comissão, status, data e forma de pagamento |
| **materiais** | título, descrição, categoria, produto (opcional), arquivo, tipo, tamanho, ativo |
| **lead_materiais** | lead, material, enviado por, data |
| **lancamentos** | tipo, data, valor, categoria, descrição, forma de pagamento, vendedor (opcional), lead (opcional), comprovante, status, motivo da recusa, criado por, conferido por |
| **mensagens** | remetente, vendedor, assunto, corpo, anexo, lead (opcional), enviado em, status de envio, lido em |
| **regras_alerta** | tipo, ativo, prazo, unidade, etapa (opcional), destinatários, canais |
| **alertas** | usuário, tipo, lead (opcional), título, detalhe, criado em, lido em, resolvido em, e-mail enviado em |
| **listas** | categorias financeiras, categorias de materiais, motivos de perda |
| **config_email** | remetente, e-mail de resposta, assinatura, horário do resumo diário |

**Chave do comprador (RN-13):** nome e especialidade normalizados (sem acentos, minúsculas, espaços únicos). Exemplo: "Dra. Ana  Lúcia" + "Dermatologia" → `ana lucia|dermatologia`.
- Remover títulos (Dr., Dra.) da chave: *[J-14]*.
- O banco impede duas vendas com a mesma chave: regra de unicidade aplicada aos leads em Fechamento, Pagamento ou Comissão.

### G2. Regras de acesso (no servidor ou banco, obrigatórias)

- Usuário sem cadastro ativo → nenhum acesso.
- **Vendedor:** lê e altera **apenas** os leads em que ele é o vendedor. Não altera vendedor, produto, nome nem especialidade.
- **Só o gestor** altera **vendedor** e **produto** do lead (RN-06/07). O produto precisa estar liberado para o vendedor (RN-08).
- **Secretária:**
  - não recebe valor de venda, comissões, saldo nem relatórios financeiros;
  - lê e edita só os próprios lançamentos, enquanto não estiverem conferidos.
- **Comissões:** o gestor vê todas, o vendedor só as dele, a secretária nenhuma.
- **Mensagens e alertas:** cada usuário vê só os próprios; o gestor vê todos.
- **Configurações** (regras, produtos, vínculos, usuários, alertas): edição somente pelo gestor.
- **Bloqueios de etapa:**
  - Proposta sem produto (RN-11);
  - Fechamento de comprador que já tem venda (RN-12/13);
  - qualquer avanço com produto não liberado (RN-19);
  - etapa Comissão só pelo gestor (RN-18).

### G3. Requisitos técnicos mínimos (para qualquer plataforma escolhida)

Use esta lista para avaliar a plataforma **antes** de decidir. Os itens obrigatórios são eliminatórios.

| # | Requisito | Por quê | Obrigatório |
|:-:|---|---|:-:|
| 1 | Login com Google e bloqueio de quem não está cadastrado | RN-02/03 | ✅ |
| 2 | Permissões aplicadas **no servidor ou banco** (não só na tela) | RN-09, RN-22 e sigilo das comissões | ✅ |
| 3 | Banco relacional com regras de unicidade e validações | RN-12/13, RN-08, RN-19 | ✅ |
| 4 | Armazenamento **privado** de arquivos, com link temporário | comprovantes e materiais | ✅ |
| 5 | Envio de e-mail transacional (ex.: Resend, SendGrid, Amazon SES) | e-mails do gestor e alertas | ✅ |
| 6 | Rotinas agendadas (ex.: a cada hora) | alertas de lead parado e resumo diário | ✅ |
| 7 | Importar e exportar Excel (.xlsx) | leads e relatórios | ✅ |
| 8 | Responsivo, com uso fluido no celular | os vendedores usam o celular | ✅ |
| 9 | Chaves e senhas guardadas só no servidor | segurança | ✅ |
| 10 | Backup automático e exportação completa dos dados | continuidade, sem ficar preso à plataforma | ✅ |
| 11 | Registro de quem fez cada alteração | auditoria | ✅ |
| 12 | Dados hospedados com conformidade à **LGPD** | dados pessoais de médicos | ✅ |
| 13 | Custo mensal previsível para até ~15 usuários | gestão | recomendado |
| 14 | Código ou dados exportáveis (sair da plataforma sem perder nada) | independência | recomendado |

### G4. Visual

- Estética **clean, sofisticada e premium**, com a identidade TAG.
- Tema e cores conforme o manual da marca TAG. Valores sempre em **R$** (R$ 90.000), datas dd/mm/aaaa, telefone (11) 90000-0000.
- Tudo em português.
- Prioridade ao **celular** para o vendedor: cards da régua que funcionam bem no toque.

### G5. Dados de teste

Use **somente dados fictícios**:
- nomes inventados;
- telefones (11) 90000-00xx;
- e-mails @exemplo.test.

Nunca use dados reais de médicos ou pacientes em testes ou demonstrações.

---

## PARTE H — Passo a passo de construção

Construir **uma fase por vez**. Só avançar quando o teste de aceite da fase passar.

| Fase | O que construir | Teste de aceite da fase |
|:-:|---|---|
| **0. Preparação** | Escolher a plataforma pelo checklist G3 · responder as decisões da Parte J marcadas para as fases 1–2 · reunir o logotipo e as cores da TAG | Plataforma aprovada nos 12 itens obrigatórios |
| **1. Base e acesso** | Login Google · Configurações › Usuários (3 perfis, limite de 10 vendedores) · menus por perfil · regras de acesso (G2) | E-mail não cadastrado não entra · 11º vendedor é bloqueado · cada perfil vê só os seus menus |
| **2. Produtos e vendedores** | Cadastro de produtos · vendedores · produtos liberados por vendedor · regras de comissão (padrão e por vínculo) | Gestor libera a Cota A só para a Ana; o Bruno não a vê |
| **3. Leads** | Cadastro manual · tabela · colunas Produto e Vendedor (só o gestor) · ações em lote · avisos de duplicidade · importação Excel com pré-visualização · exportar e imprimir | Secretária importa 100 linhas sem conseguir escolher vendedor nem produto · gestor direciona 20 leads e define produto em lote |
| **4. Régua e painel do vendedor** | Etapas e bloqueios (RN-11, 12, 13, 19) · histórico · quadro e lista · WhatsApp · Meu painel · Painéis dos vendedores (gestor) | Vendedor não avança para Proposta sem produto · segunda venda para o mesmo nome + especialidade é bloqueada · vendedor não vê leads de outro |
| **5. Comissões** | Cálculo automático em Pagamento · Minhas comissões · status prevista / a pagar / paga | 5% sobre R$ 100.000 = R$ 5.000 · valor fixo de R$ 3.000 = R$ 3.000 · mudar a regra não altera comissões antigas |
| **6. Financeiro** | Lançamentos com comprovante · conferência · visão geral · pagamento de comissões | Secretária lança uma despesa com foto e não vê o saldo · pagar uma comissão gera a despesa e move o lead para Comissão |
| **7. Materiais de apoio** | Upload · biblioteca · compartilhar · "Enviar material" no lead | Vendedor compartilha um PDF no WhatsApp e não consegue excluí-lo |
| **8. Comunicação e alertas** | E-mail do gestor com registro no painel · sino · regras de alerta · rotinas agendadas · resumo diário | E-mail chega no Gmail e aparece só no painel daquele vendedor · mudar um prazo em Configurações muda o alerta sem mexer no código |
| **9. Painel geral** | Indicadores · funil · ranking · vendas por produto · gráficos · pendências | Os números batem com os leads e os lançamentos de teste |
| **10. Homologação** | Rodar todo o checklist da Parte I com dados fictícios · treinar gestor, secretária e 1 vendedor | 100% do checklist aprovado |
| **11. Implantação** | Cadastrar os usuários reais · importar a base real de leads · acompanhar a 1ª semana | Equipe usando sem planilhas paralelas |

---

## PARTE I — Checklist final de aceite

**Acesso**
- [ ] Usuário não cadastrado não entra; usuário desativado perde o acesso.
- [ ] 11º vendedor ativo é bloqueado.
- [ ] Vendedor não acessa, **nem por fora da tela**, leads, comissões ou mensagens de outro vendedor.
- [ ] Secretária não vê valores de venda, comissões nem o resumo financeiro.

**Leads, produto e vendedor**
- [ ] Só o gestor define vendedor e produto, na aba Leads, inclusive em lote.
- [ ] A lista de produtos mostra só os produtos liberados para o vendedor da linha.
- [ ] Vendedor não troca o produto em nenhuma tela.
- [ ] A importação aponta erros e duplicados antes de salvar.

**Régua e bloqueios**
- [ ] Lead sem produto não avança para Proposta e gera alerta ao gestor.
- [ ] Comprador (nome + especialidade) com venda não pode ter outra, em nenhum lead e com nenhum vendedor; não há exceção.
- [ ] Produto retirado do vendedor trava os leads em andamento até o gestor corrigir.
- [ ] Toda mudança de etapa fica no histórico, com autor e data.

**Comissões e financeiro**
- [ ] A comissão é calculada pela regra vendedor × produto (ou pela regra padrão do vendedor).
- [ ] Mudar uma regra não altera comissões antigas.
- [ ] Pagar a comissão gera a despesa e move o lead para Comissão.
- [ ] Lançamento com foto do comprovante entra no resumo do gestor.

**Painéis, materiais e comunicação**
- [ ] O gestor abre o painel de cada vendedor separadamente e passa para o próximo pelas setas.
- [ ] O painel geral mostra todos os vendedores e as vendas por produto.
- [ ] Os materiais são visualizados, baixados e compartilhados; os links expiram.
- [ ] O e-mail do gestor chega no Gmail e fica registrado no painel do vendedor.
- [ ] Os alertas seguem as regras definidas em Configurações.

---

## PARTE J — Decisões pendentes

Se não houver decisão até a fase indicada, **vale a sugestão**.

| # | Decisão | Sugestão padrão | Fase |
|:-:|---|---|:-:|
| J-01 | Manter a opção **Perdido** (com motivo)? | Sim | 4 |
| J-02 | No painel de um vendedor, o gestor pode alterar a etapa ou só ver? | Pode alterar, e o histórico registra que foi o gestor | 4 |
| J-03 | Quem move o lead para **Pagamento**: vendedor ou só o gestor? | Só o gestor, porque essa etapa gera comissão | 4 |
| J-04 | Quantos dias para considerar um lead parado, por etapa? | Contato 2 · Reunião 3 · Proposta 5 · Fechamento 7 | 4 / 8 |
| J-05 | Campos extras do lead (e-mail, cidade/UF, origem)? | E-mail e origem | 3 |
| J-06 | Pagamento parcelado: comissão por parcela ou só na quitação? | Só na quitação (mais simples e seguro) | 5 |
| J-07 | A secretária acessa os materiais? Qual o limite por arquivo? | Não · 20 MB | 7 |
| J-08 | Lead de vendedor desativado volta para "Aguardando direcionamento"? | Sim, para redistribuir | 1 |
| J-09 | Comprovante obrigatório em toda despesa? | Sim | 6 |
| J-10 | Usar a conferência dos lançamentos pelo gestor? | Sim | 6 |
| J-11 | O vendedor pode responder ao gestor pelo sistema? | Sim | 8 |
| J-12 | O vendedor escolhe receber alertas só no sino ou também por e-mail? | Não; quem define é o gestor | 8 |
| J-13 | Quando o lead muda de vendedor, o histórico vai junto? | Sim | 3 |
| J-14 | **Homônimos:** dois médicos diferentes com o mesmo nome e a mesma especialidade seriam bloqueados pela RN-13. Como diferenciar? | Remover títulos (Dr./Dra.) da chave e, se ocorrer, o gestor corrige o nome completo do lead (ex.: acrescentar o sobrenome) | 3 |
