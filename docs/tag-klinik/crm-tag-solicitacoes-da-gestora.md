# CRM TAG — Tudo o que a gestora solicitou

**Fonte:** todas as mensagens e respostas da gestora nesta conversa, de 05/12/2026 a 06/12/2026.
**Critério:** só entra o que **você pediu ou decidiu**. Sugestões minhas que você não confirmou ficam de fora.

**Como ler:**
- **Parte 1:** a versão **vigente** de cada pedido, por tema.
- **Parte 2:** os pedidos que **mudaram** ao longo da conversa. A versão mais recente vale.
- **Parte 3:** os pontos em que dois pedidos seus se contradizem e precisam de confirmação.
- **Parte 4:** as suas mensagens, em ordem.

---

## PARTE 1 — Pedidos vigentes, por tema

### 1.1 Identidade e finalidade

| Pedido | Quando |
|---|---|
| Nome do sistema: **CRM TAG** | 06/12 |
| Finalidade: vender **cotas de uma empresa médica para médicos** | 05/12 |
| Caminho da venda: contato com o médico → reunião agendada (presencial ou on-line) → proposta → assinatura do contrato de intenção → pagamento → assinatura do contrato | 05/12 |
| **Cota é um produto** | 05/12 (especificação TAG Klinik) |
| Empresa: TAG Klinik – Hospital Dia, Brusque (SC). Moeda em R$, português do Brasil, fuso de São Paulo | 05/12 (especificação) |
| Sistema multiusuário, responsivo, seguro e auditável | 05/12 (especificação) |
| Poder **passar o CRM para a equipe** | 05/12 |

### 1.2 Perfis de usuário

| Perfil | O que você pediu |
|---|---|
| **Gestor** | Acesso a tudo. Vê o total de contatos, as Configurações, o painel de cada vendedor (um de cada vez) e um dashboard geral. Direciona os leads aos vendedores e define o produto. Tem o controle financeiro geral. |
| **Secretária** | Cadastra os leads (informações dos contatos). **Alimenta o Financeiro**: comprovante, valor e destino do gasto, receita ou despesa. |
| **Vendedor** | Vê **somente os leads direcionados a ele**, no próprio painel. Atualiza a etapa de cada lead. Vê as próprias comissões, os produtos que pode vender, as mensagens do gestor e os materiais. |

- No máximo **10 vendedores**. O cadastro deles fica em Configurações.
- **Só acessa quem estiver cadastrado.** O cadastro dos usuários é feito pelo **e-mail do Gmail (Google)**.
- **Configurações: somente o gestor** vê e altera.
- **Cada vendedor só vê o seu painel.** O gestor também vê, para controle.

### 1.3 Aba Leads (contatos)

| Pedido | Quando |
|---|---|
| Campos do lead: **nome, telefone, profissão, observação** | 06/12 |
| Comprador da cota identificado por **nome e especialidade** | 06/12 |
| Cadastro **manual** ou **importação de planilha Excel**, para facilitar cadastros em lote | 05/12 e 06/12 |
| Na **última coluna**, escolher **para qual vendedor** o lead vai | 06/12 |
| **Só o gestor** define o vendedor | 06/12 |
| Nesta aba entram **só os contatos e as suas informações** | 06/12 |
| Campo para escrever **informação adicional** sobre o lead | 05/12 |

### 1.4 Direcionamento e produto

| Pedido | Quando |
|---|---|
| O gestor olha a tabela e escolhe qual lead vai para qual vendedor | 06/12 |
| **Só o gestor troca o vendedor**, na aba Leads, onde ele direciona | 06/12 |
| **O gestor determina qual produto** vai em cada lead | 06/12 |
| **O vendedor só pode vender um produto para cada comprador.** Não se liberam duas vendas | 06/12 |
| Uma vez com um vendedor, o lead **não é enviado a outro** | 05/12 *(ver Parte 3, conflito C1)* |

### 1.5 Produtos

| Pedido | Quando |
|---|---|
| O gestor cadastra os produtos em Configurações | 06/12 |
| Cada produto tem **nome, valor e descrição** | 05/12 |
| O gestor define, **para cada vendedor, quais produtos ele pode vender** | 06/12 |
| Essa informação aparece no **painel do vendedor** | 06/12 |
| A comissão pode ser definida no vínculo **vendedor × produto** (você respondeu "Sim") | 06/12 |

### 1.6 Régua (etapas do lead)

**Etapas vigentes (06/12):** **Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão**

- O vendedor vê em que fase está cada lead e **atualiza** a etapa.
- **Datas** em todas as etapas (pedido de 05/12).
- Toda mudança de etapa registra usuário, data, hora, etapa anterior e etapa nova (especificação de 05/12).
- Registrar o **motivo de perda**, quando houver (especificação de 05/12).

