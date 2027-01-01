/* Definições da app, todas aqui. O motor (core.js) e os ecrãs (app.js) só leem: nenhum deles repete uma lista, um nome ou uma taxa.
   Para mudar um nome, uma taxa ou uma conta de origem, muda-se só este ficheiro. Os testes confirmam que as peças batem certo.
   As chaves (1, dinheiro, D, snc…) ficam gravadas nos dados: os nomes podem mudar, as chaves não. */
(function (root) {
  'use strict';

  /* As oito classes do SNC, iguais em todas as entidades.
     lanca: em que parte do painel entra o que se lança à mão nessa classe (gasto, rendimento, capital ou bens). */
  const CLASSES = {
    1: { nome: 'Meios financeiros líquidos' },
    2: { nome: 'Contas a receber e a pagar' },
    3: { nome: 'Inventários e ativos biológicos', lanca: 'bens' },
    4: { nome: 'Investimentos', lanca: 'bens' },
    5: { nome: 'Capital, reservas e resultados transitados', lanca: 'capital' },
    6: { nome: 'Gastos', lanca: 'exp' },
    7: { nome: 'Rendimentos', lanca: 'inc' },
    8: { nome: 'Resultados', lanca: 'capital' },
  };

  /* O que pode ser uma conta com saldo inicial e transferências. Só 'dinheiro' é dinheiro. 'divida' é o que outra entidade deve à dona da conta.
     painel: a parcela do painel onde o saldo entra. Sem ela, o saldo conta como a sua classe diz em 'lanca'.
     criar: pergunta-se ao criar uma conta. As outras classes criam uma conta simples. */
  const TIPOS_CONTA = {
    dinheiro: { nome: 'Dinheiro ou banco', classe: '1', painel: 'din', criar: true },
    investimento: { nome: 'Investimento ou poupança', classe: '1', painel: 'inv', criar: true },
    bens: { nome: 'Bens (valor total)', classe: '4', painel: 'bens' },
    pessoa: { nome: 'A receber de uma pessoa', classe: '2', painel: 'pessoas', criar: true },
    divida: { nome: 'Dívida de outra entidade', classe: '2', criar: true },
    inventario: { nome: 'Inventário', classe: '3', painel: 'bens' },
    capital: { nome: 'Capital', classe: '5' },
    gasto: { nome: 'Gasto', classe: '6' },
    rendimento: { nome: 'Rendimento', classe: '7' },
    resultado: { nome: 'Resultado', classe: '8' },
  };

  /* Tipos de movimento. Os que têm classe pedem uma conta dela; 'tipo' é a conta com saldo inicial que também serve. */
  const MOVIMENTOS = {
    D: { nome: 'Despesa', conta: 'Conta do gasto', classe: '6', tipo: 'gasto' },
    R: { nome: 'Rendimento', conta: 'Conta do rendimento', classe: '7', tipo: 'rendimento' },
    B: { nome: 'Compra de bem', conta: 'Conta do bem', classe: '4', tipo: 'bens' },
    T: { nome: 'Transferência' },
    V: { nome: 'Saída de bem' },
    I: { nome: 'IVA com o Estado' },
  };

  /* Motivo de uma transferência entre entidades. */
  const NATUREZAS = { divida: 'Empréstimo ou reembolso', apoio: 'Contribuição (não é para devolver)', dividendo: 'Dividendos' };

  /* Plano de origem de cada tipo de entidade.
     contas: 'código nome', sem as classes, que vêm de CLASSES. No pessoal, só estas têm nomes do dia a dia.
     pedido: contas que só nascem quando são precisas.
     auto: onde cai cada lançamento automático.
     bancos: dentro de que conta fica cada tipo de conta. 'notas' é o dinheiro vivo. Um tipo que não está aqui fica logo dentro da classe.
     porClassificar: conta do que ainda não se sabe o que é. bensCsv: dentro de que conta ficam os bens de um CSV.
     essenciais: contas que a opção 'Essenciais' leva além das automáticas. */
  const PLANOS = {
    pessoal: {
      nome: 'Pessoal ou família', iva: false, numeros: false,
      contas: '11 Contas bancárias|12 Notas e moedas|21 A receber|22 A pagar|23 Contas entre nós|24 Estado|41 Casa e terrenos|42 Veículos|43 Informática|44 Mobiliário e eletrodomésticos|48 Outros bens|49 Desvalorização acumulada|51 Património inicial|56 Resultados de anos anteriores|61 Casa|611 Habitação|612 Água, luz e internet|613 Seguros|62 Alimentação|621 Supermercado|622 Restaurantes|63 Carro e transportes|64 Saúde e educação|641 Saúde|642 Educação|65 Lazer e viagens|66 Impostos e descontos|661 IRS|662 Segurança Social|668 Outros impostos|67 Desvalorização de bens|68 Outros gastos|681 Contribuições dadas|682 Por classificar|687 Perdas na venda de bens|688 Outros|71 Salários|72 Dividendos|73 Rendas|74 Juros e investimentos|75 Contribuições recebidas|78 Outros rendimentos|787 Ganhos na venda de bens|788 Outros',
      pedido: '13 Investimentos e poupanças',
      auto: { receber: 21, pagar: 22, ordenados: 22, ordenados_g: 22, 'estado:irs': 24, 'estado:ss': 24, 'estado:sep': 24, 'estado:iva_d': 24, 'estado:iva_l': 24, 'estado:iva': 24, ic: 23, capital: 51, transitados: 56, dividendos: 56, bens: 48, 'bens:Informática': 43, 'bens:Mobiliário': 44, 'bens:Eletrodomésticos': 44, 'bens:Veículos': 42, amort: 49,
        'exp:amort': 67, 'exp:salarios': 688, 'exp:salarios_g': 688, 'exp:encargos': 662, 'exp:bens': 687, 'exp:apoio': 681, 'inc:bens': 787, 'inc:apoio': 75, 'inc:dividendo': 72, 'inc:salarios': 71, 'exp:irs': 661, 'exp:ss': 662, 'exp:descontos': 668 },
      bancos: { dinheiro: 11, notas: 12, investimento: 13, bens: 48, pessoa: 21 },
      porClassificar: { D: 682, R: 788 }, essenciais: [11, 12, 682],
    },
    snc: {
      nome: 'Empresa', iva: true, numeros: true,
      contas: '11 Caixa|12 Depósitos à ordem|21 Clientes|211 Clientes c/c|22 Fornecedores|221 Fornecedores c/c|23 Pessoal|231 Remunerações a pagar|2311 Aos órgãos sociais|2312 Ao pessoal|24 Estado e outros entes públicos|241 Imposto sobre o rendimento|242 Retenção de impostos sobre rendimentos|243 Imposto sobre o valor acrescentado|2432 IVA dedutível|2433 IVA liquidado|2435 IVA apuramento|2436 IVA a pagar|2437 IVA a recuperar|245 Contribuições para a Segurança Social|27 Outras contas a receber e a pagar|278 Outros devedores e credores|43 Ativos fixos tangíveis|433 Equipamento básico|434 Equipamento de transporte|435 Equipamento administrativo|437 Outros ativos fixos tangíveis|438 Depreciações acumuladas|51 Capital|56 Resultados transitados|61 Custo das mercadorias vendidas e das matérias consumidas|62 Fornecimentos e serviços externos|622 Serviços especializados|6221 Trabalhos especializados|6224 Honorários|6226 Conservação e reparação|623 Materiais|6231 Ferramentas e utensílios de desgaste rápido|6233 Material de escritório|624 Energia e fluidos|6241 Eletricidade|6242 Combustíveis|6243 Água|625 Deslocações, estadas e transportes|6251 Deslocações e estadas|626 Serviços diversos|6261 Rendas e alugueres|6262 Comunicação|6263 Seguros|6266 Despesas de representação|6268 Outros serviços|63 Gastos com o pessoal|631 Remunerações dos órgãos sociais|632 Remunerações do pessoal|635 Encargos sobre remunerações|638 Outros gastos com o pessoal|64 Gastos de depreciação e de amortização|642 Ativos fixos tangíveis|68 Outros gastos|681 Impostos|687 Gastos em investimentos não financeiros|6871 Alienações|688 Outros|69 Gastos de financiamento|691 Juros suportados|71 Vendas|72 Prestações de serviços|78 Outros rendimentos|781 Rendimentos suplementares|787 Rendimentos em investimentos não financeiros|7871 Alienações|788 Outros|79 Juros, dividendos e outros rendimentos similares|791 Juros obtidos',
      pedido: '',
      auto: { receber: 211, pagar: 221, ordenados: 2312, ordenados_g: 2311, 'estado:irs': 242, 'estado:ss': 245, 'estado:sep': 242, 'estado:iva_d': 2432, 'estado:iva_l': 2433, 'estado:iva': 2436, ic: 278, capital: 56, transitados: 56, dividendos: 56, bens: 437, 'bens:Informática': 435, 'bens:Mobiliário': 435, 'bens:Veículos': 434, 'bens:Ferramentas': 433, amort: 438,
        'exp:amort': 642, 'exp:salarios': 632, 'exp:salarios_g': 631, 'exp:encargos': 635, 'exp:bens': 6871, 'exp:apoio': 688, 'inc:bens': 7871, 'inc:apoio': 788, 'inc:dividendo': 788, 'inc:salarios': 788, 'exp:irs': 681, 'exp:ss': 681, 'exp:descontos': 681 },
      bancos: { dinheiro: 12, notas: 11, investimento: 12, bens: 437, pessoa: 278 },
      porClassificar: { D: 688, R: 788 }, essenciais: [11, 12, 688], bensCsv: 43,
    },
  };
  /* Com que contas começa uma entidade nova. */
  const INICIOS = { base: 'Lista feita', so: 'Essenciais', nada: 'Nenhuma' };

  /* Importações: palavras que dizem o que é uma conta. Conta a primeira regra que servir. Comparam-se sem acentos nem maiúsculas. */
  const NOTAS = /dinheiro|caixa|cofre|carteira|notas|cash/;
  const TIPOS_BLUECOINS = [[/invest|cript|crypt|poupan|saving/, 'investimento'], [/propr/, 'bens'], [/receb|receiv|pagar|payable|emprest|loan|hipotec|mortg/, 'pessoa'], [/banc|bank|dinheiro|cash|cart|card/, 'dinheiro'], [/^/, 'pessoa']];
  const TIPOS_CSV = [[/^(gasto|despesa|custo)/, 'D'], [/^(rendimento|receita|proveito)/, 'R'], [/^(banco|dinheiro|caixa|cartao|conta)/, 'dinheiro'], [/^(investimento|poupanca)/, 'investimento'], [/^(a receber|pessoa)/, 'pessoa'], [/^(bem|bens)$/, 'B']];
  /* Modelo de CSV para criar contas. A primeira coluna é a classe. */
  const MODELO_CSV = {
    titulos: ['Categoria', 'Tipo', 'Nome', 'Dentro de', 'Código', 'Saldo inicial', 'Data do saldo'],
    exemplos: [[1, 'Banco', 'Conta à ordem', '', '', '1250,00', '01/01/2026'], [1, 'Dinheiro', 'Carteira', '', '', '40,00', '01/01/2026'], [1, 'Investimento', 'Poupança', '', '', '', ''], [2, 'Pessoa', 'Empréstimo a um amigo', '', '', '50,00', '01/01/2026'], [4, '', 'Bicicletas', '', '', '', ''], [6, '', 'Animais', '', '', '', ''], [6, '', 'Veterinário', 'Animais', '', '', ''], [6, '', 'Ração', 'Animais', '', '', ''], [7, '', 'Explicações', '', '', '', '']],
  };

  /* Impostos e pessoas. Percentagens e horas são o valor proposto: em cada pessoa pode ser outro. */
  const TAXAS_IVA = [23, 13, 6];
  const PESSOA = { tss: 11, tsse: 23.75, dia: 8, ferias: 22 };
  const CARGOS = { empregado: 'Empregado', gerente: 'Gerente' }, PAGAMENTOS = { fixo: 'Valor fixo', hora: 'À hora' };
  const ANOS_BEM = 3; /* em quantos anos se propõe que um bem perca o valor */

  /* Feriados nacionais: 'MM-DD', ou p e os dias a contar da Páscoa. Com true, começa desligado, porque não é obrigatório. */
  const FERIADOS = [['01-01', 'Ano Novo'], ['p-47', 'Carnaval', true], ['p-2', 'Sexta-feira Santa'], ['p0', 'Páscoa'], ['04-25', '25 de Abril'], ['05-01', 'Dia do Trabalhador'], ['p60', 'Corpo de Deus'], ['06-10', 'Dia de Portugal'], ['08-15', 'Assunção de Nossa Senhora'], ['10-05', 'Implantação da República'], ['11-01', 'Todos os Santos'], ['12-01', 'Restauração da Independência'], ['12-08', 'Imaculada Conceição'], ['12-25', 'Natal']];

  /* Só para dados antigos: a conta de cada categoria que existia antes de haver plano. [empresa, pessoal] */
  const CATEGORIAS_ANTIGAS = {
    D: { 'Por classificar': [688, 682], Supermercado: [688, 621], Casa: [6261, 611], 'Água, luz e internet': [6241, 612], 'Carro e transportes': [6242, 63], Restaurantes: [6251, 622], Saúde: [638, 641], Educação: [638, 642], 'Lazer e viagens': [6266, 65], Seguros: [6263, 613], Impostos: [681, 668], 'Material de escritório': [6233, 688], 'Software e serviços': [6221, 688], Contabilidade: [6221, 688], Fornecedores: [61, 688], 'Outros gastos': [688, 688] },
    R: { 'Por classificar': [788, 788], Clientes: [72, 788], Rendas: [781, 73], 'Juros e investimentos': [791, 74], 'Outros rendimentos': [788, 788] },
  };

  /* Só de leitura, e sem o que os objetos trazem de origem: CLASSES['constructor'] não existe. */
  const congela = x => {
    if (!x || typeof x !== 'object' || x instanceof RegExp) return x;
    if (!Array.isArray(x)) Object.setPrototypeOf(x, null); Object.values(Object.freeze(x)).forEach(congela); return x;
  };
  root.Config = congela({ CLASSES, TIPOS_CONTA, MOVIMENTOS, NATUREZAS, PLANOS, INICIOS, NOTAS, TIPOS_BLUECOINS, TIPOS_CSV, MODELO_CSV, TAXAS_IVA, PESSOA, CARGOS, PAGAMENTOS, ANOS_BEM, FERIADOS, CATEGORIAS_ANTIGAS });
  if (typeof module !== 'undefined') module.exports = root.Config;
})(globalThis);
