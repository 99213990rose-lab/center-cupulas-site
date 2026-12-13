-- Center Cúpulas — relatório somente leitura. Executar no SQL Editor interno.
-- Origem é declarada pelo navegador e não representa prova financeira.
-- Uma venda entra somente após conciliação no Mercado Pago; nenhum evento do
-- navegador é tratado como aprovação. Não use para alterar pedidos.
WITH org AS (SELECT id FROM organizations WHERE slug='center-cupulas'),
orders_paid AS (
 SELECT o.id,o.quote_id,o.paid_at,o.amount_paid,o.created_at,q.code AS quote_code
 FROM orders o JOIN quotes q ON q.id=o.quote_id AND q.organization_id=o.organization_id
 WHERE o.organization_id=(SELECT id FROM org) AND o.metadata->>'source'='center_checkout_pro'
 AND o.payment_status='paid' AND lower(trim(coalesce(o.customer_name,''))) <> 'guilherme santos oliveira'
 AND EXISTS(SELECT 1 FROM center_checkout_payments p WHERE p.quote_id=o.quote_id AND p.reconciliation_status='applied')
),
matches AS (
 SELECT p.id, count(DISTINCT (coalesce(w.source,'unknown'),coalesce(w.medium,'unknown'),coalesce(w.campaign,''))) AS candidate_count,
 min(coalesce(w.source,'unknown')) AS source,min(coalesce(w.medium,'unknown')) AS medium
 FROM orders_paid p JOIN crm_web_events w ON w.organization_id=(SELECT id FROM org)
 AND w.event_type='cart_checkout_started' AND w.metadata->>'cta_text'=p.quote_code
 AND w.session_id IS NOT NULL
 AND w.occurred_at BETWEEN coalesce(p.paid_at,p.created_at)-interval '7 days'
                       AND coalesce(p.paid_at,p.created_at)+interval '5 minutes'
 GROUP BY p.id
)
SELECT CASE WHEN coalesce(m.candidate_count,0)=0 THEN 'unattributed'
 WHEN m.candidate_count>1 THEN 'ambiguous' ELSE m.source END AS source,
 CASE WHEN m.candidate_count=1 THEN m.medium ELSE 'unknown' END AS medium,
 count(*) AS paid_orders,sum(p.amount_paid) AS gross_paid
FROM orders_paid p LEFT JOIN matches m ON m.id=p.id GROUP BY 1,2 ORDER BY paid_orders DESC;

-- Funil diário: sessões únicas por etapa no dia (não é coorte sequencial).
-- Não dividir todos os pagamentos por sessões consentidas; cobertura parcial.
-- Data civil de São Paulo. Sem dados pessoais no resultado.
SELECT (occurred_at AT TIME ZONE 'America/Sao_Paulo')::date AS day,
 count(DISTINCT session_id) FILTER (WHERE event_type='page_view') AS observed_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='configurator_started') AS configurator_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='cart_add') AS cart_add_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='cart_view') AS cart_view_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='shipping_option_selected') AS shipping_selected_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='checkout_attempt') AS checkout_attempt_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='cart_checkout_started') AS checkout_prepared_sessions,
 count(DISTINCT session_id) FILTER (WHERE event_type='checkout_error') AS checkout_error_sessions
FROM crm_web_events WHERE organization_id=(SELECT id FROM organizations WHERE slug='center-cupulas')
 AND occurred_at>=now()-interval '30 days'
GROUP BY 1 ORDER BY 1 DESC;