### 1.7 Painel do vendedor ("Painel vendedor [Nome]")

| Pedido | Quando |
|---|---|
| Painel individual, com o nome do vendedor | 06/12 |
| Mostra só os leads transferidos para ele | 06/12 |
| Ele pode **imprimir** a tabela, **exportar planilha** e **enviar a planilha para o WhatsApp** | 06/12 |
| Vê as **comissões** dele | 06/12 |
| Vê o **estágio** de cada lead e o atualiza | 06/12 |
| Vê os **produtos** que pode vender | 06/12 |
| Vê as **mensagens/e-mails do gestor** (gestor e vendedor têm acesso) | 06/12 |
| Acessa os **materiais** necessários | 05/12 |
| Tem controle sobre o **fechamento** e o **pagamento** | 05/12 |

### 1.8 Visão do gestor

| Pedido | Quando |
|---|---|
| **Dashboard** logo no início, em vez da "Visão geral", com o desempenho de todos os vendedores e de todos os leads | 06/12 |
| Selecionar um vendedor e ver **exatamente o que ele vê**: cada painel separado | 06/12 |
| **Painel geral de resultados** de todos | 06/12 |
| Dashboard **ilustrado** | 05/12 |

**Indicadores pedidos na especificação de 05/12:**
- leads cadastrados, novos, sem contato, em atendimento e em negociação;
- propostas, vendas concluídas e vendas perdidas;
- conversão por período, vendedor, produto e especialidade;
- valor vendido e valor recebido, mostrados separadamente;
- comissões geradas, pendentes e pagas;
- metas e atingimento por vendedor;
- atividades vencidas, leads parados e transferências aguardando aprovação;
- filtros por período, vendedor, produto, especialidade, origem e situação.

### 1.9 Comissão

| Pedido | Quando |
|---|---|
| Cálculo: **% sobre a venda efetivada** ou **valor estipulado sobre a venda efetivada** | 06/12 |
| A regra fica em **Configurações** | 06/12 |
| A regra acordada é escolhida **no cadastro do vendedor** | 05/12 |
| Comissão por **vendedor × produto** | 06/12 |
| Comissão considerada devida **ao receber o pagamento** | 05/12 |
| Só a gestão vê as comissões de todos; **cada vendedor vê só a sua** | 05/12 |
| Mudar a regra **não altera** comissões já calculadas | 05/12 (especificação) |

### 1.10 Financeiro

| Pedido | Quando |
|---|---|
| Controle dos **pagamentos** e dos **gastos** (almoço, transporte etc.) | 06/12 |
| A **secretária alimenta**: comprovante, valores e destino do gasto; receita ou despesa | 06/12 |
| O **gestor** tem a **visão do financeiro geral** | 06/12 |

### 1.11 Materiais de apoio

- Arquivos em **PDF, JPG e DOC**, a serem adicionados (06/12).
- Podem ser **baixados** para completar e imprimir (05/12).
- Materiais citados em 05/12:
  - contrato de intenção;
  - contrato de efetivação;
  - material de marketing;
  - script de venda;
  - planilha modelo de cadastro de lead.

### 1.12 Comunicação e alertas

| Pedido | Quando |
|---|---|
| O gestor pode **enviar e-mail ao vendedor** pelo sistema | 06/12 |
| Esse controle aparece no **painel do vendedor**, com acesso do gestor e do vendedor | 06/12 |
| **Alertas** enviados por e-mail | 06/12 |
| Alertas da **régua de atividade** do lead | 06/12 |
| O gestor define a **regra dos alertas** em Configurações | 06/12 |

### 1.13 Configurações (a central)

- O gestor organiza **todos os parâmetros** em Configurações, e eles se interligam com as outras abas.
- Itens pedidos:
  - cadastro dos **vendedores** (até 10);
  - **produtos**;
  - **produtos por vendedor**;
  - **regras de comissionamento**;
  - **usuários** (e-mail Google);
  - **perfis de acesso**;
  - **regras dos alertas**.
- Em cada item, escolher **qual perfil tem acesso** (05/12).

### 1.14 Plataforma e entrega

| Pedido | Quando |
|---|---|
| Documento para construir o CRM em outra plataforma, porque "aqui ficou complexo" | 06/12 |
| A plataforma **ainda não foi definida** | 06/12 |
| Documento **criterioso e objetivo**, passo a passo, depois de contextualizar o CRM | 06/12 |

### 1.15 Segurança e dados (suas restrições permanentes)

