-- Relatório comum dos testes de acesso (TAG).
-- ---------------------------------------------------------------------------
\o
\pset footer off
SELECT id, CASE WHEN ok THEN 'ok' ELSE 'FALHOU' END AS resultado, descr FROM tst.results ORDER BY n;
SELECT count(*) FILTER (WHERE ok) AS aprovados, count(*) FILTER (WHERE NOT ok) AS falhas FROM tst.results \gset
\echo 'Aprovados:' :aprovados ' Falhas:' :falhas
SELECT CASE WHEN :falhas > 0 THEN 1/0 END;
