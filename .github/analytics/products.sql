-- Relatório comercial interno, somente leitura, sem dados pessoais.
-- Pedidos externos pagos e conciliados; exclui pedido de teste conhecido.
WITH paid AS (
 SELECT o.* FROM orders o JOIN quotes q ON q.id=o.quote_id AND q.organization_id=o.organization_id
 WHERE o.organization_id=(SELECT id FROM organizations WHERE slug='center-cupulas')
 AND o.metadata->>'source'='center_checkout_pro' AND o.payment_status='paid'
 AND q.code <> 'WEB-261021-5A849C'
 AND EXISTS(SELECT 1 FROM center_checkout_payments p WHERE p.quote_id=o.quote_id AND p.reconciliation_status='applied')
)
SELECT l->>'format' AS format,l->'dimensions' AS dimensions,l->>'material' AS material,l->>'color' AS color,
 sum((l->>'quantity')::numeric) AS pieces,sum((l->>'line_total')::numeric) AS product_revenue,count(DISTINCT o.id) AS orders
FROM paid o CROSS JOIN LATERAL jsonb_array_elements(o.metadata->'line_items') l
GROUP BY 1,2,3,4 ORDER BY pieces DESC,product_revenue DESC;

-- Oportunidade de conversão: orçamentos registrados, não clientes únicos,
-- e não necessariamente carrinhos abandonados. Valores não são receita prevista.
SELECT q.status,count(*) AS quote_count,
 count(*) FILTER (WHERE EXISTS(SELECT 1 FROM center_checkout_attempts a WHERE a.quote_id=q.id)) AS checkout_attempted,
 count(*) FILTER (WHERE EXISTS(SELECT 1 FROM center_checkout_payments p WHERE p.quote_id=q.id AND p.reconciliation_status='applied')) AS reconciled,
 sum(q.subtotal) AS products,sum(q.freight) AS freight,sum(q.total) AS gross
FROM quotes q WHERE q.organization_id=(SELECT id FROM organizations WHERE slug='center-cupulas')
 AND q.code LIKE 'WEB-%' AND q.code <> 'WEB-261021-5A849C'
GROUP BY 1 ORDER BY 1;

-- Interesse observado por produto: eventos de preço de uma unidade e adições,
-- somente para sessões com consentimento; não é taxa de conversão do site inteiro.
SELECT metadata->>'cta_text' AS product_id,
 count(DISTINCT session_id) FILTER(WHERE event_type='pricing_estimate_view') AS price_sessions,
 count(DISTINCT session_id) FILTER(WHERE event_type='cart_add') AS add_sessions
FROM crm_web_events WHERE organization_id=(SELECT id FROM organizations WHERE slug='center-cupulas')
 AND occurred_at >= now()-interval '30 days'
 AND placement IN ('product_detail','storefront')
 AND event_type IN ('pricing_estimate_view','cart_add')
 AND metadata->>'cta_text' IS NOT NULL AND session_id IS NOT NULL
GROUP BY 1 ORDER BY add_sessions DESC,price_sessions DESC;