- Não reinicializar, substituir nem reescrever a aplicação sem diagnóstico e aprovação.
- Não executar `reset.sql` nem os seeds em banco com dados da TAG.
- Não conectar à produção, não consultar dados reais e não aplicar migrations em produção sem autorização.
- **Somente dados fictícios** em exemplos e testes. **Sem prontuário e sem dados clínicos** de pacientes.
- Não expor chaves, tokens ou credenciais.
- Não fazer commits, deploy ou mudanças irreversíveis sem autorização explícita.
- Regra comercial incompleta: **perguntar**, não inventar.
- Permissões aplicadas **no banco e no servidor**: esconder menus não é controle de acesso.
- Trilha de auditoria completa. Arquivos e materiais **privados** por padrão.

---

## PARTE 2 — Pedidos que mudaram (a última versão vale)

| Tema | Antes | Agora (vigente) |
|---|---|---|
| **Áreas do CRM** | Visão geral, Negócios, Contatos e Atividades (05/12) | "Atividade" virou **Régua do negócio**, e "Negócio" foi eliminado (05/12). Depois: Leads, Régua, Painel do vendedor, Dashboard, Financeiro, Materiais e Configurações (06/12) |
| **Etapas** | Entrada, Qualificação, Proposta, Negociação, Ganho, Perdido (05/12) → Contato, Agendamento, Reunião, Proposta enviada, Assinatura de intenção, Pagamento total/parcial (nº de parcelas pagas), Assinatura de contrato após pagamento integral, Comissionamento (05/12) | **Contato → Reunião → Proposta → Fechamento → Pagamento → Comissão** (06/12) |
| **Campos do lead** | Nome, telefone, especialidade médica/profissão, canal do primeiro contato (WhatsApp, Instagram), confirmação de cadastro no CFM, confirmação de cadastro bancário, informação adicional (05/12) → nome, telefone e profissão; para médico, CRM e UF (decisão da Etapa 4) | **Nome, telefone, profissão e observação**; comprador identificado por **nome e especialidade** (06/12) |
| **Comissão** | % fixo por vendedor, devida ao receber o pagamento (05/12) → regras: valor absoluto ou % por parcela, valor fixo + comissão, comissão após meta (05/12) | **% ou valor estipulado sobre a venda efetivada**, por **vendedor × produto** (06/12) |
| **Distribuição** | Enviar leads em lote para o vendedor (05/12) → escolher o vendedor lead a lead, definitivo (05/12) → secretária solicita e gestor aprova, ou gestor direciona direto (Etapa 4) | **Só o gestor**, na aba Leads, e **só ele troca** (06/12) |
| **Financeiro** | "Somente o gestor" (06/12, 1ª mensagem) | **Secretária lança**, com comprovante; **gestor tem a visão geral** (06/12, complemento) |
| **Secretária** | Cadastros de leads, vendedores e produtos, mais a agenda dos vendedores (05/12) | Cadastra leads e **alimenta o Financeiro** (06/12). Produtos e vendedores ficam com o gestor, em Configurações |
| **Visual** | Off-white, branco, grafite, rose gold e preto (suas preferências) → "Light Premium Technology", com turquesa e azul-petróleo (especificação de 05/12) | **Fundo escuro, ciano e âmbar**, "como a imagem" (06/12) |
| **Visão geral** | Dashboard ilustrado na Visão geral (05/12) | **Dashboard no lugar da Visão geral** (06/12) |
| **Plataforma** | Evoluir o repositório existente (especificação de 05/12) | Documento para outra plataforma, ainda não definida (06/12) |

---

## PARTE 3 — Pontos que precisam da sua confirmação

| # | Conflito | Pedido A | Pedido B | Pergunta |
|:-:|---|---|---|---|
| C1 | Troca de vendedor | "Uma vez com um vendedor, não será enviado para outro" (05/12) | "Só o gestor pode trocar, na aba dos leads" (06/12) | O gestor **pode** trocar o vendedor de um lead já direcionado? |
| C2 | Quem distribui | A secretária solicita e o gestor aprova (especificação e Etapa 4) | Só o gestor direciona (06/12) | O fluxo de **solicitação pela secretária** continua ou sai? |
| C3 | Identificação do comprador | CRM/CFM e UF para médicos (especificação e Etapa 4) | Nome e especialidade (06/12) | Os campos **CRM/UF** continuam no cadastro? |
| C4 | Etapas | Lista longa, com contrato de intenção, parcelas e contrato final (05/12) | 6 etapas (06/12) | Assinatura de intenção, parcelas pagas e contrato final ficam **dentro** de Proposta, Fechamento e Pagamento, ou saem? |
| C5 | Base da comissão | Sobre o **valor recebido**, inclusive por parcela (05/12) | Sobre a **venda efetivada** (06/12) | Pagamento parcelado: a comissão sai a cada parcela ou só na quitação? |
| C6 | Metas | Comissão após meta; metas no dashboard (05/12) | Não citadas em 06/12 | As **metas** continuam? |
| C7 | Campos extras do lead | Canal do 1º contato, CFM, cadastro bancário (05/12) | Nome, telefone, profissão, observação (06/12) | Os campos **canal, CFM e cadastro bancário** saem de vez? |
| C8 | Agenda | Secretária acessa a agenda dos vendedores (05/12) | Não citada em 06/12 | A **agenda** dos vendedores continua? |
| C9 | Visual | Suas preferências: off-white, grafite, rose gold | Tema escuro ciano e âmbar (06/12) | Qual paleta é a **definitiva** do CRM TAG? |

