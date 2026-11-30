-- Backup 2.0 em producao (2026-11-30): lotes de 200 operacoes passaram dos 90 s do pg_net
-- na carga inicial da planilha (o Apps Script cria/formata as abas e grava o log no mesmo
-- pedido). Lote de 50 cabe com folga; a vazao continua de ~3.000 operacoes/hora.
-- Rollback: reagendar com 'select internal.backup_despachar()' (padrao 200).

select cron.unschedule(jobid) from cron.job where jobname = 'rn-gestor-backup-despacho';
select cron.schedule('rn-gestor-backup-despacho', '* * * * *', 'select internal.backup_despachar(50)');
