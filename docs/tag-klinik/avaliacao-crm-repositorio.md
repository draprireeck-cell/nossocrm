# Avaliação do CRM do repositório × Documento de Requisitos do CRM TAG

**Data:** 06/12/2026
**Base da comparação:** `crm-tag-documento-de-requisitos.md` (v1.0)
**Escopo:** código do aplicativo (Next.js + Supabase). O protótipo HTML (`prototypes/crm-simples`) não conta como sistema pronto.

## 1. Veredito

| Indicador | Resultado |
|---|---|
| Aderência aos requisitos | **~30%**: 5 itens atendidos, 6 parciais e 10 ausentes, em 21 avaliados |
| Ponto forte | **Segurança e acesso por perfil**: gestor, secretária e vendedor, com regras no banco e testes automatizados |
| Ponto fraco | É um **CRM genérico** (WhatsApp, IA, quadros livres) adaptado. O núcleo da TAG ainda **não existe** no app: produto por vendedor, comissão, financeiro, materiais, alertas e painéis por vendedor |
| Qualidade técnica | Tipagem sem erros · 359 testes aprovados · 1 arquivo de teste de integração falhou porque o Supabase local estava desligado, sem indicar defeito no código |
| Produção | Nada foi aplicado em banco real |

## 2. Requisito por requisito

✅ atende · ⚠️ parcial ou diferente do pedido · ❌ não existe

| # | Requisito (documento) | Situação | Observação |
|:-:|---|:-:|---|
| 1 | Login **só com Google** (RN-03) | ❌ | Hoje o login é por e-mail e senha |
| 2 | Só entra quem o gestor cadastrou (RN-02) | ✅ | Convites exclusivos do gestor |
| 3 | 3 perfis com permissões no banco (RN-09, RN-22) | ✅ | 55 + 124 verificações de acesso automatizadas |
| 4 | Secretária sem valores de venda | ✅ | Visão de vendas sem valores |
| 5 | Limite de 10 vendedores (RN-04) | ❌ | Existe só no protótipo |
| 6 | Lead: nome, **especialidade**, telefone, observação | ⚠️ | Tem "profissão" com CRM e UF obrigatórios para médico. A decisão nova é identificar o comprador por nome + especialidade |
| 7 | Importação de planilha com pré-visualização | ⚠️ | Importa CSV; falta o modelo .xlsx e a pré-visualização com erros |
| 8 | **Só o gestor** define o vendedor, direto na aba Leads (RN-06) | ⚠️ | O app tem um fluxo diferente: a secretária **solicita** e o gestor **aprova**. Esse fluxo não está no documento |
| 9 | Gestor define o **produto** do lead (RN-07, RN-08) | ❌ | — |
| 10 | Produtos liberados por vendedor | ❌ | — |
| 11 | Régua fixa de 6 etapas com bloqueios (RN-10, 11, 19) | ⚠️ | Quadros genéricos com etapas livres, sem os bloqueios da TAG |
| 12 | **Um produto por comprador**, sem exceção (RN-12, 13) | ❌ | — |
| 13 | Comissão vendedor × produto, cálculo automático (RN-15 a 18) | ❌ | Existe só no protótipo |
| 14 | Painel do vendedor [Nome] | ⚠️ | Painel genérico, sem "Meus produtos", comissões e mensagens |
| 15 | Painéis por vendedor, separados, para o gestor (RN-26) | ❌ | — |
| 16 | Painel geral de resultados | ⚠️ | O painel do gestor existe, mas sem comissões, vendas por produto e financeiro |
| 17 | Materiais de apoio (RN-20) | ❌ | Há anexos por venda, não uma biblioteca |
| 18 | Financeiro com comprovante (RN-21) | ❌ | — |
| 19 | E-mail do gestor ao vendedor, registrado no painel (RN-23) | ❌ | As mensagens do app são para leads (WhatsApp), não internas |
| 20 | Alertas configuráveis da régua (RN-24) | ❌ | Os avisos que existem são da IA, não da régua |
| 21 | Menus em português | ⚠️ | Ainda aparecem "Inbox" e "Boards" |

## 3. O que existe e não foi pedido (origem da complexidade)

| Módulo | Impacto |
|---|---|
| Inbox de WhatsApp/Instagram (Evolution, Meta, Z-API) | Exige credenciais, webhooks e manutenção |
| Agente de IA (Gemini) com ações automáticas | Exige chaves de IA e aprovação humana; não está no documento |
| Decisões, Labs, Relatórios genéricos | Telas que confundem o usuário |
| Quadros (boards) com etapas livres | Contradiz a régua fixa da TAG |

## 4. Conflitos a resolver

1. **Transferência:** manter o fluxo "secretária solicita → gestor aprova" ou seguir o documento (só o gestor, direto na aba Leads)?
2. **Identificação do comprador:** o app exige CRM + UF; o documento usa nome + especialidade. O CRM é o identificador mais seguro contra homônimos (pendência J-14).
3. **Régua:** etapas livres (app) × régua fixa com bloqueios (documento).

## 5. Caminhos possíveis

| Critério | A. Continuar neste repositório | B. Construir do zero com o documento |
|---|---|---|
| O que se aproveita | Login, perfis, regras de acesso testadas, cadastro de leads | O documento de requisitos e as regras de acesso daqui, como referência |
| O que falta construir | ~70% do núcleo **e** retirar módulos não pedidos | 100% do núcleo, sem nada para retirar |
| Complexidade final | Alta (herda WhatsApp, IA e quadros) | Baixa (sistema feito para a TAG) |
| Risco | Regras genéricas conflitando com as da TAG | Refazer a segurança, que já está pronta aqui |
| Manutenção | Exige equipe técnica | Depende da plataforma escolhida (lista G3 do documento) |

**Recomendação: caminho B.** O núcleo de valor da TAG (produto, comissão, financeiro, painéis) não existe aqui, e o que existe a mais é justamente o que deixou o sistema complexo. Use este repositório apenas como **referência de segurança**: as regras de acesso por perfil e os testes servem de modelo para qualquer plataforma.

Caminho A só compensa se a TAG quiser, no futuro, **atendimento por WhatsApp e IA dentro do CRM**.