---

## PARTE 4 — Suas mensagens, em ordem (resumo fiel)

| # | Data | O que você pediu |
|:-:|---|---|
| 1 | 05/12 | CRM simples: Visão geral, Negócios, Contatos e Atividades; lista e quadro; regras de atenção; estados de tela; critérios de aceite |
| 2 | 05/12 | Poder passar o CRM para a equipe |
| 3 | 05/12 | No máximo 10 vendedores; cadastro de cada um, com comissão e desempenho |
| 4 | 05/12 | Respostas: comissão % fixo por vendedor; devida ao receber o pagamento; indicador "disciplina de follow-up"; só a gestão vê tudo e cada um vê o seu |
| 5 | 05/12 | Dashboard ilustrado na Visão geral |
| 6 | 05/12 | Importar planilha Excel de leads: nome, telefone, especialidade/profissão, canal do 1º contato, CFM, cadastro bancário |
| 7 | 05/12 | Campo para informação adicional do lead |
| 8 | 05/12 | Enviar leads ao vendedor; área do vendedor com dados do lead, status com datas, fechamento e controle de pagamento |
| 9 | 05/12 | Escolher o vendedor lead a lead; depois de direcionado, não vai para outro |
| 10 | 05/12 | Aba Configuração com acesso por perfil: produtos, comissionamento, status da venda com datas, materiais e perfis |
| 11 | 05/12 | Incluir o cadastro dos vendedores (limite de 10) |
| 12 | 05/12 | Regras de comissionamento escolhidas no cadastro do vendedor: valor absoluto por parcela, fixo + comissão, comissão após meta |
| 13 | 05/12 | Configurações: só o gestor vê e altera |
| 14 | 05/12 | Valor absoluto ou %, por parcela |
| 15 | 05/12 | CRM para vender cotas a médicos; "Atividade" vira Régua do negócio; eliminar "Negócio" |
| 16 | 05/12 | Especificação TAG Klinik: regras comerciais, 5 áreas, permissões, segurança, dados fictícios, testes e plano em etapas |
| 17 | 05/12 | "Pode implementar" (Etapa 3) |
| 18 | 06/12 | "Autorizo a Etapa 4": abertos vão junto na transferência; vendedor só com lead autorizado pelo gestor; nome, telefone e profissão (CRM/UF para médico); distribuição manual |
| 19 | 06/12 | Dashboard para o gestor visualizar tudo; mudar o branding (como a imagem) |
| 20 | 06/12 | Dashboard no lugar da Visão geral |
| 21 | 06/12 | Avaliação do design do CRM |
| 22 | 06/12 | Documento para o Lovable, com a descrição completa (leads, Excel, vendedor na última coluna, 10 vendedores, perfis, Configurações, régua, painel do vendedor, dashboard, financeiro) |
| 23 | 06/12 | Etapas: Contato, Reunião, Proposta, Fechamento, Pagamento, Comissão · comissão em % ou valor sobre a venda efetivada · materiais em PDF, JPG e DOC |
| 24 | 06/12 | Secretária no Financeiro, visão geral do gestor, acesso só para cadastrados, e-mail do gestor ao vendedor, alertas, Configurações como central |
| 25 | 06/12 | Nome CRM TAG; produtos por vendedor; painel de cada vendedor; painel geral |
| 26 | 06/12 | Comissão por vendedor × produto: sim · só o gestor troca, na aba Leads · um produto por comprador |
| 27 | 06/12 | Gestor determina o produto · comprador identificado por nome e especialidade · sem duas vendas · documento independente de plataforma |
| 28 | 06/12 | Avaliar o CRM do repositório |
| 29 | 06/12 | É possível criar um aplicativo a partir do documento? |
| 30 | 06/12 | Extrair tudo o que você solicitou (este documento) |
