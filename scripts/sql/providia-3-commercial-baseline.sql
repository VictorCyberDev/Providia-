-- Providia 3.0 commercial baseline; aggregate and read-only.
-- A historic successful payment is not the same as an active Plus payer.
-- Payments recorded as NGN minor units: divide by 100 to obtain naira.
select
 count(*) filter (where p.status = 'success' and p.refunded_at is null) as verified_payment_rows,
 count(distinct p.user_id) filter (where p.status='success' and p.refunded_at is null) as unique_historical_buyers,
 coalesce(sum(p.amount_minor) filter (where p.status='success' and p.refunded_at is null and p.currency='NGN'), 0) as verified_ngn_minor,
 count(distinct p.user_id) filter (
   where p.status='success' and p.refunded_at is null
     and (pr.paid_until > now() or pr.plus_until > now())
 ) as payers_with_current_plus_period,
 count(distinct p.user_id) filter (where p.status='success' and p.refunded_at is not null) as users_with_refunds
from public.payments p
left join public.profiles pr on pr.id=p.user_id;
