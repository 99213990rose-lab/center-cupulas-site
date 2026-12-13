-- Read-only recovery queue: verify provider and customer contact before sending anything.
WITH org AS (SELECT id FROM organizations WHERE slug='center-cupulas'),
base AS (
 SELECT q.id,q.code,q.status,q.total,q.subtotal,q.freight,q.created_at,q.line_items,
 nullif(regexp_replace(coalesce(q.customer_phone,''),'[^0-9]','','g'),'') AS phone
 FROM quotes q WHERE q.organization_id=(SELECT id FROM org) AND q.code LIKE 'WEB-%'
 AND q.code <> 'WEB-261021-5A849C'
), drafts AS (
 SELECT b.*,a.last_attempt,
 EXISTS(SELECT 1 FROM center_checkout_payments p WHERE p.quote_id=b.id AND p.reconciliation_status='applied') AS reconciled,
 EXISTS(SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b.line_items)='array' THEN b.line_items ELSE '[]'::jsonb END) l WHERE l->>'format'='bell') AS discontinued
 FROM base b JOIN LATERAL (SELECT max(created_at) AS last_attempt FROM center_checkout_attempts a WHERE a.quote_id=b.id) a ON a.last_attempt IS NOT NULL
 WHERE b.status='draft'
), paid AS (
 SELECT b.* FROM base b WHERE b.status='paid' AND EXISTS(SELECT 1 FROM center_checkout_payments p WHERE p.quote_id=b.id AND p.reconciliation_status='applied')
), classified AS (
 SELECT d.code,(d.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS quote_day,d.last_attempt,d.subtotal,d.freight,d.total,
 round(100*d.freight/nullif(d.total,0),2) AS freight_share_pct,
 CASE WHEN d.reconciled THEN 'reconciled_review'
 WHEN d.discontinued THEN 'discontinued_do_not_resend'
 WHEN d.phone IS NULL OR length(d.phone)<10 THEN 'contact_review'
 WHEN EXISTS(SELECT 1 FROM paid p WHERE p.phone IS NOT NULL AND (p.phone=d.phone OR right(p.phone,11)=right(d.phone,11)) AND p.total=d.total AND p.subtotal=d.subtotal AND p.freight IS NOT DISTINCT FROM d.freight) THEN 'possible_duplicate_do_not_charge'
 WHEN EXISTS(SELECT 1 FROM orders o WHERE o.organization_id=(SELECT id FROM org) AND o.payment_status='paid' AND o.customer_phone IS NOT NULL AND right(regexp_replace(o.customer_phone,'[^0-9]','','g'),11)=right(d.phone,11)) THEN 'other_paid_order_contact_review'
 ELSE 'candidate_verify_provider_and_contact' END AS review_status
 FROM drafts d
)
SELECT * FROM classified ORDER BY review_status,total DESC;

-- Quote-level cohorts, not unique people; zero-freight records may be incomplete.
WITH base AS (
 SELECT q.* FROM quotes q WHERE q.organization_id=(SELECT id FROM organizations WHERE slug='center-cupulas')
 AND q.code LIKE 'WEB-%' AND q.code<>'WEB-261021-5A849C' AND q.total>0 AND q.freight>=0 AND q.status IN ('paid','draft')
), labeled AS (
 SELECT v.*,CASE WHEN status='paid' AND EXISTS(SELECT 1 FROM center_checkout_payments p WHERE p.quote_id=v.id AND p.reconciliation_status='applied') THEN 'paid_reconciled'
 WHEN status='draft' AND EXISTS(SELECT 1 FROM center_checkout_attempts a WHERE a.quote_id=v.id) THEN 'draft_attempted'
 WHEN status='draft' THEN 'draft_no_attempt' ELSE 'other' END AS cohort FROM base v
)
SELECT cohort,count(*) AS quotes,round(avg(freight),2) AS avg_freight,round(sum(freight)/nullif(sum(total),0)*100,2) AS freight_share_pct,
 count(*) FILTER(WHERE freight/total>=.4) AS freight_40pct_plus,count(*) FILTER(WHERE freight=0) AS zero_freight,sum(total) AS gross
FROM labeled GROUP BY cohort ORDER BY cohort;
