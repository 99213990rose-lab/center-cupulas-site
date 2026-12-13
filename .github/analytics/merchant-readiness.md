# Merchant Center — preparação das listagens gratuitas

Este processo não publica produtos, não cria pedidos e não ativa anúncios.

1. Executar `node scripts/merchant-preflight.mjs` no checkout do repositório. O sitemap é a lista de páginas candidatas, não um feed de ofertas.
2. Executar `node scripts/merchant-preflight.mjs --live` para comparar a configuração das páginas publicadas com o código e consultar o preço unitário exato no endpoint público somente de cotação. Nenhum token necessário. Preço recusado, divergente ou indisponível fica sem valor no relatório.
3. Confirmar para cada SKU: fotografia específica do produto, diâmetro/tipo de encaixe, material, dimensões, disponibilidade real e prazo de fabricação/postagem, custo efetivo, margem, identificadores comerciais. Não afirmar estoque, GTIN ou MPN que não existam.
4. Validar as regras de frete do Brasil, incluindo regiões atendidas, valor e prazo; conferir se correspondem ao carrinho. Validar política de devolução/contato no site. Não prometer frete grátis nem entrega em data não comprovada.
5. Verificar a conta e reivindicar o domínio oficial no Merchant Center. Selecionar listagens gratuitas; anúncios não fazem parte da primeira etapa.
6. Depois das validações, implementar o feed publicado e atualizar a disponibilidade e preço de modo sincronizado. Comparar o preço visível, o preço do feed e o carrinho. A marcação de oferta dinâmica atual é intermediária: preferir o HTML inicial com preço autoritativo, sem cache obsoleto.
7. Monitorar produtos aprovados/reprovados, cliques, pedidos conciliados, margem de contribuição por SKU e divergências. Começar com poucos SKUs cuja operação foi validada.

Todos os produtos do relatório atual são BLOCKED por decisão conservadora. A passagem dos testes e uma cotação válida não são autorização comercial nem aprovação do Google. A rotina não gera XML/TSV de envio para impedir importação acidental.

Referências:
- https://support.google.com/merchants/answer/7052112?hl=pt-BR
- https://support.google.com/merchants/answer/13889434?hl=pt
- https://support.google.com/merchants/answer/6324448?hl=pt-BR
- https://developers.google.com/search/docs/appearance/structured-data/product-snippet
