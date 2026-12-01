// Carregado antes de todo arquivo de teste (bunfig.toml). O recuo de retry do
// httpFetch e' de producao; aqui ele so' fazia a suite dormir ~15 s sem testar nada.
process.env['HTTP_BACKOFF_MS'] ??= '0';
// Cache de imagens em disco desligado: varios testes devolvem respostas
// diferentes para a mesma URL. O teste do cache liga de volta no proprio config.
process.env['IMAGE_CACHE_MB'] ??= '0';
