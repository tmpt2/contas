#!/bin/sh
# Cria demo/ a partir da mesma app, sem servidor.
cd "$(dirname "$0")" && mkdir -p demo && cp app/public/config.js app/public/core.js app/public/app.js app/public/style.css app/public/figtree.woff2 demo/
sed -e 's#<title>.*#<title>Contas da casa e empresa</title>\n<meta name="claude:search" content="Aplicação de contas para uma pequena empresa, uma pessoa e uma família, em português. Regista compras, rendimentos, transferências, bens, horas e salários, e mostra quem deve a quem. Três blocos de cor no topo, listas e formulários curtos. Também: mini ERP, gestão doméstica, controlo de despesas.">#' -e '/rel="manifest"/d;/icon-192/d;/theme-color/d' -e 's#<script src="config.js">#<script>window.DEMO = true</script>\n&#' app/public/index.html > demo/index.html
